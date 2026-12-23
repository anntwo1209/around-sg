(() => {
const $ = (id) => document.getElementById(id);
const LOAD = { SEA: 'Seats', SDA: 'Standing', LSD: 'Nearly full' };
let stops = [], byCode = {}, current = null, timer, lastGood = null, info = null;
const STALE = 90e3;
const DAY = { wd: 'Weekdays', sat: 'Saturdays', sun: 'Sundays' };
let favs = [];
try { favs = JSON.parse(localStorage.getItem('favs')) || []; } catch {}

function el(tag, text, cls) {
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}

function showList(title, items, empty) {
  $('listTitle').textContent = title;
  $('list').replaceChildren(...items.map((s) => {
    const b = el('button');
    b.append(el('strong', s[1]), el('div', `${s[0]} · ${s[2]}`, 'muted'));
    b.onclick = () => { location.hash = s[0]; };
    if (title === 'Saved stops') {
      const live = el('div', 'Checking live times…', 'live');
      b.append(live); savedTimes(s[0], live);
    }
    const li = el('li'); li.append(b); return li;
  }));
  $('msg').textContent = items.length ? '' : empty;
}

const showFavs = () => showList('Saved stops', favs.map((c) => byCode[c] || [c, `Stop ${c}`, '']),
  'No saved stops yet. Find a stop, then tap Save to keep it here with its live times.');

async function savedTimes(code, target) {
  try {
    const r = await fetch(`/api/arrivals?stop=${code}`, { cache: 'no-store' });
    if (!r.ok) throw new Error();
    const { services } = await r.json();
    target.textContent = services.slice(0, 6).map((s) => {
      const b = s.buses.find((x) => Date.parse(x.time) > Date.now() - 60000);
      if (!b) return `${s.no}: –`;
      const m = Math.floor((new Date(b.time) - Date.now()) / 60000);
      return `${s.no}: ${m <= 0 ? 'Arr' : `${b.live ? '' : '~'}${m} min`}`;
    }).join('  ·  ') || 'No buses listed now.';
  } catch { target.textContent = 'Live times unavailable.'; }
}
// Keep saved stops current while they are on screen
setInterval(() => {
  if (!document.hidden && !current && !$('bus').hidden && !$('q').value && $('listTitle').textContent === 'Saved stops') showFavs();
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

function cell(b, loop) {
  const d = el('div', '', `bus ${b.load || ''}`);
  const min = Math.floor((new Date(b.time) - Date.now()) / 60000);
  d.append(el('strong', min <= 0 ? 'Now' : `${b.live ? '' : '~'}${min} min`), el('small', LOAD[b.load] || ''));
  if (loop) d.append(el('small', b.visit === 2 ? '2nd call of loop' : '1st call of loop'));
  return d;
}

function render() {
  // Services with a timetable stay listed even when no bus is on the way
  const listed = lastGood?.services || [];
  const quiet = Object.keys(info || {}).filter((no) => !listed.some((s) => s.no === no)).map((no) => ({ no, buses: [] }));
  if (!lastGood) return;
  const day = Trip.dayType(Date.now());
  $('services').replaceChildren(...[...listed, ...quiet].sort((a, b) => a.no.localeCompare(b.no, 'en', { numeric: true })).map((s) => {
    const li = el('li', '', 'svc'), head = el('div'), times = el('div', '', 'times');
    head.append(el('span', s.no, 'no'));
    if (byCode[s.to]) head.append(el('span', `to ${byCode[s.to][1]}`, 'muted'));
    const coming = s.buses.filter((b) => Date.parse(b.time) > Date.now() - 60000);
    const loop = new Set(coming.map((b) => b.visit)).size > 1;
    times.append(...coming.map((b) => cell(b, loop)));
    if (!coming.length) times.append(el('span', 'No time available', 'muted'));
    li.append(head, times);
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
