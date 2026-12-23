(() => {
const $ = (id) => document.getElementById(id);
let svg, full, view, loading = false;
const names = new Map();

const apply = () => svg.setAttribute('viewBox', `${view.x} ${view.y} ${view.w} ${view.h}`);
const whole = () => { view = { ...full }; apply(); };
function zoom(factor, cx = view.x + view.w / 2, cy = view.y + view.h / 2) {
  const w = Math.min(full.w, Math.max(full.w / 12, view.w * factor)), k = w / view.w;
  view = { x: cx - (cx - view.x) * k, y: cy - (cy - view.y) * k, w, h: view.h * k };
  apply();
}
// Screen point to map coordinates
const toMap = (x, y) => new DOMPoint(x, y).matrixTransform(svg.getScreenCTM().inverse());
// NFKD splits joined letters such as "ffl" in the map's text
const plain = (s) => s.normalize('NFKD').toLowerCase().replace(/[^a-z]/g, '');

// Long names are drawn as separate lines of text, so join lines stacked on top of each other
function index() {
  const lines = [...svg.querySelectorAll('text')]
    .map((t) => ({ t, r: t.getBoundingClientRect(), text: t.textContent.trim() }))
    .filter((l) => l.r.width > 0 && l.text);
  const below = (a, b) => b.r.top > a.r.top && b.r.top - a.r.top < a.r.height * 1.4 &&
    Math.min(a.r.right, b.r.right) > Math.max(a.r.left, b.r.left);
  lines.forEach((first, i) => {
    let group = [first];
    while (group.length < 3) {
      const next = lines.slice(i + 1, i + 4).find((l) => below(group.at(-1), l));
      if (!next) break;
      group = [...group, next];
    }
    for (let n = 1; n <= group.length; n++) {
      const part = group.slice(0, n), label = part.map((l) => l.text).join(' ');
      if (plain(label).length > 2 && !names.has(plain(label))) names.set(plain(label), part.map((l) => l.t));
    }
  });
}
const find = (q) => names.get(q) || [...names].find(([n]) => n.startsWith(q))?.[1];

function focus(texts, level, mark) {
  svg.querySelectorAll('.found').forEach((t) => t.classList.remove('found'));
  if (mark) texts.forEach((t) => t.classList.add('found'));
  whole();
  const r = texts[0].getBoundingClientRect(), c = toMap(r.x + r.width / 2, r.y + r.height / 2);
  view = { x: c.x - full.w / level / 2, y: c.y - full.h / level / 2, w: full.w / level, h: full.h / level };
  apply();
}

// Hide planned lines and stations (dashed or grey in the source map) and its legend
function openOnly() {
  const planned = ['rgb(0, 153, 170)', 'rgb(120, 190, 32)', 'rgb(145, 6, 6)', 'rgb(242, 102, 181)', 'rgb(135, 206, 250)'];
  // The legend is drawn as wide coloured boxes
  const boxes = [...svg.querySelectorAll('path, rect')].filter((e) => {
    const c = getComputedStyle(e);
    return c.stroke === 'none' && c.fill !== 'none' && c.fill !== 'rgb(255, 255, 255)' && e.getBBox().width > 150;
  }).map((e) => e.getBoundingClientRect());
  const legend = boxes.length && { left: Math.min(...boxes.map((r) => r.left)) - 2, right: Math.max(...boxes.map((r) => r.right)) + 2,
    top: Math.min(...boxes.map((r) => r.top)) - 2, bottom: Math.max(...boxes.map((r) => r.bottom)) + 2 };
  const inLegend = (e) => { const r = e.getBoundingClientRect(); return legend && r.left >= legend.left && r.right <= legend.right && r.top >= legend.top && r.bottom <= legend.bottom; };
  const doomed = [];
  for (const e of svg.querySelectorAll('path, line, polyline, rect, circle, ellipse, text')) {
    const s = getComputedStyle(e), t = e.textContent.trim();
    const future = e.tagName === 'text'
      ? s.fill === 'rgb(170, 170, 170)' || s.fill === 'rgb(255, 255, 255)' || /Line \(|Laluan|RTS|Map|MAP|Peta|Correct|Betul|future|hadapan|Station|Stesen|\(20\d\d\)|^CR\d|^JS\d|Bukit Chagar|Johor/.test(t)
      : s.strokeDasharray !== 'none' || planned.includes(s.stroke) || planned.includes(s.fill);
    if (future || inLegend(e)) doomed.push(e);
  }
  // A planned station's dot sits nearest to a planned (hidden) name, so it goes too
  const scale = svg.getScreenCTM().a;
  const names = [...svg.querySelectorAll('text')].filter((t) => t.textContent.trim())
    .map((t) => ({ r: t.getBoundingClientRect(), planned: doomed.includes(t) }));
  const gap = (r, x, y) => Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
  for (const e of svg.querySelectorAll('circle, ellipse, path')) {
    const r = e.getBoundingClientRect(), w = r.width / scale, h = r.height / scale;
    if (!w || w > 20 || Math.abs(w - h) > 1 || getComputedStyle(e).fill !== 'rgb(255, 255, 255)') continue;
    const x = r.x + r.width / 2, y = r.y + r.height / 2;
    let best = null;
    for (const n of names) if (!best || gap(n.r, x, y) < gap(best.r, x, y)) best = n;
    // Keep any dot that has an open station's name right beside it
    if (best?.planned && !names.some((n) => !n.planned && gap(n.r, x, y) < 8 * scale)) doomed.push(e);
  }
  // Hide after measuring, so nothing moves while we look
  doomed.forEach((e) => { e.style.display = 'none'; });
  // The source map spells Teck Whye as "Tech Whye"
  for (const t of svg.querySelectorAll('text')) if (t.style.display !== 'none' && t.textContent.trim() === 'Tech') t.textContent = 'Teck';
  // Fit the view to what is left
  const b = svg.getBBox();
  full = { x: b.x - 15, y: b.y - 15, w: b.width + 30, h: b.height + 30 };
  whole();
}

async function load() {
  if (svg || loading) return;
  loading = true;
  $('mrtMsg').textContent = 'Loading the map…';
  try {
    const r = await fetch('/mrt-map.svg');
    if (!r.ok) throw new Error();
    const doc = new DOMParser().parseFromString(await r.text(), 'image/svg+xml');
    const root = doc.documentElement;
    if (root.nodeName !== 'svg') throw new Error();
    // Drop anything that could run code before adding it to the page
    root.querySelectorAll('script, foreignObject').forEach((n) => n.remove());
    for (const n of [root, ...root.querySelectorAll('*')])
      for (const a of [...n.attributes]) if (/^on/i.test(a.name) || /^\s*javascript:/i.test(a.value)) n.removeAttribute(a.name);
    svg = document.importNode(root, true);
    const box = (svg.getAttribute('viewBox') || `0 0 ${parseFloat(svg.getAttribute('width'))} ${parseFloat(svg.getAttribute('height'))}`).split(/[\s,]+/).map(Number);
    full = { x: box[0], y: box[1], w: box[2], h: box[3] };
    svg.removeAttribute('width'); svg.removeAttribute('height');
    svg.setAttribute('aria-label', 'Singapore MRT and LRT system map');
    $('mrtBox').replaceChildren(svg);
    whole();
    openOnly();
    index();
    // Start on the city centre so names are readable on a phone
    const middle = find('dhobyghaut');
    if (middle && $('mrtBox').clientWidth < 600) focus(middle, 3, false);
    $('mrtMsg').textContent = '';
    gestures();
  } catch {
    $('mrtMsg').textContent = 'Could not load the map. Check your connection and open this tab again.';
  }
  loading = false;
}

function gestures() {
  const points = new Map();
  svg.onpointerdown = (e) => { svg.setPointerCapture(e.pointerId); points.set(e.pointerId, e); };
  svg.onpointerup = svg.onpointercancel = (e) => points.delete(e.pointerId);
  svg.onpointermove = (e) => {
    const old = points.get(e.pointerId);
    if (!old) return;
    if (points.size === 2) {
      const other = [...points.values()].find((p) => p.pointerId !== e.pointerId);
      const dist = (p) => Math.hypot(p.clientX - other.clientX, p.clientY - other.clientY);
      const mid = toMap((e.clientX + other.clientX) / 2, (e.clientY + other.clientY) / 2);
      if (dist(e) > 0) zoom(dist(old) / dist(e), mid.x, mid.y);
    } else {
      const a = toMap(old.clientX, old.clientY), b = toMap(e.clientX, e.clientY);
      view.x -= b.x - a.x; view.y -= b.y - a.y; apply();
    }
    points.set(e.pointerId, e);
  };
}

$('zoomIn').onclick = () => svg && zoom(0.65);
$('zoomOut').onclick = () => svg && zoom(1.55);
$('whole').onclick = () => svg && whole();
let picked;
function pick(station) {
  const [name, codes] = station;
  picked = station;
  $('stationCard').hidden = false;
  $('pickedName').textContent = `${name} ${station[2]}`;
  $('pickedTags').replaceChildren(...codes.map((c) => Object.assign(document.createElement('b'), { textContent: c, className: `line ${c}` })));
  $('station').value = name;
  $('stationHits').hidden = true;
  const hit = svg && find(plain(name));
  if (!hit) return ($('mrtMsg').textContent = svg ? 'That station is not labelled on the map.' : 'The map is still loading.');
  $('mrtMsg').textContent = '';
  focus(hit, 5, true);
}
function suggest() {
  const q = plain($('station').value);
  const found = q.length < 2 ? [] : window.STATIONS.filter(([n]) => plain(n).includes(q))
    .sort((a, b) => plain(b[0]).startsWith(q) - plain(a[0]).startsWith(q) || a[0].localeCompare(b[0])).slice(0, 6);
  $('stationHits').hidden = !found.length;
  $('mrtMsg').textContent = q.length >= 2 && !found.length ? 'No station found.' : '';
  $('stationHits').replaceChildren(...found.map((station) => {
    const [name, codes, type] = station;
    const li = document.createElement('li'), b = document.createElement('button');
    b.type = 'button';
    b.append(Object.assign(document.createElement('span'), { textContent: `${name} ${type}` }));
    const tags = document.createElement('span');
    tags.append(...codes.map((c) => Object.assign(document.createElement('b'), { textContent: c, className: `line ${c}` })));
    b.append(tags);
    b.onclick = () => pick(station);
    li.append(b);
    return li;
  }));
}
$('station').oninput = () => { $('stationCard').hidden = true; suggest(); };

// Find the station's position, then hand it to the Plan tab
async function trip(field) {
  const [name, , type] = picked;
  $('mrtMsg').textContent = 'Opening Plan…';
  try {
    const r = await fetch(`/api/search?q=${encodeURIComponent(`${name} ${type} station`)}`);
    const hit = r.ok && (await r.json())[0];
    if (!hit) throw new Error();
    $('mrtMsg').textContent = '';
    window.dispatchEvent(new CustomEvent('trip', { detail: { field, place: { name: `${name} ${type}`, lat: hit.lat, lng: hit.lng } } }));
    location.hash = 'plan';
  } catch { $('mrtMsg').textContent = 'Could not open this station in Plan. Check your signal and try again.'; }
}
$('stationFrom').onclick = () => trip('from');
$('stationTo').onclick = () => trip('to');
$('station').onkeydown = (e) => { if (e.key === 'Enter') $('stationHits').querySelector('button')?.click(); };
const show = () => { if (!$('mrt').hidden) load(); };
window.addEventListener('hashchange', show);
show();
})();
