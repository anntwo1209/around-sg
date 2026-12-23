const CACHE = 'aroundsg-v10';
const SHELL = ['/', '/styles.css', '/vendor/leaflet.css', '/vendor/leaflet.js', '/trip.js', '/bus.js', '/plan.js', '/now.js', '/mrt.js', '/stations.js', '/manifest.webmanifest', '/icon-192.png', '/mascot.svg'];

self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // Arrival times are never cached, so old times can't pass as current
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/') && url.pathname !== '/api/stops') return;
  e.respondWith(fetch(e.request).then((res) => {
    if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy))); }
    return res;
  }).catch(async () => (await caches.match(e.request)) || Response.error()));
});
