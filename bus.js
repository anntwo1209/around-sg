(() => {
const $ = (id) => document.getElementById(id);
const LOAD = { SEA: 'Seats', SDA: 'Standing', LSD: 'Nearly full' };
let stops = [], byCode = {}, current = null, timer, lastGood = null, info = null;
const STALE = 90e3, NEAR_LIVE = 5;
const previews = {};
let shown = null;
const DAY = { wd: 'Weekdays', sat: 'Saturdays', sun: 'Sundays' };
let favs = [];
try { favs = JSON.parse(localStorage.getItem('favs')) || []; } catch {}
let pins = {};
try { pins = JSON.parse(localStorage.getItem('pins')) || {}; } catch {}

function el(tag, text, cls) {
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}

function showList(title, items, empty) {
  shown = { title, items, empty };
  $('listTitle').textContent = title;
  $('list').replaceChildren(...items.map((s, i) => {
    const b = el('button');
    b.append(el('strong', s[1]), el('span', `${s[0]} · ${s[2]}`, 'muted sub'));
    b.onclick = () => { location.hash = s[0]; };
    // Saved stops all show times; nearby ones only the closest few, to keep requests down
    if (title === 'Saved stops' || (title === 'Near you' && i < NEAR_LIVE)) {
      const live = el('span', '', 'chips');
      b.append(live);
      if (previews[s[0]] && Date.now() - previews[s[0]].at < STALE) chips(live, previews[s[0]].services);
      else live.textContent = 'Checking live times…';
      preview(s[0], live);
    }
    const li = el('li'); li.append(b); return li;
  }));
  $('msg').textContent = items.length ? '' : empty;
}

const showFavs = () => showList('Saved stops', favs.map((c) => byCode[c] || [c, `Stop ${c}`, '']),
  'No saved stops yet. Find a stop, then tap Save to keep it here with its live times.');

// Minutes to a bus, and whether it is tracked or only from the timetable
const wait = (b) => { const m = Math.floor((Date.parse(b.time) - Date.now()) / 60000); return m <= 0 ? 'Now' : `${m} min`; };
const upcoming = (s) => s.buses.filter((b) => Date.parse(b.time) > Date.now() - 60000);

function signal() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg'), path = document.createElementNS(ns, 'path');
  for (const [k, v] of Object.entries({ class: 'signal', viewBox: '0 0 14 14', role: 'img', 'aria-label': 'live' })) svg.setAttribute(k, v);
  path.setAttribute('d', 'M2 6a6 6 0 0 1 6 6M2 2a10 10 0 0 1 10 10');
  svg.append(path);
  return svg;
}

// One chip for every service at a stop, pinned ones first
function chips(target, services) {
  target.replaceChildren(...services.map((s) => {
    const b = upcoming(s)[0];
    const chip = el('span', '', `chip-bus${b && !b.live ? ' sched' : ''}`), time = el('span', '', 'when');
    if (!b) time.textContent = '–';
    else if (b.live) time.append(wait(b), signal());
    else time.append(el('small', 'sched.'), ` ${wait(b)}`);
    chip.append(el('span', s.no, 'num'), time);
    return chip;
  }));
  if (!services.length) target.textContent = 'No buses listed now.';
}

const pinnedFirst = (code, list) => {
  const mine = pins[code] || [];
  return [...list].sort((a, b) => mine.includes(b.no) - mine.includes(a.no) || a.no.localeCompare(b.no, 'en', { numeric: true }));
};

async function preview(code, target) {
  try {
    const r = await fetch(`/api/arrivals?stop=${code}`, { cache: 'no-store' });
    if (!r.ok) throw new Error();
    const services = pinnedFirst(code, (await r.json()).services);
    previews[code] = { at: Date.now(), services };
    chips(target, services);
  } catch { delete previews[code]; target.textContent = 'Live times unavailable.'; }
}
// Keep the times on a stop list current while it is on screen
setInterval(() => {
  if (!document.hidden && !current && !$('bus').hidden && ['Saved stops', 'Near you'].includes(shown?.title)) showList(shown.title, shown.items, shown.empty);
}, 30000);

function search() {
  const q = $('q').value.trim().toLowerCase();
  if (!q) return showFavs();
  const hits = stops.filter((s) => `${s[0]} ${s[1]} ${s[2]}`.toLowerCase().includes(q)).slice(0, 30);
  showList('Results', hits, stops.length ? 'No stops found.' : 'Stop list not loaded. Enter a 5-digit code.');
  if (!stops.length && /^\d{5}$/.test(q)) location.hash = q;
}

function near() {
  if (!stops.length) return ($('msg').textContent = 'Stop list not loaded yet. Try again shortly.');
  if (!navigator.geolocation) return ($('msg').textContent = 'Location is not available on this device.');
  $('msg').textContent = 'Finding your location…';
  navigator.geolocation.getCurrentPosition(({ coords }) => {
    const metres = (s) => Math.hypot(s[3] - coords.latitude, s[4] - coords.longitude) * 111000;
    const closest = stops.map((s) => [s[0], s[1], `${s[2]} · about ${Math.round(metres(s) / 10) * 10} m`, metres(s)])
      .sort((a, b) => a[3] - b[3]).slice(0, 8);
    showList('Near you', closest, 'No stops found.');
  }, () => { $('msg').textContent = 'Could not get your location. Search by name instead.'; },
  { enableHighAccuracy: true, timeout: 10000 });
}

const TYPE = { SD: 'single deck', DD: 'double deck', BD: 'bendy bus' };

function cell(b, loop) {
  const d = el('div', '', `bus ${b.live ? b.load || '' : 'sched'}`);
  const time = el('strong', wait(b));
  if (b.live) time.append(signal());
  d.append(time, el('small', b.live ? LOAD[b.load] || '' : 'Scheduled', 'load'));
  if (loop) d.append(el('small', b.visit === 2 ? '2nd call of loop' : '1st call of loop'));
  return d;
}

function togglePin(no) {
  const mine = pins[current] || [];
  pins[current] = mine.includes(no) ? mine.filter((n) => n !== no) : [...mine, no];
  if (!pins[current].length) delete pins[current];
  delete previews[current];
  try { localStorage.setItem('pins', JSON.stringify(pins)); } catch {}
  render();
  document.querySelector(`[data-pin="${no}"]`)?.focus();
}

function render() {
  // Services with a timetable stay listed even when no bus is on the way
  const listed = lastGood?.services || [];
  const quiet = Object.keys(info || {}).filter((no) => !listed.some((s) => s.no === no)).map((no) => ({ no, buses: [] }));
  if (!lastGood) return;
  const day = Trip.dayType(Date.now());
  $('services').replaceChildren(...pinnedFirst(current, [...listed, ...quiet]).map((s) => {
    const li = el('li', '', 'svc'), head = el('div', '', 'svcHead'), times = el('div', '', 'times');
    head.append(el('span', s.no, 'no'), el('span', byCode[s.to] ? `to ${byCode[s.to][1]}` : '', 'muted dest'));
    const on = (pins[current] || []).includes(s.no);
    const pin = el('button', on ? 'Pinned' : 'Pin', 'pin');
    pin.setAttribute('aria-pressed', on);
    pin.setAttribute('aria-label', `Pin bus ${s.no}`);
    pin.dataset.pin = s.no;
    pin.onclick = () => togglePin(s.no);
    head.append(pin);
    const coming = upcoming(s);
    const loop = new Set(coming.map((b) => b.visit)).size > 1;
    times.append(...coming.map((b) => cell(b, loop)));
    if (!coming.length) times.append(el('span', 'No time available', 'muted'));
    li.append(head, times);
    const about = coming.length ? [TYPE[coming[0].type], coming[0].wab && 'wheelchair accessible'].filter(Boolean).join(' · ') : '';
    if (about) li.append(el('div', `Next: ${about}`, 'muted'));
    const [first, last] = info?.[s.no]?.[day] || [];
    if (first || last) li.append(el('div', `${DAY[day]}: first ${first || '–'} · last ${last || '–'}`, 'muted'));
    return li;
  }));
}

// Says when the times were fetched, and fades them once they are old
function freshness(failed) {
  if (!lastGood) return;
  const age = Date.now() - Date.parse(lastGood.fetchedAt);
  const at = new Date(lastGood.fetchedAt).toLocaleTimeString('en-SG', { timeZone: 'Asia/Singapore' });
  const old = failed || age > STALE;
  $('services').classList.toggle('old', old);
  $('status').textContent = old
    ? `Could not update. The faded times are from ${at}, ${Math.max(1, Math.round(age / 60000))} min ago.`
    : lastGood.services.length ? `Updated ${at}` : `No buses listed for this stop (checked ${at}).`;
}

async function load() {
  const code = current;
  try {
    const r = await fetch(`/api/arrivals?stop=${code}`, { cache: 'no-store' });
    if (!r.ok) throw new Error();
    const data = await r.json();
    if (code !== current) return;
    lastGood = data;
    freshness(false);
    render();
  } catch {
    if (code !== current) return;
    if (lastGood) { freshness(true); render(); }
    else $('status').textContent = 'Bus times are unavailable. Check your connection and try again.';
  }
}

async function loadInfo() {
  const code = current;
  try {
    const r = await fetch(`/api/stopinfo?stop=${code}`);
    if (!r.ok) return;
    const data = await r.json();
    if (code !== current) return;
    info = data.services;
    render();
  } catch {}
}

const favLabel = () => { $('fav').textContent = favs.includes(current) ? '★ Saved' : '☆ Save'; };

function route() {
  const code = location.hash.slice(1);
  const tab = /^\d{5}$/.test(code) ? 'bus' : ['bus', 'mrt'].includes(code) ? code : 'plan';
  for (const t of ['plan', 'bus', 'mrt']) {
    $(t).hidden = t !== tab;
    $(`tab-${t}`).setAttribute('aria-current', t === tab ? 'page' : 'false');
  }
  current = /^\d{5}$/.test(code) ? code : null;
  clearInterval(timer);
  lastGood = null;
  info = null;
  $('services').classList.remove('old');
  $('services').replaceChildren();
  $('listBox').hidden = !!current;
  $('tripMsg').textContent = '';
  $('stop').hidden = !current;
  if (!current) return search();
  const s = byCode[current];
  $('stopName').textContent = s ? s[1] : `Stop ${current}`;
  $('stopInfo').textContent = s ? `${current} · ${s[2]}` : '';
  $('status').textContent = 'Loading…';
  favLabel();
  load();
  loadInfo();
  timer = setInterval(() => { if (!document.hidden) load(); }, 20000);
}

$('q').oninput = () => { if (current) location.hash = 'bus'; else search(); };
function trip(field) {
  const s = byCode[current];
  if (!s) return ($('tripMsg').textContent = 'Stop details are still loading. Try again in a moment.');
  window.dispatchEvent(new CustomEvent('trip', { detail: { field, place: { name: s[1], lat: s[3], lng: s[4] } } }));
  location.hash = 'plan';
}
$('tripFrom').onclick = () => trip('from');
$('tripTo').onclick = () => trip('to');
$('near').onclick = () => { if (current) location.hash = 'bus'; near(); };
$('back').onclick = () => { location.hash = 'bus'; };
$('refresh').onclick = load;
$('fav').onclick = () => {
  favs = favs.includes(current) ? favs.filter((c) => c !== current) : [...favs, current];
  try { localStorage.setItem('favs', JSON.stringify(favs)); } catch {}
  favLabel();
};
document.addEventListener('visibilitychange', () => { if (!document.hidden && current) { render(); load(); } });
window.addEventListener('hashchange', route);

route();
fetch('/api/stops').then((r) => (r.ok ? r.json() : Promise.reject())).then((list) => {
  stops = list;
  byCode = Object.fromEntries(list.map((s) => [s[0], s]));
  if (!current) search();
  else if (byCode[current]) {
    $('stopName').textContent = byCode[current][1];
    $('stopInfo').textContent = `${current} · ${byCode[current][2]}`;
    render();
  }
}).catch(() => { if (!current) $('msg').textContent = 'Could not load the stop list. You can still enter a 5-digit code.'; });

})();
