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
const plain = (s) => s.toLowerCase().replace(/[^a-z]/g, '');

async function load() {
  if (svg || loading) return;
  loading = true;
  $('mrtMsg').textContent = 'Loading the map…';
  try {
    const r = await fetch('/api/mrtmap');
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
    for (const t of svg.querySelectorAll('text')) if (plain(t.textContent).length > 2) names.set(plain(t.textContent), t);
    $('stations').replaceChildren(...[...names.values()].map((t) => {
      const o = document.createElement('option');
      o.value = [...t.children].length ? [...t.children].map((c) => c.textContent.trim()).join(' ') : t.textContent.trim();
      return o;
    }));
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
$('station').oninput = () => {
  const q = plain($('station').value);
  if (!svg || q.length < 3) return ($('mrtMsg').textContent = '');
  const hit = names.get(q) || [...names].find(([n]) => n.startsWith(q))?.[1];
  if (!hit) return ($('mrtMsg').textContent = 'No station found on the map.');
  $('mrtMsg').textContent = '';
  svg.querySelector('.found')?.classList.remove('found');
  hit.classList.add('found');
  whole();
  const r = hit.getBoundingClientRect(), c = toMap(r.x + r.width / 2, r.y + r.height / 2);
  view = { x: c.x - full.w / 10, y: c.y - full.h / 10, w: full.w / 5, h: full.h / 5 };
  apply();
};
const show = () => { if (!$('mrt').hidden) load(); };
window.addEventListener('hashchange', show);
show();
})();
