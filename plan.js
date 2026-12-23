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

function draw(legs) {
  $('mapWrap').hidden = false;
  if (!window.L) return;
  if (!map) {
    map = L.map('map');
    L.tileLayer('https://www.onemap.gov.sg/maps/tiles/Default/{z}/{x}/{y}.png', {
      minZoom: 11, maxZoom: 19,
      attribution: '<img src="https://www.onemap.gov.sg/web-assets/images/logo/om_logo.png" style="height:14px;width:14px" alt=""> <a href="https://www.onemap.gov.sg/">OneMap</a> &copy; contributors | <a href="https://www.sla.gov.sg/">Singapore Land Authority</a>',
    }).addTo(map);
  }
  layer?.remove();
  if (!legs.length) { map.invalidateSize(); map.setView([1.3521, 103.8198], 12); return; }
  layer = L.featureGroup(legs.map((l) => L.polyline(decode(l.legGeometry?.points), {
    color: colour(l), weight: 6, dashArray: l.mode === 'WALK' ? '4 10' : null,
  }))).addTo(map);
  map.invalidateSize();
  if (layer.getBounds().isValid()) map.fitBounds(layer.getBounds(), { padding: [20, 20] });
}
$('full').onclick = () => {
  const full = $('mapWrap').classList.toggle('full');
  $('full').textContent = full ? 'Close map' : 'Full screen';
  map?.invalidateSize();
};

const mins = (s) => Math.max(1, Math.round(s / 60));
const clock = (ms) => new Date(ms).toLocaleTimeString('en-SG', { timeZone: 'Asia/Singapore', hour: 'numeric', minute: '2-digit' });
const label = (l) => l.mode === 'WALK' ? `Walk ${mins(l.duration)} min` : l.mode === 'BUS' ? `Bus ${l.route}` : `Train ${l.route}`;

// Train chips and map lines use the MRT line colours
const LINES = { EW: '#00843d', CG: '#00843d', NS: '#c8102e', NE: '#7d2a90', CC: '#b86e00', CE: '#b86e00', DT: '#0055b8', TE: '#8a5a22' };
const colour = (l) => l.mode === 'WALK' ? '#7a7590' : l.mode === 'BUS' ? '#4f2fd1' : LINES[l.route] || '#5f6b66';
function chip(l) {
  const c = el('span', `${l.mode === 'WALK' ? '🚶' : l.mode === 'BUS' ? '🚌' : '🚇'} ${label(l)}`, l.mode === 'WALK' ? 'chip walk' : 'chip');
  if (l.mode !== 'WALK') c.style.background = colour(l);
  return c;
}

async function liveBus(leg, target) {
  const code = leg.from.stopCode;
  if (!/^\d{5}$/.test(code || '')) return;
  try {
    const d = await getJson(`/api/arrivals?stop=${code}`);
    const svc = d.services.find((s) => s.no === leg.route);
    const times = (svc?.buses || []).map((b) => { const m = Math.floor((new Date(b.time) - Date.now()) / 60000); return (m <= 0 ? 'arriving' : `${m} min`) + (b.live ? '' : ' (scheduled)'); });
    const load = { SEA: 'seats available', SDA: 'standing only', LSD: 'very full' }[svc?.buses[0]?.load];
    target.textContent = times.length ? `Next buses now: ${times.join(', ')}${load ? `. First bus: ${load}` : ''}` : 'No live time for this bus right now.';
  } catch { target.textContent = 'Live bus time unavailable.'; }
}

function details(it) {
  const box = el('div');
  box.append(...it.legs.map((l) => {
    const step = el('div', '', 'step');
    step.append(el('strong', `${clock(l.startTime)} · ${label(l)}`), el('div', `${l.from.name} to ${l.to.name}`));
    if (l.mode === 'WALK') {
      for (const s of l.steps || []) step.append(el('div', `${String(s.relativeDirection || '').replaceAll('_', ' ').toLowerCase()} on ${s.streetName}, ${Math.round(s.distance)} m`, 'muted'));
    } else {
      const n = (l.intermediateStops?.length || 0) + 1;
      step.append(el('div', `${n} ${n === 1 ? 'stop' : 'stops'}`, 'muted'));
      if (l.mode === 'BUS') { const live = el('div', 'Checking live times…', 'muted'); step.append(live); liveBus(l, live); }
    }
    step.onclick = () => draw([l]);
    return step;
  }));
  return box;
}

function showRoutes(list) {
  $('routes').replaceChildren(...list.map((it) => {
    const li = el('li'), head = el('button', '', 'head');
    head.append(el('strong', `${mins(it.duration)} min · arrive ${clock(it.endTime)}`),
      el('div', `${it.transfers} ${it.transfers === 1 ? 'change' : 'changes'} · walk ${mins(it.walkTime)} min${it.fare && it.fare !== 'info unavailable' ? ` · $${it.fare}` : ''}`, 'muted'),
      ...it.legs.map((l) => chip(l)));
    head.onclick = () => {
      const open = li.querySelector('.step');
      for (const other of $('routes').children) other.children[1]?.remove();
      if (!open) li.append(details(it));
      draw(it.legs);
    };
    li.append(head); return li;
  }));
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

$('form').onsubmit = async (e) => {
  e.preventDefault();
  const { from, to } = places;
  if (!from || !to) return ($('planMsg').textContent = 'Pick both places from the suggestions.');
  const id = ++searchId;
  $('planMsg').textContent = 'Finding routes…';
  $('hint').hidden = true;
  $('routes').replaceChildren(); $('conditions').replaceChildren(); $('mapWrap').hidden = !wide.matches;
  if (wide.matches) draw([]);
  $('gmaps').href = `https://www.google.com/maps/dir/?api=1&origin=${from.lat},${from.lng}&destination=${to.lat},${to.lng}&travelmode=transit`;
  Promise.allSettled([weather(from), weather(to)]).then(([a, b]) => {
    if (id !== searchId) return;
    const card = el('div', '', 'card');
    card.append(el('div', `Start: ${a.value || 'weather unavailable'}`), el('div', `End: ${b.value || 'weather unavailable'}`));
    const sg = new Date(Date.now() + 8 * 3600e3), h = sg.getUTCHours(), day = sg.getUTCDay();
    if (day > 0 && day < 6 && ((h >= 7 && h < 9) || (h >= 17 && h < 20))) card.append(el('strong', 'Peak hour: expect fuller trains and buses.'));
    $('conditions').replaceChildren(card);
  });
  try {
    const { itineraries } = await getJson(`/api/route?start=${from.lat},${from.lng}&end=${to.lat},${to.lng}`);
    if (id !== searchId) return;
    $('planMsg').textContent = itineraries.length ? 'Fewest changes first.' : 'No public transport route found for leaving now.';
    showRoutes(itineraries);
    if (itineraries.length) draw(itineraries[0].legs);
  } catch (err) { if (id === searchId) $('planMsg').textContent = err.message; }
};

// Computers have room to show the map all the time
const wide = matchMedia('(min-width: 900px)');
const showMap = () => {
  if ($('plan').hidden) return;
  if (wide.matches && $('mapWrap').hidden) draw([]);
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
