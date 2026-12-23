(() => {
const $ = (id) => document.getElementById(id);
const DATA = 'https://api-open.data.gov.sg/v2/real-time/api/';
const get = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(); return r.json(); };
const hhmm = (t) => new Date(t).toLocaleTimeString('en-GB', { timeZone: 'Asia/Singapore', hour: '2-digit', minute: '2-digit' });
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};

// NEA's 1-hour PM2.5 bands
const band = (v) => v <= 55 ? ['Normal', 'good'] : v <= 150 ? ['Elevated', 'mid'] : v <= 250 ? ['High', 'bad'] : ['Very high', 'bad'];
// Where NEA's five regional readings are centred
const AREAS = { north: [1.418, 103.82], south: [1.296, 103.82], east: [1.357, 103.94], west: [1.357, 103.70], central: [1.357, 103.82] };
let latest;
window.nearbyAir = async (p) => {
  await latest;
  if (!reading) return null;
  const [area] = Object.entries(AREAS).filter(([a]) => a in reading.values)
    .sort(([, a], [, b]) => Math.hypot(a[0] - p.lat, a[1] - p.lng) - Math.hypot(b[0] - p.lat, b[1] - p.lng))[0] || [];
  if (!area) return null;
  const value = reading.values[area], [word, cls] = band(value);
  return { area, value, word, cls, time: reading.time };
};
let reading;
async function air() {
  try {
    const item = (await get(`${DATA}pm25`)).data.items[0];
    reading = { values: item.readings.pm25_one_hourly, time: hhmm(item.timestamp) };
    const list = Object.entries(item.readings.pm25_one_hourly).sort((a, b) => b[1] - a[1]);
    const [area, max] = list[0], min = list.at(-1)[1], [word, cls] = band(max);
    $('pm').className = `badge ${cls}`;
    $('pm').textContent = `PM2.5 ${min} to ${max} ${word}, highest in the ${area} area`;
    $('pmTime').textContent = `NEA reading at ${hhmm(item.timestamp)}. Search a route for the weather on your trip.`;
  } catch { $('pm').textContent = 'Air quality unavailable'; $('pm').className = 'badge'; }
}

// Sun's compass bearing and height, to within a few degrees
function sun(date, lat = 1.35, lng = 103.82) {
  const rad = Math.PI / 180;
  const day = (date - Date.UTC(date.getUTCFullYear(), 0, 0)) / 864e5;
  const dec = -23.44 * Math.cos(rad * (360 / 365) * (day + 10)) * rad;
  const hour = date.getUTCHours() + date.getUTCMinutes() / 60 + lng / 15;
  const H = (hour - 12) * 15 * rad, p = lat * rad;
  const height = Math.asin(Math.sin(p) * Math.sin(dec) + Math.cos(p) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(p) - Math.tan(dec) * Math.cos(p)) / rad + 180;
  return { az: (az + 360) % 360, up: height > 0 };
}
const DIRS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const compass = (d) => DIRS[Math.round(d / 45) % 8];

let wind = null, map, frame, paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
const dots = Array.from({ length: 60 }, () => [Math.random(), Math.random()]);

function draw() {
  const c = $('wind'), ctx = c.getContext('2d');
  if (c.width !== c.clientWidth) { c.width = c.clientWidth; c.height = c.clientHeight; }
  ctx.clearRect(0, 0, c.width, c.height);
  if (!wind) return;
  // Wind direction is where it comes from, so dots travel the opposite way
  const a = (wind.from + 180) * Math.PI / 180, dx = Math.sin(a), dy = -Math.cos(a);
  ctx.strokeStyle = '#1d4f91'; ctx.lineWidth = 2; ctx.lineCap = 'round';
  const step = 0.0006 + wind.speed * 0.00012;
  for (const d of dots) {
    if (!paused) { d[0] = (d[0] + dx * step + 1) % 1; d[1] = (d[1] + dy * step + 1) % 1; }
    ctx.beginPath(); ctx.moveTo(d[0] * c.width, d[1] * c.height);
    ctx.lineTo(d[0] * c.width - dx * 9, d[1] * c.height - dy * 9); ctx.stroke();
  }
}
function animate() {
  cancelAnimationFrame(frame);
  draw();
  if (!paused && !document.hidden && !$('plan').hidden) frame = requestAnimationFrame(animate);
}

function island() {
  if (!window.L || $('plan').hidden) return;
  if (!map) {
    map = L.map('island', { zoomControl: false, dragging: false, touchZoom: false, scrollWheelZoom: false, doubleClickZoom: false, keyboard: false, boxZoom: false, zoomSnap: 0.1 });
    L.tileLayer('https://www.onemap.gov.sg/maps/tiles/Default/{z}/{x}/{y}.png', { attribution: 'OneMap © Singapore Land Authority' }).addTo(map);
  }
  map.invalidateSize();
  map.fitBounds([[1.22, 103.61], [1.47, 104.04]]);
}

