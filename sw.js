// Offline support. Network first (so updates show at once), cache as the fallback.
// Only encrypted content and the app's own code are cached: nothing readable without a student account.
const CACHE = 'b15-v2';
const MAX_CACHE_BYTES = 8 * 1048576; // skip very large files (PDFs) to keep the cache small

// f/<file id>/<name>: a study file opened under its own name (js/filelink.js). It is not on the server: an open,
// logged-in B15 tab unlocks it and hands it over, and it is never cached.
const FILES = new URL('f/', self.registration.scope).href;
self.addEventListener('message', (e) => { if (e.data?.t === 'b15-ping') e.ports[0]?.postMessage({ files: 1 }); });
async function studyFile(id) {
  const tabs = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).filter((c) => !c.url.startsWith(FILES));
  const got = await new Promise((ok) => {
    let left = tabs.length; if (!left) return ok(null);
    let slow = setTimeout(() => ok(null), 4000); // nobody answers: the tab is asleep or logged out
    for (const c of tabs) {
      const ch = new MessageChannel();
      ch.port1.onmessage = ({ data }) => {
        if (data?.taken) { clearTimeout(slow); slow = setTimeout(() => ok(null), 90000); } // it is unlocking the file: a big one on a slow line takes a while
        else if (data?.blob) { clearTimeout(slow); ok(data); } else if (!--left) { clearTimeout(slow); ok(null); }
      };
      c.postMessage({ t: 'b15-file', id }, [ch.port2]);
    }
  });
  if (!got) return new Response('<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>B15 Study</title><body style="font:17px/1.5 system-ui;max-width:32em;margin:15vh auto;padding:0 20px"><h1 style="font-size:1.4em">Open this file again from B15 Study</h1><p>Study files are unlocked by the site while you are logged in, so this address does not work by itself.</p><p><a href="' + new URL('#/files', self.registration.scope).href + '">Go to Files</a></p>', { status: 404, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
  return new Response(got.blob, { headers: { 'content-type': got.blob.type, 'content-length': String(got.blob.size), 'cache-control': 'no-store', 'content-disposition': `inline; filename="${got.name.replace(/[^\x20-\x7e]|["\\]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(got.name)}` } });
}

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
  const f = url.href.startsWith(FILES) && url.pathname.slice(new URL(FILES).pathname.length).match(/^([0-9a-f]+)\//i);
  if (f) return e.respondWith(studyFile(f[1]));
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
