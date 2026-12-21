// News: everything that changed for students, newest first. Nothing here is typed by hand except announcements:
// files come from the publish ledger (first published / content changed), question and notes changes from the log
// the build keeps (news.json), announcements from site.json.
import * as D from '../data.js';
import * as store from '../store.js';
import { html, rich, mount, icon, on, localISO, fmtDay } from '../ui.js';
import { foldSections } from '../fold.js';
import { block, questions, emptyState, qFoot, reportMistake } from './common.js';
import { preview } from './files.js';
import { runQuiz } from './quiz.js';

const fname = (f) => (f.note && (f.lec || /^(EBM|CDT|PPD)\b/.test(f.note)) ? f.note : f.name.replace(/\.[^.]+$/, '').replace(/_/g, ' '));
const dayOf = (at) => (/^\d{4}-\d\d-\d\d$/.test(at) ? at : localISO(new Date(at)));
const stamp = (at) => (/^\d{4}-\d\d-\d\d$/.test(at) ? `${at}T00:00:00.000Z` : at);
const Q_WHAT = { key: ['Answer changed', 'bad'], added: ['New question', 'ok'], edited: ['Question reworded', 'info'], why: ['Explanation updated', 'info'], removed: ['Question removed', ''] };

/** Every news entry of a block, newest first. Entries of the same day, kind and place are merged into one group. */
export async function collect(bid = D.currentBlockId()) {
  const [b, qs, log] = await Promise.all([block().catch(() => null), questions().catch(() => []), D.data('news', bid).catch(() => null)]);
  const qmap = new Map(qs.map((q) => [q.id, q])); const title = (code) => { const l = b?.lectures.find((x) => x.code === code); return l ? (/^\d/.test(code) ? `${code} ${l.title}` : l.title) : code; };
  const raw = [];
  for (const f of D.files(bid)) {
    if (f.added) raw.push({ at: f.added, type: 'file', what: 'new', key: `file:new:${f.order}`, f });
    if (f.updated && f.updated !== f.added) raw.push({ at: f.updated, type: 'file', what: 'updated', key: `file:updated:${f.order}`, f });
  }
  for (const it of log?.items || []) {
    if (it.kind === 'q') raw.push({ at: it.at, type: 'q', what: it.what, key: `q:${it.what}:${it.lec}`, it, q: qmap.get(it.qid) || null, lec: it.lec });
    else if (it.kind === 'notes') raw.push({ at: it.at, type: 'notes', what: 'added', key: `notes:${it.lec}`, lec: it.lec });
    else if (it.kind === 'note' && it.text) raw.push({ at: it.at, type: 'note', what: 'note', key: `note:${it.id || it.at}`, it });
  }
  const today = localISO();
  for (const a of D.site().announcements || []) if (a?.text && (!a.until || a.until >= today)) raw.push({ at: a.date, type: 'ann', what: 'ann', key: `ann:${a.id || a.text.slice(0, 30)}`, it: a });
  const groups = new Map();
  for (const r of raw) {
    const k = `${dayOf(r.at)}|${r.key}`; const g = groups.get(k) || { day: dayOf(r.at), at: stamp(r.at), type: r.type, what: r.what, lec: r.lec, rows: [] };
    if (stamp(r.at) > g.at) g.at = stamp(r.at); g.rows.push(r); groups.set(k, g);
  }
  const order = { ann: 0, note: 1, q: 2, notes: 3, file: 4 };
  const list = [...groups.values()].sort((x, y) => y.day.localeCompare(x.day) || order[x.type] - order[y.type] || y.at.localeCompare(x.at));
  for (const g of list) g.title = headline(g, title);
  return list;
}

