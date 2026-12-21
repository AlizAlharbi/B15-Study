// Subject and exam filters for every page that lists lectures (Lectures & notes, Question bank, AI practice,
// Teach me, Flashcards, High-yield, Lecture checklist, Files, Exam simulator).
//   Subject = the discipline that teaches the lecture (anatomy, physiology, embryology…). The block book names the
//   disciplines (its reference list: gross anatomy, embryology, histology, physiology, pharmacology, immunology,
//   biochemistry, pathology, orthopaedics) but does not tag each lecture, so the tags below are the site's own,
//   read from each lecture's title, lecturer and slides. A lecture can have two subjects.
//   Exam = which written exam a lecture is in: the midterm covered weeks 1–3 (and PBL cases 1–3); the final covers
//   every session of the block (block book §3.1); "new since the midterm" = what the midterm did not cover.
// One choice for the whole site (ui:lf), so a student who picks "Anatomy · Midterm" sees it on every page.
import * as store from './store.js';
import { html, mount } from './ui.js';

export const SUBJECTS = [
  { id: 'anat', t: 'Anatomy', c: '#4A6650' },
  { id: 'embryo', t: 'Embryology', c: '#8B6BB8' },
  { id: 'histo', t: 'Histology', c: '#C0587E' },
  { id: 'physio', t: 'Physiology', c: '#2563EB' },
  { id: 'biochem', t: 'Biochemistry', c: '#0F8B8D' },
  { id: 'pharm', t: 'Pharmacology', c: '#B7791F' },
  { id: 'path', t: 'Pathology', c: '#B3423A' },
  { id: 'immuno', t: 'Immunology', c: '#7E57C2' },
  { id: 'micro', t: 'Microbiology', c: '#4D7C0F' },
  { id: 'radio', t: 'Radiology', c: '#3D5A80' },
  { id: 'ortho', t: 'Orthopaedics', c: '#C2502E' },
  { id: 'rheum', t: 'Rheumatology', c: '#A1456F' },
  { id: 'endo', t: 'Endocrinology', c: '#0369A1' },
  { id: 'derm', t: 'Dermatology', c: '#B45309' },
  { id: 'rehab', t: 'Rehab, elderly & ethics', c: '#64748B' },
  { id: 'pbl', t: 'PBL cases', c: '#5B21B6' },
  { id: 'theme', t: 'EBM, PPD & CDT', c: '#BE185D' },
];
const SUBJ = new Map(SUBJECTS.map((s) => [s.id, s]));

// Per block: lecture codes of each subject, and what the midterm covered.
const BLOCKS = {
  msk: {
    midWeek: 3, midCase: 3,
    subj: {
      anat: '1.01 1.03 1.04 1.05 2.02 2.04 2.06 2.07 3.01 3.05 4.01 4.02 5.01 5.02 5.04 6.01 6.03 6.04',
      embryo: '2.01',
      histo: '1.02 8.01',
      physio: '2.03 2.05 3.02 3.03 3.04 3.06 3.07 3.08 3.09',
      biochem: '5.03',
      pharm: '5.03 7.03 7.04',
      path: '7.02',
      immuno: '7.01 8.02',
      micro: '5.06',
      radio: '1.07 1.08 4.05 4.06 6.02 7.06',
      ortho: '1.06 1.10 3.10 4.03 4.04 5.07 7.07',
      rheum: '1.09 5.05 7.01',
      endo: '2.08 2.09',
      derm: '8.03 8.04 8.05',
      rehab: '2.10 2.11 2.12 7.05',
    },
  },
};
const cache = new Map();
function cfgOf(b) {
  const bid = b?.block?.id; if (cache.has(bid)) return cache.get(bid);
  const c = BLOCKS[bid] || {}; const byCode = new Map();
  for (const [s, cs] of Object.entries(c.subj || {})) for (const code of cs.split(/\s+/)) (byCode.get(code) || byCode.set(code, []).get(code)).push(s);
  // a lecture can also carry its own subjects in the block data (l.disc = ['anat', …])
  for (const l of b?.lectures || []) if (Array.isArray(l.disc)) byCode.set(l.code, l.disc.filter((s) => SUBJ.has(s)));
  const week = new Map((b?.lectures || []).map((l) => [l.code, l.week]));
  const out = { byCode, week, midWeek: c.midWeek ?? null, midCase: c.midCase ?? null };
  cache.set(bid, out); return out;
}
const THEME = /^(EBM|CDT|PPD)/i;
const parts = (code) => String(code || '').split(/\s*[+,]\s*/).filter(Boolean);

