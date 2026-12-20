// "Continue": where you left off with questions, the same on every page (and, with sync, on every device).
//   q - the last question set you were answering in tutor mode (question bank, AI practice, a lecture opened from the
//       study plan, mistakes, flagged …): the question ids in order, the one you were on, your answers in it
//   t - the last Teach me lecture you were in (Teach me keeps the step itself in teach:<bid>)
// Each is kept as JSON text, so sync treats it as one value: the newer one wins whole, never a mix of two devices.
// Whether a question is "done" is not kept here: that is store.qstat (q:<bid>), which every page reads, so a question
// answered in Teach me, the bank, AI practice or an exam counts as done everywhere.
import * as store from './store.js';

const K = (bid) => `cont:${bid}`;
const isObj = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const read = (bid) => { const c = store.get(K(bid), {}); return isObj(c) ? c : {}; };
const parse = (s) => { if (typeof s !== 'string' || !s) return null; try { const v = JSON.parse(s); return isObj(v) ? v : null; } catch { return null; } };
const put = (bid, patch) => store.update(K(bid), {}, (c) => ({ ...(isObj(c) ? c : {}), ...patch }));

/** A short fingerprint of a question list, in order: the same list resumes where it was left. */
export function sigOf(ids) { let h = 2166136261; const s = ids.join('|'); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return ids.length + '-' + (h >>> 0).toString(36); }

export const quiz = (bid) => { const s = parse(read(bid).q); return s && Array.isArray(s.ids) && s.ids.length ? s : null; };
export const teach = (bid) => { const s = parse(read(bid).t); return s && s.code ? s : null; };
export function saveQuiz(bid, s) { put(bid, { q: JSON.stringify({ ...s, at: Date.now() }), last: 'q' }); }
export function clearQuiz(bid, sig) { const s = quiz(bid); if (s && (!sig || s.sig === sig)) put(bid, { q: '', last: teach(bid) ? 't' : '' }); }
export function saveTeach(bid, s) { put(bid, { t: JSON.stringify({ ...s, at: Date.now() }), last: 't' }); }
export function clearTeach(bid, code) { const s = teach(bid); if (s && (!code || s.code === code)) put(bid, { t: '', last: quiz(bid) ? 'q' : '' }); }

/** What "Continue" opens now: the newer of the question set and the Teach me lecture. null when there is neither. */
export function current(bid) {
  const q = quiz(bid); const t = teach(bid);
  if (!q && !t) return null;
  const useQ = q && (!t || (q.at || 0) >= (t.at || 0));
  if (useQ) {
    const n = q.ids.length; const done = Object.keys(q.ans || {}).length; const i = Math.min(n, (q.i || 0) + 1);
    return { kind: 'q', href: '#/continue', head: `Question ${i} of ${n}`, title: q.title || 'Questions', sub: `${done} answered in this set${q.fromT ? ` · from ${q.fromT}` : ''}`, at: q.at, other: t ? { href: `#/teach/${encodeURIComponent(t.code)}`, t: `Teach me · ${t.code}` } : null };
  }
  return { kind: 't', href: `#/teach/${encodeURIComponent(t.code)}`, head: `Teach me · slide ${t.slide || 1}${t.n ? ` of ${t.n}` : ''}`, title: `${t.code} · ${t.title || ''}`, sub: 'Picks up at the step you left', at: t.at, other: q ? { href: '#/continue', t: `Question ${Math.min(q.ids.length, (q.i || 0) + 1)} of ${q.ids.length} · ${q.title || 'questions'}` } : null };
}

/**
 * A lecture's questions, put in the order that makes "carry on" work: the ones already answered (anywhere on the
 * site) first, then the ones not done yet, each group keeping the order it came in. `at` is the first one not done,
 * so opening a lecture from the bank, AI practice, Teach me or the study plan lands on the same next question.
 */
export function continueOrder(bid, list) {
  const st = store.qstat(bid); const done = list.filter((q) => st[q.id]?.a); const todo = list.filter((q) => !st[q.id]?.a);
  if (!done.length || !todo.length) return { qs: list, at: 0, done: done.length };
  return { qs: [...done, ...todo], at: done.length, done: done.length };
}
