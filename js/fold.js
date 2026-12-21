// Sections that fold (weeks, categories), so a long list opens at the part you need: this week is open, the rest
// is one tap away. Used by Lectures, Checklist, Teach me, Question bank, AI practice, High-yield, Files and others.
//   mark a section with data-fold="<id>"; its first child is the heading row (an h2/h3, or a row holding one)
//   foldSections(root, { key, open }) after each draw; what a student opens or closes is remembered per page
//   root.classList 'fold-all' (a search is on) and 'fold-lf' (a subject is picked, see lecfilter.js) open everything
import * as store from './store.js';
import { localISO } from './ui.js';

/** The teaching week we are in: the week of the latest lecture that has already happened. */
export function currentWeek(b) {
  const today = localISO();
  const l = (b?.lectures || []).filter((x) => x.date && x.date <= today).sort((x, y) => (x.date < y.date ? 1 : -1))[0];
  return l?.week ?? null;
}

const CHEV = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>';
const secs = (root) => [...root.querySelectorAll('[data-fold]')];

/** `open`: ids that start open (a value or a list). `bar`: show the "Open all" link above the first section. */
export function foldSections(root, { key, open = [], bar = true } = {}) {
  const list = secs(root); if (list.length < 2) return;
  const sk = 'ui:fold:' + key; const start = new Set([].concat(open).filter((x) => x != null).map(String));
  if (!list.some((s) => start.has(s.dataset.fold))) start.add(list[0].dataset.fold); // never a page with everything shut
  const saved = store.get(sk, {}) || {};
  const isOpen = (id) => (id in saved ? !!saved[id] : start.has(id));
  const set = (s, o) => { s.classList.toggle('folded', !o); s.querySelector('.foldh')?.setAttribute('aria-expanded', String(o)); };
  let link = null;
  const paint = () => { if (link) link.textContent = list.every((s) => !s.classList.contains('folded')) ? 'Close all' : 'Open all'; };
  for (const s of list) {
    const row = s.firstElementChild; const h = row && (/^H[2-4]$/.test(row.tagName) ? row : row.querySelector('h2,h3,h4')); if (!h) continue;
    row.classList.add('foldrow');
    const b = document.createElement('button'); b.type = 'button'; b.className = 'foldh'; b.innerHTML = CHEV;
    const t = document.createElement('span'); t.append(...h.childNodes); b.append(t);
    if (s.querySelector('[data-lf]')) { const n = document.createElement('small'); n.className = 'foldn'; n.textContent = s.querySelectorAll('[data-lf]').length; b.append(n); }
    h.append(b); set(s, isOpen(s.dataset.fold));
    b.addEventListener('click', () => { const o = s.classList.contains('folded'); set(s, o); const m = store.get(sk, {}) || {}; m[s.dataset.fold] = o; store.set(sk, m); paint(); });
  }
  if (!bar || list.length < 3) return;
  const p = document.createElement('p'); p.className = 'foldbar noprint'; link = document.createElement('button'); link.type = 'button'; link.className = 'linkbtn'; p.append(link); paint();
  link.addEventListener('click', () => { const o = link.textContent === 'Open all'; const m = {}; for (const s of list) { set(s, o); m[s.dataset.fold] = o; } store.set(sk, m); paint(); });
  list[0].before(p);
}
/** Open the section that holds `node` (for links that jump into a folded list). */
export function openFold(node) { const s = node?.closest('[data-fold]'); if (s) { s.classList.remove('folded'); s.querySelector('.foldh')?.setAttribute('aria-expanded', 'true'); } }