/** Subject ids of a lecture code (a combined code like "1.07 + 1.08" gets the subjects of each part). */
export function subjectsOf(b, code) {
  code = String(code || ''); if (/^Case\s*\d/i.test(code)) return ['pbl']; if (THEME.test(code)) return ['theme'];
  const C = cfgOf(b); return [...new Set(parts(code).flatMap((p) => C.byCode.get(p) || []))];
}
/** Which written exams a lecture code is in: 'mid', 'final', 'new' (= final, not covered by the midterm). */
export function examsOf(b, code) {
  code = String(code || ''); const C = cfgOf(b); const out = new Set();
  if (code === 'APP') return out; // older papers outside this year's schedule
  if (THEME.test(code)) return new Set(['final', 'new']); // theme MCQs are sat with the final written
  const cs = /^Case\s*(\d+)/i.exec(code);
  if (cs) { out.add('final'); if (C.midCase != null && +cs[1] <= C.midCase) out.add('mid'); else out.add('new'); return out; }
  const ws = parts(code).map((p) => C.week.get(p)).filter(Boolean); if (!ws.length) return out;
  out.add('final');
  if (C.midWeek != null) { if (ws.some((w) => w <= C.midWeek)) out.add('mid'); if (ws.some((w) => w > C.midWeek)) out.add('new'); }
  return out;
}
export const EXAMS = (b) => { const C = cfgOf(b); return [
  ...(C.midWeek != null ? [{ id: 'mid', t: 'Midterm', d: `weeks 1–${C.midWeek}` }] : []),
  { id: 'final', t: 'Final', d: 'whole block' },
  ...(C.midWeek != null ? [{ id: 'new', t: 'New since the midterm', d: `weeks ${C.midWeek + 1} on` }] : []),
]; };

export const lfGet = () => { const s = store.get('ui:lf', null); return { d: Array.isArray(s?.d) ? s.d : [], x: typeof s?.x === 'string' ? s.x : '' }; };
export const lfSet = (s) => store.set('ui:lf', { d: s.d, x: s.x });
export const lfOn = (s = lfGet()) => !!(s.d.length || s.x);
/** Does a lecture code pass the current filter? */
export function lfMatch(b, code, s = lfGet()) {
  if (s.d.length) { const my = subjectsOf(b, code); if (!s.d.some((d) => my.includes(d))) return false; }
  if (s.x && !examsOf(b, code).has(s.x)) return false;
  return true;
}
/** Short words for the current filter, e.g. "Anatomy · Midterm". */
export function lfText(b, s = lfGet()) {
  return [s.d.map((d) => SUBJ.get(d)?.t).filter(Boolean).join(' + '), EXAMS(b).find((e) => e.id === s.x)?.t].filter(Boolean).join(' · ');
}
export const subjectPills = (b, code) => html`${subjectsOf(b, code).filter((d) => d !== 'pbl' && d !== 'theme').map((d) => html`<span class="subjpill" style="--sc:${SUBJ.get(d).c}">${SUBJ.get(d).t}</span>`)}`;

/**
 * Draw the two chip rows into `box` for the lecture codes listed on the page (counts are of these codes), and
 * call onChange(state) after each tap. Items on the page can carry data-lf="<code>" and their sections data-lfsec:
 * lfApply hides what does not match.
 */
