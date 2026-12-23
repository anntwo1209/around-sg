(() => {
const $ = (id) => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
const places = { from: null, to: null };
let map, layer, searchId = 0;

async function getJson(url) {
  const r = await fetch(url);
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Could not connect. Check your signal and try again.');
  return d;
}

function choose(field, place) {
  places[field] = place;
  $(field).value = place ? place.name : '';
  $(`${field}Hits`).replaceChildren();
}

for (const field of ['from', 'to', 'homeq']) {
  let wait;
  $(field).oninput = () => {
    places[field] = null;
    clearTimeout(wait);
    const q = $(field).value.trim();
    if (q.length < 3) return $(`${field}Hits`).replaceChildren();
    wait = setTimeout(async () => {
      try {
        const hits = await getJson(`/api/search?q=${encodeURIComponent(q)}`);
        if (q !== $(field).value.trim()) return;
        $('planMsg').textContent = hits.length ? '' : 'No places found.';
        $(`${field}Hits`).replaceChildren(...hits.map((p) => {
          const b = el('button'); b.type = 'button';
          b.append(el('strong', p.name), el('div', p.address, 'muted'));
          b.onclick = () => {
            if (field !== 'homeq') return choose(field, p);
            store.set('home', p); choose('homeq', p); showHome(); renderChips(); rightNow();
          };
          const li = el('li'); li.append(b); return li;
        }));
      } catch (e) { $('planMsg').textContent = e.message; }
    }, 400);
  };
}

function locate(field) {
  if (!navigator.geolocation) return ($('planMsg').textContent = 'Location is not available on this device.');
  $('planMsg').textContent = 'Finding your location…';
  navigator.geolocation.getCurrentPosition(({ coords }) => {
    choose(field, { name: 'My location', lat: coords.latitude, lng: coords.longitude });
    $('planMsg').textContent = ''; chipTitle();
  }, () => { $('planMsg').textContent = 'Could not get your location.'; }, { enableHighAccuracy: true, timeout: 10000 });
}

// One-tap places that fill the empty box
const DEFAULTS = ['Bugis MRT', 'Tampines MRT', 'Bishan MRT', 'Paya Lebar MRT', 'Woodlands MRT'].map((name) => ({ name }));
let editing = false;
const target = () => ($('from').value ? 'to' : 'from');
const chipTitle = () => { $('chipTitle').textContent = editing ? 'Tap a place to remove it' : `Tap a place to fill ${target() === 'from' ? 'From' : 'To'}`; };
const saved = () => store.get('quick') || DEFAULTS;

async function usePlace(p) {
  const field = target();
  if (p.lat) { choose(field, p); return chipTitle(); }
  $(field).value = p.name; chipTitle();
  try {
    const [hit] = await getJson(`/api/search?q=${encodeURIComponent(`${p.name} station`)}`);
    if (!hit) throw new Error('No place found.');
    if ($(field).value === p.name) choose(field, { ...hit, name: p.name });
  } catch (e) { $('planMsg').textContent = e.message; }
}

function renderChips() {
  const button = (text, run) => { const b = el('button', text); b.type = 'button'; b.onclick = run; return b; };
  const home = store.get('home');
  const list = [];
  if (!editing) list.push(button('📍 My location', () => locate(target())));
  if (!editing && home) list.push(button('🏠 Home', () => usePlace(home)));
  list.push(...saved().map((p, i) => button(editing ? `${p.name} ✕` : p.name, () => {
    if (!editing) return usePlace(p);
    store.set('quick', saved().filter((_, j) => j !== i)); renderChips();
  })));
  if (editing) list.push(button('+ Add the To place', () => {
    if (!places.to) return ($('planMsg').textContent = 'Choose a place in the To box first.');
    store.set('quick', [...saved().filter((p) => p.name !== places.to.name), places.to]); renderChips();
  }));
  $('chips').replaceChildren(...list);
  chipTitle();
}
window.addEventListener('trip', (e) => { choose(e.detail.field, e.detail.place); chipTitle(); scrollTo(0, 0); });
$('editPlaces').onclick = () => { editing = !editing; $('editPlaces').textContent = editing ? 'Done' : 'Edit'; renderChips(); };
for (const f of ['from', 'to']) $(f).addEventListener('input', chipTitle);

$('swap').onclick = () => {
  const [a, b, at, bt] = [places.from, places.to, $('from').value, $('to').value];
  choose('from', b); choose('to', a); $('from').value = bt; $('to').value = at; chipTitle();
};

const showHome = () => { const h = store.get('home'); $('homeText').textContent = h ? `Home: ${h.name}` : 'No home saved yet.'; };
$('homeBtn').onclick = () => { $('homeBox').hidden = !$('homeBox').hidden; if (!$('homeBox').hidden) $('homeq').focus(); };
$('goHome').onclick = () => {
  const h = store.get('home');
  if (!h) return ($('planMsg').textContent = 'No home saved. Tap "Set home address" below.');
  choose('to', h);
};

// Google's encoded polyline format
function decode(str = '') {
  const out = []; let i = 0, lat = 0, lng = 0;
  const next = () => { let r = 0, s = 0, b; do { b = str.charCodeAt(i++) - 63; r |= (b & 31) << s; s += 5; } while (b >= 32); return r & 1 ? ~(r >> 1) : r >> 1; };
  while (i < str.length) { lat += next(); lng += next(); out.push([lat / 1e5, lng / 1e5]); }
  return out;
}

const mins = (s) => Math.max(1, Math.round(s / 60));
const clock = (ms) => new Date(ms).toLocaleTimeString('en-GB', { timeZone: 'Asia/Singapore', hour: '2-digit', minute: '2-digit' });
// OneMap writes stop names in capitals
const tidy = (n = '') => n.toLowerCase().replace(/(^|[\s(/-])([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(/\b(Mrt|Lrt)\b/g, (w) => w.toUpperCase());
const short = (n) => tidy(n).replace(/ (MRT|LRT) Station$/, '');

// Train chips and map lines use the MRT line colours
const LINES = { EW: '#00843d', CG: '#00843d', NS: '#c8102e', NE: '#7d2a90', CC: '#b86e00', CE: '#b86e00', DT: '#0055b8', TE: '#8a5a22' };
const colour = (l) => l.mode === 'WALK' ? '#7a7590' : l.mode === 'BUS' ? '#4f2fd1' : LINES[l.route] || '#5f6b66';
function chip(l) {
  const c = el('span', l.mode === 'BUS' ? `Bus ${l.route}` : l.mode === 'WALK' ? 'Walk' : l.route, 'chip');
  c.style.background = colour(l);
  return c;
}

// Which end of the line a train heads for, worked out from the station numbers
const ENDS = { NS: ['Jurong East', 'Marina South Pier'], EW: ['Pasir Ris', 'Tuas Link'], CG: ['Tanah Merah', 'Changi Airport'], NE: ['HarbourFront', 'Punggol Coast'], DT: ['Bukit Panjang', 'Expo'], TE: ['Woodlands North', 'Bayshore'] };
function towards(l) {
  const num = (s) => Number(String(s.stopCode || '').replace(/\D/g, ''));
  const a = num(l.from), b = num(l.to);
  return ENDS[l.route] && a && b ? ENDS[l.route][b > a ? 1 : 0] : '';
}

let current = null, dots, walkWatch = null, me;

function draw(it) {
  $('mapWrap').hidden = false;
  if (!window.L) return;
  if (!map) {
    map = L.map('map', { zoomControl: false });
    L.tileLayer('https://www.onemap.gov.sg/maps/tiles/Default/{z}/{x}/{y}.png', {
      minZoom: 11, maxZoom: 19,
      attribution: '<img src="https://www.onemap.gov.sg/web-assets/images/logo/om_logo.png" style="height:14px;width:14px" alt=""> <a href="https://www.onemap.gov.sg/">OneMap</a> &copy; contributors | <a href="https://www.sla.gov.sg/">Singapore Land Authority</a>',
    }).addTo(map);
    map.on('click', () => { if (!wide.matches && !$('mapWrap').classList.contains('full')) expand(); });
  }
  layer?.remove();
  if (!it) { map.invalidateSize(); map.setView([1.3521, 103.8198], 12); return; }
  layer = L.featureGroup(it.legs.map((l) => L.polyline(decode(l.legGeometry?.points), {
    color: colour(l), weight: 6, dashArray: l.mode === 'WALK' ? '2 10' : null,
  })));
  const mark = (p, text, end) => L.circleMarker([p.lat, p.lon], { radius: end ? 8 : 6, color: end ? '#fff' : '#1f1a3d', weight: 3, fillColor: end ? '#c92f4b' : '#fff', fillOpacity: 1 })
    .bindTooltip(el('span', text), { permanent: true, direction: 'top', className: 'stopLabel' }).addTo(layer);
  const rides = it.legs.filter((l) => l.mode !== 'WALK');
  for (const l of rides) { mark(l.from, short(l.from.name)); mark(l.to, short(l.to.name)); }
  mark(it.legs[0].from, 'Start', true);
  mark(it.legs.at(-1).to, it.ends[1].name, true);
  layer.addTo(map);
  map.invalidateSize();
  fit();
}
const fit = () => { if (layer?.getBounds().isValid()) map.fitBounds(layer.getBounds(), { padding: [30, 30] }); };
function expand() {
  const full = $('mapWrap').classList.toggle('full');
  $('full').textContent = full ? 'Close map' : '⤢ Expand map';
  map?.invalidateSize();
}
$('full').onclick = expand;
$('mapIn').onclick = () => map?.zoomIn();
$('mapOut').onclick = () => map?.zoomOut();
$('wholeRoute').onclick = () => map && fit();

// Walking mode keeps the map on you as you move. Your position stays on this device.
function stopWalking(note = 'Tap the map to open it full screen.') {
  if (walkWatch !== null) navigator.geolocation.clearWatch(walkWatch);
  walkWatch = null; me?.remove(); me = null;
  $('walk').textContent = 'Walking mode';
  $('mapNote').textContent = note;
}
$('walk').onclick = () => {
  if (walkWatch !== null) return stopWalking();
  if (!navigator.geolocation || !map) return ($('mapNote').textContent = 'Location is not available on this device.');
  $('walk').textContent = 'Stop walking';
  $('mapNote').textContent = 'Finding your location…';
  walkWatch = navigator.geolocation.watchPosition(({ coords }) => {
    const at = [coords.latitude, coords.longitude];
    if (!me) { me = L.circleMarker(at, { radius: 9, color: '#fff', weight: 3, fillColor: '#1d6fe0', fillOpacity: 1 }).addTo(map); map.setView(at, 17); }
    else { me.setLatLng(at); map.panTo(at); }
    $('mapNote').textContent = 'Following your location. The blue dot is you.';
  }, () => stopWalking('Could not get your location.'), { enableHighAccuracy: true, timeout: 15000 });
};
window.addEventListener('hashchange', () => { if (walkWatch !== null && $('plan').hidden) stopWalking(); });

async function liveBus(leg, target) {
  const code = leg.from.stopCode;
  if (!/^\d{5}$/.test(code || '')) return (target.textContent = '');
  try {
    const d = await getJson(`/api/arrivals?stop=${code}`);
    const svc = d.services.find((s) => s.no === leg.route);
    const times = (svc?.buses || []).map((b) => { const m = Math.floor((new Date(b.time) - Date.now()) / 60000); return m <= 0 ? 'now' : `${b.live ? '' : '~'}${m} min`; });
    target.textContent = times.length ? `Next buses: ${times.join(', ')}` : 'No live time for this bus right now.';
  } catch { target.textContent = 'Live bus time unavailable.'; }
}

function timeline(it) {
  const list = el('ol', '', 'timeline');
  const row = (time, cls, ...body) => {
    const li = el('li', '', cls), box = el('div');
    box.append(...body.filter(Boolean));
    li.append(el('time', time), el('i'), box);
    list.append(li); return li;
  };
  it.legs.forEach((l, i) => {
    if (l.mode === 'WALK') {
      const to = i === it.legs.length - 1 ? it.ends[1].name : short(l.to.name);
      let turns;
      if (l.steps?.length > 1) {
        turns = el('details'); turns.append(el('summary', 'Turns'), ...l.steps.map((s) =>
          el('div', `${String(s.relativeDirection || '').replaceAll('_', ' ').toLowerCase()} on ${s.streetName}, ${Math.round(s.distance)} m`, 'muted')));
      }
      row(clock(l.startTime), 'walk', el('strong', `Walk ${mins(l.duration)} min`), el('div', `to ${to}`, 'muted'), turns);
    } else {
      const n = (l.intermediateStops?.length || 0) + 1, head = el('div'), end = towards(l);
      head.append(chip(l), ' ', el('strong', short(l.from.name)));
      const live = l.mode === 'BUS' ? el('div', 'Checking live times…', 'live') : null;
      const li = row(clock(l.startTime), 'ride', head,
        el('div', `${end ? `Towards ${end}. ` : ''}${n} ${n === 1 ? 'stop' : 'stops'}, ${mins(l.duration)} min.`, 'muted'),
        el('div', `Get off at ${short(l.to.name)}, ${clock(l.endTime)}`, 'muted'), live);
      li.style.setProperty('--line-colour', colour(l));
      if (live) liveBus(l, live);
    }
  });
  row(clock(it.endTime), 'end', el('strong', `Arrive: ${it.ends[1].name}`),
    it.later?.length ? el('p', `Same route, leaving later: ${it.later.map(clock).join(', ')}`, 'muted') : null);
  $('timeline').replaceChildren(list);
}

const nearPeak = (ms) => { const sg = new Date(ms + 8 * 3600e3), h = sg.getUTCHours(), d = sg.getUTCDay(); return d > 0 && d < 6 && ((h >= 7 && h < 9) || (h >= 17 && h < 20)); };

// Station crowding from LTA, and bus crowding from the next bus at the boarding stop
async function crowding(it) {
  const rides = it.legs.filter((l) => l.mode !== 'WALK');
  if (!rides.length) return $('crowd').replaceChildren();
  const trains = rides.filter((l) => l.mode !== 'BUS');
  const [levels, ...buses] = await Promise.all([
    trains.length ? getJson(`/api/crowd?lines=${trains.map((l) => l.route).join(',')}`).then((d) => d.levels).catch(() => ({})) : {},
    ...rides.filter((l) => l.mode === 'BUS').map((l) => getJson(`/api/arrivals?stop=${l.from.stopCode}`)
      .then((d) => [l, d.services.find((s) => s.no === l.route)?.buses[0]]).catch(() => [l])),
  ]);
  if (it !== current) return;
  const seen = [];
  for (const l of trains) {
    const level = { l: 0, m: 1, h: 2 }[levels[l.from.stopCode]];
    seen.push([`${l.route} at ${short(l.from.name)}`, level, level === undefined ? 'no reading' : ['not crowded', 'moderately crowded', 'very crowded'][level]]);
  }
  for (const [l, bus] of buses) {
    const level = { SEA: 0, SDA: 1, LSD: 2 }[bus?.load];
    seen.push([`Bus ${l.route} at ${short(l.from.name)}`, level, level === undefined ? 'no reading' : ['seats available', 'standing only', 'nearly full'][level]]);
  }
  const worst = Math.max(-1, ...seen.map((s) => s[1] ?? -1));
  const card = el('div', '', 'card');
  card.append(el('h2', ['Crowd level unknown', 'Not crowded', 'Getting crowded', 'Crowded'][worst + 1]),
    ...seen.map(([where, level, word]) => el('span', `${where}: ${word}${level === undefined ? '' : ', live'}`, 'tag')),
    el('p', `From LTA. Train levels are for the station, not each train.${nearPeak(it.startTime) ? ' Peak hour: expect fuller trains and buses.' : ''}`, 'muted'));
  $('crowd').replaceChildren(card);
}

const SKY = (c) => c === 0 ? ['☀️', 'Clear'] : c <= 2 ? ['⛅', 'Partly cloudy'] : c === 3 ? ['☁️', 'Cloudy'] : c <= 48 ? ['🌫️', 'Foggy']
  : c <= 57 ? ['🌦️', 'Light drizzle'] : c >= 95 ? ['⛈️', 'Thunderstorms'] : ['🌧️', 'Rain'];

// Forecast for the hour you will be at each end
async function forecast(p, at) {
  const d = await getJson(`https://api.open-meteo.com/v1/forecast?latitude=${p.lat}&longitude=${p.lng}&hourly=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code&forecast_hours=4&timeformat=unixtime`);
  const h = d.hourly;
  let i = h.time.findLastIndex((t) => t * 1000 <= at);
  if (i < 0) i = 0;
  return { code: h.weather_code[i], temp: h.temperature_2m[i], feels: h.apparent_temperature[i], humid: h.relative_humidity_2m[i] };
}

async function weatherCard(it) {
  const ends = [['Start', it.ends[0], it.startTime], ['Destination', it.ends[1], it.endTime]];
  const got = await Promise.all(ends.map(([, p, at]) => forecast(p, at).catch(() => null)));
  const air = await Promise.all(ends.map(([, p]) => window.nearbyAir?.(p)));
  if (it !== current) return;
  const card = el('div', '', 'card weather');
  const known = got.filter(Boolean);
  card.append(el('h2', !known.length ? 'Weather unavailable' : known.some((w) => w.code >= 51) ? 'Rain during this trip. Take an umbrella.' : 'No rain forecast for this trip.'));
  ends.forEach(([name, , at], i) => {
    const w = got[i], row = el('div', '', 'wx'), text = el('div');
    text.append(el('strong', `${name}, ${clock(at)}`), el('div', w
      ? `${SKY(w.code)[1]}, ${Math.round(w.temp)}°C, feels like ${Math.round(w.feels)}°C, humidity ${Math.round(w.humid)}%` : 'Weather unavailable'));
    row.append(el('span', w ? SKY(w.code)[0] : '❔'), text);
    card.append(row);
  });
  air.forEach((a, i) => {
    if (!a) return;
    const b = el('p', `PM2.5 ${a.value} ${a.word} · ${ends[i][0]}, ${a.area}`, `badge ${a.cls}`);
    card.append(b);
  });
  if (air.some(Boolean)) card.append(el('p', `NEA reading at ${air.find(Boolean).time}, not a forecast.`, 'muted'));
  $('conditions').replaceChildren(card);
}

function select(list, i) {
  current = list[i];
  [...$('routes').children].forEach((li, j) => li.firstChild.setAttribute('aria-pressed', String(i === j)));
  draw(current); timeline(current); crowding(current); weatherCard(current);
}

function showRoutes(list) {
  $('routesTitle').hidden = !list.length;
  $('routes').replaceChildren(...list.map((it, i) => {
    const li = el('li'), head = el('button', '', 'head'), top = el('div', '', 'head2'), chips = el('div');
    head.type = 'button';
    const rides = it.legs.filter((l) => l.mode !== 'WALK');
    chips.append(...(rides.length ? rides : it.legs).map(chip));
    top.append(chips, el('strong', `${mins(it.duration)} min`));
    head.append(top, el('div', `${i === 0 ? 'Best match · ' : ''}${it.transfers === 0 ? 'No changes' : `${it.transfers} ${it.transfers === 1 ? 'change' : 'changes'}`} · ${clock(it.startTime)} to ${clock(it.endTime)} · ${mins(it.walkTime)} min walking${it.fare && it.fare !== 'info unavailable' ? ` · $${it.fare}` : ''}`, 'muted'));
    head.onclick = () => select(list, i);
    li.append(head); return li;
  }));
  if (list.length) select(list, 0);
}

async function weather(p) {
  const d = await getJson(`https://api.open-meteo.com/v1/forecast?latitude=${p.lat}&longitude=${p.lng}&current=temperature_2m,precipitation,wind_speed_10m&hourly=precipitation_probability&forecast_hours=2&timezone=Asia%2FSingapore`);
  const c = d.current, chance = Math.max(...d.hourly.precipitation_probability);
  return `${Math.round(c.temperature_2m)}°C, ${c.precipitation > 0 ? 'raining' : 'no rain now'}, ${chance}% chance of rain soon, wind ${Math.round(c.wind_speed_10m)} km/h`;
}

async function rightNow() {
  const home = store.get('home');
  try { $('now').textContent = home ? `At home: ${await weather(home)}.` : ''; }
  catch { $('now').textContent = 'Home weather unavailable.'; }
}

async function findRoutes() {
  const { from, to } = places;
  if (!from || !to) return ($('planMsg').textContent = 'Pick both places from the suggestions.');
  const id = ++searchId;
  current = null;
  stopWalking();
  document.body.classList.remove('hasTrip');
  $('planMsg').textContent = 'Finding routes…';
  $('hint').hidden = true; $('again').hidden = true; $('routesTitle').hidden = true;
  for (const part of ['routes', 'conditions', 'crowd', 'timeline']) $(part).replaceChildren();
  $('mapWrap').hidden = !wide.matches;
  if (wide.matches) draw();
  $('gmaps').href = `https://www.google.com/maps/dir/?api=1&origin=${from.lat},${from.lng}&destination=${to.lat},${to.lng}&travelmode=transit`;
  window.dispatchEvent(new CustomEvent('route-points', { detail: [from, to] }));
  try {
    const { itineraries } = await getJson(`/api/route?start=${from.lat},${from.lng}&end=${to.lat},${to.lng}`);
    if (id !== searchId) return;
    $('planMsg').textContent = itineraries.length ? '' : 'No public transport route found for leaving now.';
    $('routeChecked').textContent = `Checked at ${clock(Date.now())}`; $('again').hidden = false;
    for (const it of itineraries) it.ends = [from, to];
    document.body.classList.toggle('hasTrip', itineraries.length > 0);
    showRoutes(itineraries);
  } catch (err) { if (id === searchId) $('planMsg').textContent = err.message; }
}
$('form').onsubmit = (e) => { e.preventDefault(); findRoutes(); };
$('recheck').onclick = findRoutes;
for (const b of document.querySelectorAll('.clear')) b.onclick = () => { choose(b.dataset.for, null); chipTitle(); $(b.dataset.for).focus(); };

// Computers have room to show the map all the time
const wide = matchMedia('(min-width: 900px)');
const showMap = () => {
  if ($('plan').hidden) return;
  if (wide.matches && $('mapWrap').hidden) draw();
  else map?.invalidateSize();
};
wide.addEventListener('change', showMap);
window.addEventListener('hashchange', showMap);
showMap();

// Chrome and Edge (Android and computer) let the page offer installation
let prompt;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); prompt = e; $('installBtn').hidden = false; });
const install = async () => { prompt?.prompt(); await prompt?.userChoice; prompt = null; $('installBtn').hidden = true; };
$('installBtn').onclick = install;
$('addBtn').onclick = () => {
  if (prompt) return install();
  $('installText').textContent = matchMedia('(display-mode: standalone)').matches || navigator.standalone
    ? 'You are already using the installed app.'
    : /iPhone|iPad/.test(navigator.userAgent)
      ? 'In Safari, tap Share, then Add to Home Screen.'
      : "Open your browser's menu, then choose Install app or Add to Home screen.";
  $('install').hidden = false;
};
$('gotIt').onclick = () => { $('install').hidden = true; };
window.addEventListener('appinstalled', () => { $('installBtn').hidden = true; });

showHome(); renderChips(); rightNow();
setInterval(() => { if (!document.hidden) rightNow(); }, 300000);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');
})();
