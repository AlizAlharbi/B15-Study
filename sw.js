// Offline support. Network first (so updates show at once), cache as the fallback.
// Only encrypted content and the app's own code are cached: nothing readable without a student account.
const CACHE = 'b15-v2';
const MAX_CACHE_BYTES = 8 * 1048576; // skip very large files (PDFs) to keep the cache small

self.addEventListener('install', (e) => { self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', (e) => {
  const req = e.request; const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await fetch(req, { cache: url.pathname.includes('/content/') && url.search ? 'default' : 'no-cache' });
      const len = Number(res.headers.get('content-length') || 0);
      if (res.ok && res.type === 'basic' && len < MAX_CACHE_BYTES) {
        const copy = res.clone();
        (async () => {
          if (url.search) for (const old of await cache.keys(req, { ignoreSearch: true })) if (old.url !== req.url) await cache.delete(old);
          await cache.put(req, copy);
        })().catch(() => {});
      }
      return res;
    } catch (err) {
      const hit = await cache.match(req, { ignoreSearch: true }) || (req.mode === 'navigate' ? await cache.match('./') || await cache.match('index.html') : null);
      if (hit) return hit;
      throw err;
    }
  })());
});
