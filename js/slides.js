// The text of every lecture slide (content file "slides", made by build/extract_slides.py): one entry per slide
// file, one string per slide. Used by Search and Files ("inside the slides") and by B15 AI, which is given
// slides from here and nothing else.
import * as D from './data.js';

const cache = new Map(); // block id -> Promise<deck[]>
export const norm = (s) => String(s ?? '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
const pretty = (n) => n.replace(/\.[^.]+$/, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();

/** Every slide deck of the block: { f (its file in the library, or null), lec, title, pages[], low[], ocr:Set }. */
export function decks(bid = D.currentBlockId()) {
  if (!cache.has(bid)) cache.set(bid, (async () => {
    const d = await D.data('slides', bid); if (!d?.files) return [];
    const lib = new Map(D.files(bid).map((f) => [f.order + '/' + f.name, f]));
    return d.files.map((x, i) => {
      const f = lib.get(x.cat + '/' + x.name) || null;
      const lec = x.lec || f?.lec || null; const full = x.title || f?.note || pretty(x.name);
      // "2.04 Lower limb bones" with lecture 2.04: the code is shown beside the title, so it is not kept inside it
      const title = lec && full.startsWith(lec) ? full.slice(lec.length).replace(/^[\s·:–-]+/, '') || full : full;
      return { i, f, lec, title, cat: (f?.cat || x.cat.replace(/^\d+[_ -]*/, '')).replace(/_/g, ' '), pages: x.p, low: x.p.map(norm), ocr: new Set(x.ocr || []) };
    }).filter((x) => x.f);
  })().catch((e) => { cache.delete(bid); throw e; }));
  return cache.get(bid);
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

// ---- ranking for B15 AI: which slides are most about a question (BM25 over all slides of the block)
const STOP = new Set('a an and are as at be but by can do does for from how i in is it its me my of on or so than that the their them then there these this to was what when where which who why will with you your explain describe define tell give list about between difference'.split(' '));
const toks = (s) => norm(s).split(/[^a-z0-9\u0600-\u06ff]+/).filter((w) => w.length > 1 && !STOP.has(w));
const bm = new Map();
async function bm25(bid) {
  if (!bm.has(bid)) {
    const ds = await decks(bid); const docs = []; const df = new Map(); let total = 0;
    for (const d of ds) for (let p = 0; p < d.pages.length; p++) {
      if (d.low[p].length < 25) continue;
      const tf = new Map(); const ws = toks(d.low[p] + ' ' + d.title); for (const w of ws) tf.set(w, (tf.get(w) || 0) + 1);
      for (const w of tf.keys()) df.set(w, (df.get(w) || 0) + 1);
      docs.push({ deck: d, page: p + 1, tf, len: ws.length }); total += ws.length;
    }
    bm.set(bid, { docs, df, avg: total / Math.max(1, docs.length) });
  }
  return bm.get(bid);
}
/** The slides most about `text`. -> [{ deck, page, text, ocr, score }], best first. */
export async function rank(text, { limit = 14, bid = D.currentBlockId() } = {}) {
  const { docs, df, avg } = await bm25(bid); const q = [...new Set(toks(text))]; if (!q.length) return [];
  const N = docs.length; const out = [];
  for (const d of docs) {
    let s = 0;
    for (const w of q) { const f = d.tf.get(w); if (!f) continue; const idf = Math.log(1 + (N - df.get(w) + 0.5) / (df.get(w) + 0.5)); s += idf * (f * 2.2) / (f + 1.2 * (0.25 + 0.75 * d.len / avg)); }
    // a lecture's own slides count a little more than practical-session slides that mention the same words
    if (s > 0) out.push({ deck: d.deck, page: d.page, text: d.deck.pages[d.page - 1], ocr: d.deck.ocr.has(d.page), score: s * (d.deck.lec ? 1.15 : 1) });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}
