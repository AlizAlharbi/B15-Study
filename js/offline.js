// Saves a block for use without internet. Every request goes through the service worker, which keeps a copy
// (still encrypted: nothing in the cache can be read without a student account).
import * as D from './data.js';
import * as store from './store.js';
import { contentURL } from './crypto.js';

const EXTRA = ['./', 'index.html', 'manifest.webmanifest', 'css/app.css', 'sw.js',
  'vendor/fonts/inter.woff2', 'vendor/fonts/fraunces.woff2', 'vendor/fonts/atkinson-400.woff2', 'vendor/fonts/atkinson-700.woff2', 'vendor/fonts/plex-arabic.woff2',
  'vendor/pdfjs/pdf.min.mjs', 'vendor/pdfjs/pdf.worker.min.mjs',
  'icons/logo-192.webp', 'icons/logo-512.webp', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-180.png', 'icons/favicon-32.png', 'icons/favicon-64.png',
  ...['brachial-plexus', 'shoulder-spaces', 'cubital-fossa', 'carpal-tunnel', 'snuffbox', 'femoral-triangle', 'lumbosacral-plexus', 'knee-ligaments', 'popliteal-fossa', 'lumbar-disc'].map((m) => `icons/3d/${m}.webp`),
  ...['shoulder-spaces', 'cubital-fossa', 'carpal-tunnel', 'snuffbox', 'femoral-triangle', 'knee-ligaments', 'popliteal-fossa', 'lumbar-disc'].map((m) => `vendor/bones/${m}.bin`),
  ...['shoulder-arm', 'forearm-hand', 'hip-thigh', 'leg-foot'].flatMap((m) => [`icons/3d/${m}.webp`, `vendor/body/${m}.bin`]),
  ...['ul', 'mc3', 'mc4', 'mc5', 'mc6', 'll', 'mc9', 'mc9s', 'mc10', 'mc11', 'mc12', 'mc13'].map((m) => `vendor/spec/${m}.bin`)];

export const canSave = () => 'serviceWorker' in navigator && 'caches' in window;
export const isReady = () => !!navigator.serviceWorker?.controller;
/** What was saved on this device: { at, built, n } or null. */
export const saved = (bid = D.currentBlockId()) => { const s = store.get(`offline:${bid}`, null); return s && typeof s === 'object' ? s : null; };
export const isCurrent = (bid = D.currentBlockId()) => saved(bid)?.built === D.built();

/**
 * Downloads the app, the block's questions, notes and data, and all its pictures (not the big PDF files).
 * onProgress(done, total). loadAllViews() loads every page's code so it is in the list. Returns { n, failed }.
 */
export async function saveOffline({ bid = D.currentBlockId(), onProgress, loadAllViews, signal, onlyMissing = false } = {}) {
  if (!canSave()) throw new Error('This browser cannot save the site for offline use.');
  if (!isReady()) throw new Error('Reload the page once, then try again (the offline helper starts on the second visit).');
  await loadAllViews?.().catch(() => {});
  const m = D.manifest(bid); const key = await (await fetch('content/key.json', { cache: 'no-cache' })).json();
  const ids = [key.index, ...Object.values(m.data), ...Object.values(m.img), ...m.files.map((f) => f.thumb).filter(Boolean)];
  // every script, style and font this tab has loaded, plus the few it may not have needed yet
  const app = performance.getEntriesByType('resource').map((r) => r.name).filter((u) => u.startsWith(location.origin) && !u.includes('/content/'));
  const abs = (u) => new URL(u, location.href).href;
  let content = ids.map((id) => abs(contentURL(id)));
  // Content addresses carry their version (?v=), so a copy already in the cache is the right one: an update only downloads what changed.
  if (onlyMissing) content = (await Promise.all(content.map(async (u) => ((await caches.match(u)) ? null : u)))).filter(Boolean);
  const urls = [...new Set([...EXTRA.map(abs), ...app, abs('content/key.json'), ...content])];
  let done = 0; let failed = 0; let i = 0;
  const worker = async () => {
    while (i < urls.length) {
      if (signal?.aborted) return;
      const u = urls[i++];
      try { const r = await fetch(u); if (!r.ok) failed++; else await r.arrayBuffer(); } catch { failed++; }
      onProgress?.(++done, urls.length);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  if (signal?.aborted) return { n: done, failed, stopped: true };
  try { await navigator.storage?.persist?.(); } catch { /* optional */ }
  if (failed <= urls.length * 0.02) store.set(`offline:${bid}`, { at: new Date().toISOString(), built: D.built(), n: urls.length - failed });
  if (!failed) await prune().catch(() => {});
  return { n: urls.length, failed };
}

/** Removes saved content that the site no longer has (replaced or deleted files), so the offline copy does not grow for ever. */
async function prune() {
  const keep = new Set([new URL('content/key.json', location.href).pathname]);
  const add = (id) => { if (id) keep.add(new URL(contentURL(id), location.href).pathname); };
  add((await (await fetch('content/key.json')).json()).index);
  for (const b of D.blocks()) { const m = D.manifest(b.id); [...Object.values(m.data), ...Object.values(m.img)].forEach(add); m.files.forEach((f) => { add(f.id); add(f.thumb); }); }
  for (const name of await caches.keys()) {
    const c = await caches.open(name);
    for (const req of await c.keys()) { const u = new URL(req.url); if (u.pathname.includes('/content/') && !keep.has(u.pathname)) await c.delete(req); }
  }
}