function headline(g, title) {
  const n = g.rows.length; const s = n === 1 ? '' : 's';
  if (g.type === 'file') return g.what === 'new' ? (n === 1 ? `New file · ${fname(g.rows[0].f)}` : `${n} new files · ${g.rows[0].f.cat.replace(/_/g, ' ')}`) : (n === 1 ? `Updated file · ${fname(g.rows[0].f)}` : `${n} files updated · ${g.rows[0].f.cat.replace(/_/g, ' ')}`);
  if (g.type === 'q') return { key: `Answer changed in ${n} question${s}`, added: `${n} new question${s}`, edited: `${n} question${s} reworded`, why: `Explanation updated in ${n} question${s}`, removed: `${n} question${s} removed` }[g.what] + ` · ${title(g.lec)}`;
  if (g.type === 'notes') return `Study notes added · ${title(g.lec)}`;
  if (g.type === 'ann') { const t = String(g.rows[0].it.title || g.rows[0].it.text); return t.length > 90 ? `${t.slice(0, 88).trimEnd()}…` : t; }
  return g.rows[0].it.title || 'Update';
}

const lastSeen = (bid) => store.get(`news:last:${bid}`, '') || '';
/** How many news groups are newer than the student's last look at the News page. */
export async function unseen(bid = D.currentBlockId()) { const since = lastSeen(bid);
  // first time on this device: start counting from now, so the whole history is not shown as new
  if (!since) { store.set(`news:last:${bid}`, new Date().toISOString()); return 0; }
  return (await collect(bid)).filter((g) => g.at > since).length; }
export const iconOf = (g) => ({ file: 'folder', q: 'quiz', notes: 'book', ann: 'bell', note: 'info' }[g.type]);

