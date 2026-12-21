// Content access: the decrypted index, per-block data files, images and files.
import { fetchJSON, blobURL, keyFile, setVersions, mode, useFreeKey } from './crypto.js';
import * as store from './store.js';

let index = null;
export async function loadIndex() {
  const k = await keyFile();
  // a device that holds only the free key gets the free index: the free files and nothing else
  index = await fetchJSON(mode() === 'paid' ? k.index : k.free.index);
  setVersions(index.ver);
  if (mode() === 'paid' && index.site.freeKey) {
    const ids = []; for (const b of Object.values(index.blocks)) { ids.push(...Object.values(b.fdata || {})); for (const f of b.files || []) if (f.free) { ids.push(f.id); if (f.thumb) ids.push(f.thumb); } }
    await useFreeKey(index.site.freeKey, ids);
  }
  return index;
}
/** True on a device opened with the free code: only the Files page, with the free files. */
export const isFree = () => !!index?.free;
export const site = () => index.site;
/** Is there a B15 AI to show? The class service is switched on, or this device holds the student's own AI key. */
/** The B15 AI page is in the menu for every account (never with the free code); it explains itself when it cannot answer yet. */
export const aiShown = () => !!index && !index.free;
/** Can B15 AI answer right now: the class service is on, or this device holds the student's own key. */
export const aiUsable = () => { if (!aiShown()) return false; if (index.site?.ai?.url) return true; try { return !!localStorage.getItem('b15dev:aikey'); } catch { return false; } };
export const blocks = () => index.site.blocks.filter((b) => index.blocks[b.id]);
export const built = () => index.built;
export function currentBlockId() {
  const want = store.settings().block;
  return index.blocks[want] ? want : blocks()[0]?.id;
}
export const manifest = (bid = currentBlockId()) => index.blocks[bid];
export const blockMeta = (bid = currentBlockId()) => index.site.blocks.find((b) => b.id === bid);

/** Loads one of a block's data files (block, questions, notes, ospe_labs, past, osce, atlas). */
export async function data(name, bid = currentBlockId()) {
  const id = manifest(bid)?.data[name];
  if (!id) return null;
  const d = await fetchJSON(id);
  if (name === 'notes' && d && !tidied.has(d)) { tidied.add(d); for (const l of Object.values(d)) for (const s of l.slides || []) s.b = (s.b || []).map((x) => x.replace(/^[•–]\s+/, '')); }
  return d;
}
const tidied = new WeakSet(); // study notes whose points had a second bullet mark typed in front, cleaned once
/** Like data(), for a file the page cannot work without: a clear message instead of a crash. */
export async function need(name, bid = currentBlockId()) {
  const d = await data(name, bid);
  if (d == null) throw new Error('This page needs the newest content. Reload the page (pull down to refresh, or Ctrl+Shift+R).');
  return d;
}
export async function imgURL(name, bid = currentBlockId()) {
  const id = manifest(bid)?.img[name];
  if (!id) throw new Error('missing image ' + name);
  return blobURL(id, 'image/webp');
}
export const files = (bid = currentBlockId()) => manifest(bid)?.files || [];
/** The margins copies of lectures whose own slides file is on the site: the same lecture twice. A search lists
 *  the lecture file only; the margins copy stays under its own category and on the lecture's page. -> Set of ids */
export function marginTwins(bid = currentBlockId()) {
  const fs = files(bid); const have = new Set();
  for (const f of fs) if (f.order.startsWith('16') && f.lec) for (const c of String(f.lec).split(',')) have.add(c.trim());
  const out = new Set();
  for (const f of fs) if (f.order.startsWith('10') && f.lec && String(f.lec).split(',').every((c) => have.has(c.trim()))) out.add(f.id);
  return out;
}
export const fileURL = (f, onProgress) => blobURL(f.id, f.mime, { gz: f.gz, onProgress });

// Lazy, decrypted images: <img data-img="name.webp" alt="..."> inside a container -> hydrate(container)
let io = null;
export function hydrate(root, bid = currentBlockId()) {
  if (!io) {
    io = new IntersectionObserver((ents) => {
      for (const e of ents) {
        if (!e.isIntersecting) continue;
        const el = e.target; io.unobserve(el);
        imgURL(el.dataset.img, el.dataset.block).then((u) => { el.src = u; el.classList.remove('ph'); el.decode?.().catch(() => {}); })
          .catch(() => { el.alt = 'Image could not be loaded'; el.classList.remove('ph'); });
      }
    }, { rootMargin: '300px' });
  }
  for (const el of root.querySelectorAll('img[data-img]:not([src])')) { el.dataset.block ||= bid; el.classList.add('ph'); io.observe(el); }
}
