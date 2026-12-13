/* Kharcha service worker
 *  - app shell + icons precached; /_next/static and icons are cache-first (content-hashed)
 *  - page navigations and RSC data: network-first (4s) with last-good copy as fallback, then /offline
 *  - API calls and every non-GET request are never touched, so writes always reach the server
 *    (offline cash entries are queued by the page itself, see src/lib/offlineQueue.ts) */
const V = 'kharcha-v1';
const STATIC = `${V}-static`;
const PAGES = `${V}-pages`;
const PRECACHE = ['/offline', '/manifest.json', '/icons/icon-192.png', '/icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(STATIC).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => !k.startsWith(V)).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'CLEAR_CACHES') e.waitUntil(caches.delete(PAGES)); // app was locked
});

function networkFirst(req, timeoutMs) {
  return new Promise((resolve) => {
    let settled = false;
    const fallback = () => caches.match(req).then((hit) => hit || (req.mode === 'navigate' ? caches.match('/offline') : Response.error()));
    const timer = setTimeout(() => { if (!settled) caches.match(req).then((hit) => { if (hit && !settled) { settled = true; resolve(hit); } }); }, timeoutMs);
    fetch(req).then((res) => {
      clearTimeout(timer);
      if (settled) { if (res.ok) caches.open(PAGES).then((c) => c.put(req, res.clone())); return; }
      settled = true;
      if (res.ok && !res.redirected) { const copy = res.clone(); caches.open(PAGES).then((c) => c.put(req, copy)); }
      resolve(res);
    }).catch(() => { clearTimeout(timer); if (!settled) { settled = true; fallback().then(resolve); } });
  });
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname === '/sw.js' || url.pathname.startsWith('/unlock')) return;

  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/icons/')) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(STATIC).then((c) => c.put(req, copy)); }
      return res;
    })));
    return;
  }
  if (req.mode === 'navigate' || req.headers.get('RSC')) e.respondWith(networkFirst(req, 4000));
});