export async function render(el) {
  const bid = D.currentBlockId(); const list = await collect(bid);
  const since = lastSeen(bid); let filter = 'all'; let stop = null;
  // Coming here counts as having seen it; the "New" marks stay for this visit.
  if (list.length) store.set(`news:last:${bid}`, list.reduce((m, g) => (g.at > m ? g.at : m), since));
  document.dispatchEvent(new CustomEvent('b15:news-seen'));
  const TABS = [['all', 'All'], ['q', 'Questions'], ['file', 'Files'], ['ann', 'Announcements']];
  const match = (g) => filter === 'all' || g.type === filter || (filter === 'q' && g.type === 'notes') || (filter === 'ann' && g.type === 'note');

  const rowHTML = (g) => {
    if (g.type === 'file') return html`<div class="stack" style="gap:8px">${g.rows.map((r) => html`<button class="row-btn" data-nf="${r.f.id}"><span class="sres-i">${icon('folder')}</span><span class="sres-t"><b>${fname(r.f)}</b><small class="muted">${r.f.cat.replace(/_/g, ' ')}</small></span></button>`)}</div>`;
    if (g.type === 'q') return html`<div class="stack" style="gap:10px">${g.rows.map((r) => { const q = r.q; const it = r.it;
      if (!q) return html`<div class="nq"><span>${it.stem || 'This question'}</span><small class="muted">No longer in the bank.</small></div>`;
      const ans = q.short ? q.key : `${q.key[0]}. ${(q.ch.find((c) => c[0] === q.key[0]) || [, ''])[1]}`;
      return html`<div class="nq"><span>${q.stem}</span>${g.what === 'key' ? html`<p class="nq-a"><b>The answer is now ${ans}</b> <span class="muted small">(it was ${it.from})</span></p>${q.why ? html`<p class="small muted" style="margin:4px 0 0">${rich(q.why)}</p>` : ''}` : g.what === 'why' ? html`<p class="nq-a"><b>${ans}</b></p>${q.why ? html`<p class="small muted" style="margin:4px 0 0">${rich(q.why)}</p>` : ''}` : ''}${g.what === 'key' || g.what === 'why' ? qFoot(q) : ''}</div>`; })}
      ${g.rows.some((r) => r.q) ? html`<div><button class="btn sm primary" data-try="${g.day}|${g.what}|${g.lec}">${icon('quiz')} ${g.what === 'added' ? 'Answer them now' : 'Try them again'}</button></div>` : ''}</div>`;
    if (g.type === 'notes') return html`<a class="btn sm" href="#/lecture/${encodeURIComponent(String(g.lec).split(' + ')[0])}">${icon('book')} Open the lecture page</a>`;
    const it = g.rows[0].it; return html`<p style="margin:0">${it.text}</p>${it.link ? html`<p style="margin:8px 0 0"><a class="btn sm" href="${it.link}">Open</a></p>` : ''}`;
  };
  const itemHTML = (g) => { const isNew = since && g.at > since; const many = (g.type === 'file' && g.rows.length > 3) || (g.type === 'q' && g.rows.length > 2 && g.what !== 'key');
    const pill = g.type === 'q' ? Q_WHAT[g.what] : g.type === 'file' ? [g.what === 'new' ? 'File' : 'File updated', ''] : g.type === 'notes' ? ['Notes', 'info'] : ['Announcement', 'block'];
    return html`<article class="nitem ${g.type} ${g.what}"><span class="sres-i">${icon(iconOf(g))}</span><div class="nbody"><div class="nhead"><b>${g.title}</b><span class="pill ${pill[1]}">${pill[0]}</span>${isNew ? html`<span class="pill block">New</span>` : ''}</div>
      ${many ? html`<details><summary class="small">Show ${g.type === 'file' ? `the ${g.rows.length} files` : `the ${g.rows.length} questions`}</summary><div style="margin-top:10px">${rowHTML(g)}</div></details>` : html`<div style="margin-top:8px">${rowHTML(g)}</div>`}</div></article>`; };

  function draw() {
    stop?.(); stop = null;
    const shown = list.filter(match); const days = [...new Set(shown.map((g) => g.day))];
    const fresh = since ? list.filter((g) => g.at > since).length : 0;
    mount(el, html`<header class="phead"><h1>News</h1><p class="muted" style="max-width:68ch">Every new file and every change to a question shows up here by itself, newest first: a new question, a reworded one, a corrected answer.${fresh ? html` <b>${fresh} new since your last look.</b>` : ''}</p></header>
      <div class="chips" role="group" aria-label="Show">${TABS.map(([k, t]) => html`<button class="chip" data-nt="${k}" aria-pressed="${filter === k}">${t} <span class="muted small">${k === 'all' ? list.length : list.filter((g) => g.type === k || (k === 'q' && g.type === 'notes') || (k === 'ann' && g.type === 'note')).length}</span></button>`)}</div>
      ${shown.length ? days.map((d) => html`<section class="section nday" data-fold="${d}"><h2>${d === localISO() ? 'Today' : fmtDay(d, { weekday: 'long', day: 'numeric', month: 'long' })}</h2><div class="stack" style="gap:12px">${shown.filter((g) => g.day === d).map(itemHTML)}</div></section>`) : emptyState('Nothing here yet', filter === 'q' ? 'When a question is added, reworded or its answer is corrected, it will be listed here.' : 'Nothing of this kind has been published yet.')}`);
    foldSections(el, { key: 'news', open: days.slice(0, 2), bar: days.length > 2 });
  }
  draw();
  on(el, 'click', '[data-nt]', (e, t) => { filter = t.dataset.nt; draw(); });
  on(el, 'click', '[data-nf]', (e, t) => { const f = D.files(bid).find((x) => x.id === t.dataset.nf); if (f) preview(f); });
  on(el, 'click', '[data-try]', (e, t) => { const [day, what, lec] = t.dataset.try.split('|'); const g = list.find((x) => x.type === 'q' && x.day === day && x.what === what && String(x.lec) === lec); const qs = (g?.rows || []).map((r) => r.q).filter(Boolean); if (!qs.length) return;
    const box = document.createElement('div'); el.replaceChildren(box); window.scrollTo({ top: 0 });
    stop = runQuiz(box, { bid, qs, mode: 'tutor', title: g.title, onExit: () => draw(), onRetry: () => draw() }); });
  on(el, 'click', '[data-report]', (e, t) => { if (stop) return; const q = list.flatMap((g) => g.rows).map((r) => r.q).find((x) => x && x.id === t.dataset.report); if (q) reportMistake(q); });
  return () => stop?.();
}