export function lfMount(box, b, codes, onChange, { noun = 'lecture', each = false } = {}) {
  if (!box) return;
  codes = each ? codes.map(String) : [...new Set(codes.map(String))]; // each: one entry per item (a file), not per lecture
  const draw = () => {
    const s = lfGet();
    const subjN = new Map(); for (const c of codes) for (const d of subjectsOf(b, c)) subjN.set(d, (subjN.get(d) || 0) + 1);
    const subs = SUBJECTS.filter((x) => subjN.get(x.id));
    // the exam counts follow the chosen subjects, so the numbers always match what will be shown
    const pass = codes.filter((c) => !s.d.length || s.d.some((d) => subjectsOf(b, c).includes(d)));
    const ex = EXAMS(b).map((e) => ({ ...e, n: pass.filter((c) => examsOf(b, c).has(e.id)).length })).filter((e) => e.n || s.x === e.id);
    if (!subs.length && !ex.length) return mount(box, '');
    const shown = codes.filter((c) => lfMatch(b, c, s)).length;
    mount(box, html`<div class="lfbar" role="group" aria-label="Filter ${noun}s">
      ${subs.length ? html`<div class="lfrow"><span class="lflab">Subject</span><div class="chips wrap"><button class="chip" data-lfd="" aria-pressed="${!s.d.length}">All subjects</button>${subs.map((x) => html`<button class="chip lfchip" data-lfd="${x.id}" aria-pressed="${s.d.includes(x.id)}" style="--cat:${x.c}"><span class="dot" style="background:${x.c}"></span>${x.t} <span class="muted small">${subjN.get(x.id)}</span></button>`)}</div></div>` : ''}
      ${ex.length ? html`<div class="lfrow"><span class="lflab">Exam</span><div class="chips wrap"><button class="chip" data-lfx="" aria-pressed="${!s.x}">Any exam</button>${ex.map((e) => html`<button class="chip" data-lfx="${e.id}" aria-pressed="${s.x === e.id}" title="${e.d}">${e.t}<span class="muted small"> (${e.d}) · ${e.n}</span></button>`)}</div></div>` : ''}
      ${lfOn(s) ? html`<p class="small muted lfnow">Showing <b>${shown}</b> of ${codes.length} ${noun}${codes.length === 1 ? '' : 's'}: ${lfText(b, s)}. <button class="linkbtn" data-lfclear>Show all</button></p>` : ''}
    </div>`);
  };
  draw();
  if (box.dataset.lfBound) { box._lfDraw = draw; box._lfChange = onChange; return; }
  box.dataset.lfBound = '1'; box._lfDraw = draw; box._lfChange = onChange;
  box.addEventListener('click', (e) => {
    const t = e.target.closest('[data-lfd],[data-lfx],[data-lfclear]'); if (!t || !box.contains(t)) return;
    e.preventDefault(); e.stopPropagation();
    const s = lfGet();
    if (t.hasAttribute('data-lfclear')) { s.d = []; s.x = ''; }
    else if (t.hasAttribute('data-lfd')) { const d = t.dataset.lfd; s.d = !d ? [] : s.d.includes(d) ? s.d.filter((x) => x !== d) : [...s.d, d]; }
    else s.x = t.dataset.lfx === s.x ? '' : t.dataset.lfx;
    lfSet(s); box._lfDraw(); box._lfChange?.(s);
  });
}

/** Hide the [data-lf] items of `root` that do not match, then any [data-lfsec] left empty. Returns the number shown. */
export function lfApply(root, b, s = lfGet()) {
  let n = 0;
  for (const x of root.querySelectorAll('[data-lf]')) { const ok = lfMatch(b, x.dataset.lf, s); x.classList.toggle('lf-off', !ok); if (ok) n++; }
  for (const sec of root.querySelectorAll('[data-lfsec]')) sec.classList.toggle('lf-off', ![...sec.querySelectorAll('[data-lf]')].some((x) => !x.classList.contains('lf-off')));
  root.classList.toggle('fold-lf', s.d.length > 0); // a subject is picked: open every folded week (fold.js)
  for (const c of root.querySelectorAll('[data-lfsec] .foldn')) c.textContent = c.closest('[data-lfsec]').querySelectorAll('[data-lf]:not(.lf-off)').length;
  for (const e of root.querySelectorAll('[data-lfempty]')) e.hidden = n > 0 || !lfOn(s);
  return n;
}
