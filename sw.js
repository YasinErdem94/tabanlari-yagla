// Çevrimdışı çalışma. Kural: sayfa her zaman önce internetten gelir (yeni sürüm takılı kalmaz),
// adı içeriğe bağlı dosyalar (assets/) önbellekten, ses ve ikonlar önbellekten verilip arkada tazelenir.
const CACHE = 'ty-v1';
const PAGE = './index.html';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('ty-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

/** Yeni sayfa gelince, onun artık anmadığı eski sürüm paketlerini siler. */
async function prune(cache, html) {
  const refs = html.match(/assets\/[\w.-]+/g) || [];
  if (!refs.length) return;
  for (const r of await cache.keys()) {
    const m = new URL(r.url).pathname.match(/assets\/index-[\w-]+\.(?:js|css)$/);
    if (m && !refs.includes(m[0])) await cache.delete(r);
  }
}

async function page(req, event) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(req, { cache: 'no-cache' });
    if (res.ok) {
      const copy = res.clone(), read = res.clone();
      event.waitUntil((async () => { await cache.put(PAGE, copy); await prune(cache, await read.text()); })());
    }
    return res;
  } catch (err) {
    const old = await cache.match(PAGE);
    if (old) return old;
    throw err;
  }
}

async function asset(req, event, immutable) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req.url);
  if (hit && immutable) return hit;
  const net = fetch(req.url).then(async res => {
    if (res.status === 200) await cache.put(req.url, res.clone());
    return res;
  });
  if (!hit) return net;
  event.waitUntil(net.catch(() => {}));
  return hit;
}

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (req.mode === 'navigate') { e.respondWith(page(req, e)); return; }
  if (req.headers.has('range') || !url.href.startsWith(self.registration.scope)) return;
  if (/\/assets\//.test(url.pathname)) e.respondWith(asset(req, e, true));
  else if (/\.(png|wav|ogg|m4a|mp3|webmanifest)$/.test(url.pathname)) e.respondWith(asset(req, e, false));
});