async function breeze() {
  try {
    const [s, d] = await Promise.all([get(`${DATA}wind-speed`), get(`${DATA}wind-direction`)]);
    const speeds = s.data.readings[0].data.map((r) => r.value * 1.852); // knots to km/h
    const angles = d.data.readings[0].data.map((r) => r.value * Math.PI / 180);
    const from = (Math.atan2(angles.reduce((t, x) => t + Math.sin(x), 0), angles.reduce((t, x) => t + Math.cos(x), 0)) * 180 / Math.PI + 360) % 360;
    const speed = speeds.reduce((t, x) => t + x, 0) / speeds.length;
    wind = { from, speed };
    const kind = speed < 2 ? 'Calm air' : speed < 20 ? 'Light breeze' : speed < 39 ? 'Moderate wind' : 'Strong wind';
    const su = sun(new Date());
    $('windText').textContent = `${kind} from the ${compass(from)}, ${Math.round(Math.min(...speeds))} to ${Math.round(Math.max(...speeds))} km/h across the island. ${su.up ? `Sun in the ${compass(su.az)}.` : 'The sun has set.'} NEA wind stations at ${hhmm(s.data.readings[0].timestamp)}.`;
  } catch { wind = null; $('windText').textContent = 'Wind readings unavailable.'; }
  const su = sun(new Date());
  $('sun').hidden = !su.up;
  $('sun').style.left = `${50 + 42 * Math.sin(su.az * Math.PI / 180)}%`;
  $('sun').style.top = `${50 - 38 * Math.cos(su.az * Math.PI / 180)}%`;
  animate();
}

const pauseLabel = () => { $('pause').textContent = paused ? 'Play wind' : 'Pause wind'; };
$('pause').onclick = () => { paused = !paused; pauseLabel(); animate(); };

async function notify(text) {
  if (!store.get('alertsOn') || window.Notification?.permission !== 'granted' || store.get('lastAlert') === text) return;
  store.set('lastAlert', text);
  const reg = await navigator.serviceWorker?.ready;
  reg?.showNotification('Around SG: LTA notice', { body: text, icon: '/icon-192.png' });
}

async function notices() {
  try {
    const d = await get('/api/alerts');
    $('alerts').replaceChildren(...d.messages.map((m) => {
      const card = document.createElement('div'); card.className = `notice${d.disrupted ? ' bad' : ''}`;
      const h = document.createElement('strong'); h.textContent = d.disrupted ? 'Train disruption' : 'LTA notice';
      const p = document.createElement('div'); p.textContent = m;
      card.append(h, p); return card;
    }));
    if (d.disrupted && !d.messages.length) $('alerts').textContent = 'Train disruption. Check LTA for details.';
    $('checked').textContent = `Train alerts checked at ${hhmm(Date.now())}.${d.disrupted || d.messages.length ? '' : ' No notices.'}`;
    if (d.messages.length) notify(d.messages[0]);
  } catch {
    $('alerts').replaceChildren();
    $('checked').textContent = 'Train alerts could not be checked.';
  }
}

const alertLabel = () => { $('alertBtn').textContent = store.get('alertsOn') && window.Notification?.permission === 'granted' ? 'Alerts on' : 'Turn on alerts'; };
$('alertBtn').onclick = async () => {
  if (!window.Notification) return ($('alertHelp').textContent = 'To get alerts on iPhone, add the app to your Home Screen first, then open it from there.');
  const on = !store.get('alertsOn') || Notification.permission !== 'granted';
  if (on && (await Notification.requestPermission()) !== 'granted') return ($('alertHelp').textContent = 'Notifications are blocked. You can allow them in your settings.');
  store.set('alertsOn', on); store.set('lastAlert', ''); alertLabel();
  $('alertHelp').textContent = on ? 'You will be told about LTA train notices while the app is open.' : '';
  if (on) notices();
};

// Mark the two ends of the trip on the island map
let pins = [], trip = [];
function pin() {
  if (!map) return;
  pins.forEach((m) => m.remove());
  pins = trip.map((p, i) => L.circleMarker([p.lat, p.lng], { radius: 6, color: '#c92f4b', weight: 3, fillColor: i ? '#c92f4b' : '#fff', fillOpacity: 1 }).addTo(map));
}
window.addEventListener('route-points', (e) => { trip = e.detail; island(); pin(); });

const refresh = () => { latest = air(); breeze(); notices(); };
window.addEventListener('hashchange', () => { island(); animate(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) { refresh(); } });
window.addEventListener('resize', () => { island(); animate(); });
setInterval(() => { if (!document.hidden) refresh(); }, 120000);
pauseLabel(); alertLabel(); island(); refresh();
})();
