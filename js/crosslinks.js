// Lecture-to-lecture links: two lectures are related when their study notes share key terms (the words printed in
// bold in the notes, e.g. "median nerve", "carpal tunnel"). The shared terms are shown, so the link explains itself.
import * as D from './data.js';
const STOP = new Set(['diagram', 'slide', 'objectives', 'section title', 'medial', 'lateral', 'anterior', 'posterior', 'superior', 'inferior', 'action', 'origin', 'insertion', 'nerve', 'motor', 'sensory', 'causes', 'effects', 'treatment', 'management', 'definition', 'signs', 'symptoms', 'note', 'deep', 'superficial', 'proximal', 'distal', 'mild', 'moderate', 'severe', 'acute', 'chronic']);
let memo = null;
async function index() {
  if (memo) return memo;
  const notes = (await D.data('notes')) || {}; const terms = {};
  for (const [code, n] of Object.entries(notes)) {
    const set = new Map();
    for (const s of n.slides || []) for (const t of [...(s.b || []), s.one || '', s.hack || '', s.clin || '']) for (const m of String(t).matchAll(/\*\*(.+?)\*\*/g)) {
      const w = m[1].toLowerCase().replace(/[^a-z0-9α-ω ’'-]/g, ' ').replace(/\s+/g, ' ').trim();
      if (w.length < 5 || w.length > 40 || STOP.has(w) || /^\d/.test(w) || w.split(' ').length > 4) continue;
      if (!set.has(w)) set.set(w, s.s);
    }
    terms[code] = set;
  }
  memo = terms; return terms;
}
/** -> [{ code, shared: [{ t, here, there }] }] best first */
export async function related(code, max = 6) {
  const T = await index(); const mine = T[code]; if (!mine) return [];
  const out = [];
  for (const [c, set] of Object.entries(T)) {
    if (c === code) continue;
    const shared = [...mine.keys()].filter((w) => set.has(w)).map((w) => ({ t: w, here: mine.get(w), there: set.get(w) }));
    if (shared.length >= 2) out.push({ code: c, shared });
  }
  return out.sort((a, b) => b.shared.length - a.shared.length).slice(0, max);
}
