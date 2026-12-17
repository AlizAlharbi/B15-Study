// The text of every lecture slide (content file "slides", made by build/extract_slides.py): one entry per slide
// file, one string per slide. Used by Search and Files ("inside the slides") and by B15 AI (js/aisrc.js). The
// content file "docs" holds the same for the summaries, lab guides and the block book.
import * as D from './data.js';

const cache = new Map(); // block id -> Promise<deck[]>
export const norm = (s) => String(s ?? '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
const pretty = (n) => n.replace(/\.[^.]+$/, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();

/** Every slide deck of the block: { f (its file in the library, or null), lec, title, pages[], low[], ocr:Set }.
 *  name 'docs' gives the same for the summaries, lab guides and block book (content file "docs"). */
export function decks(bid = D.currentBlockId(), name = 'slides') {
  const ck = name + ':' + bid;
  if (!cache.has(ck)) cache.set(ck, (async () => {
    const d = await D.data(name, bid); if (!d?.files) return [];
    const lib = new Map(D.files(bid).map((f) => [f.order + '/' + f.name, f]));
    return d.files.map((x, i) => {
      const f = lib.get(x.cat + '/' + x.name) || null;
      const lec = x.lec || f?.lec || null; const full = x.title || f?.note || pretty(x.name);
      // "2.04 Lower limb bones" with lecture 2.04: the code is shown beside the title, so it is not kept inside it
      const title = lec && full.startsWith(lec) ? full.slice(lec.length).replace(/^[\s·:–-]+/, '') || full : full;
      return { i, f, lec, title, cat: (f?.cat || x.cat.replace(/^\d+[_ -]*/, '')).replace(/_/g, ' '), pages: x.p, low: x.p.map(norm), ocr: new Set(x.ocr || []) };
    }).filter((x) => x.f);
  })().catch((e) => { cache.delete(ck); throw e; }));
  return cache.get(ck);
}
export const forget = () => cache.clear();

/** Slides that hold every word. -> [{ deck, page (1-based), text, ocr }], best first. */
export async function find(words, { limit = 400, bid } = {}) {
  if (!words.length) return [];
  const out = [];
  for (const d of await decks(bid)) for (let p = 0; p < d.low.length; p++) {
    const t = d.low[p]; if (!t || !words.every((w) => t.includes(w))) continue;
    let n = 0; for (const w of words) n += t.split(w).length - 1;
    out.push({ deck: d, page: p + 1, text: d.pages[p], ocr: d.ocr.has(p + 1), score: n / Math.sqrt(40 + t.length) + (words.every((w) => t.slice(0, 90).includes(w)) ? 1 : 0) });
  }
  return out.sort((a, b) => b.score - a.score || a.deck.i - b.deck.i || a.page - b.page).slice(0, limit);
}

// ---- words of a text, for ranking (js/aisrc.js)
const STOP = new Set('a an and are as at be but by can do does for from how i in is it its me my of on or so than that the their them then there these this to was what when where which who why will with you your explain describe define tell give list about between difference'.split(' '));
export const toks = (s) => norm(s).split(/[^a-z0-9\u0600-\u06ff]+/).filter((w) => w.length > 1 && !STOP.has(w));
