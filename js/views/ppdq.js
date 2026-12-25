// Student PPD & CDT questions (#/ppdq, #/ppdq/<deck id>|all|missed): the MCQs the presenting students put at the end of
// their PPD / CDT (and EBM) slides, with the answer they gave. Kept apart from the bank (ppdq.json, ids "pq-…") so the
// bank's counts, ranks and readiness stay past-paper only. A deck may instead (or also) carry "open" discussion questions:
// no choices, the presenters' answer opens on a tap, and they are not scored. Built by build/build_ppdq.py from build/ppdq/questions.json.
import * as store from '../store.js';
import * as D from '../data.js';
import { html, mount, icon, on, pct, rich, shuffle, toast } from '../ui.js';
import { block, themeQuestions, emptyState, TYPE_COLOR } from './common.js';
import { runQuiz } from './quiz.js';

export async function render(el, params = []) {
  const [b, d] = await Promise.all([block(), themeQuestions()]); const bid = b.block.id;
  if (!d.qs.length) return mount(el, html`<h1>Student PPD & CDT questions</h1>${emptyState('Not here yet', 'No PPD or CDT questions have been added yet.')}`);
  const qst = store.qstat(bid); let stop = null;
  const start = (qs, title) => {
    if (!qs.length) return;
    const box = document.createElement('div'); el.replaceChildren(box);
    stop = runQuiz(box, { bid, qs, mode: 'tutor', title, onExit: () => { stop?.(); stop = null; location.hash = '#/ppdq'; }, onRetry: (w) => start(w, 'Retry missed questions') });
  };
  const of = (id) => d.qs.filter((q) => q.deck === id);
  const p = params[0];
  if (p === 'all') { start(shuffle(d.qs.slice()), 'Student PPD & CDT questions · all'); return () => stop?.(); }
  if (p === 'missed') { start(d.qs.filter((q) => qst[q.id]?.wrongLast), 'Student PPD & CDT questions · missed last time'); return () => stop?.(); }
  const dk = d.decks.find((x) => x.id === p);
  if (dk) { start(of(dk.id), `${dk.kind} · ${dk.title}`); return () => stop?.(); }
  const done = d.qs.filter((q) => qst[q.id]?.a); const right = done.filter((q) => !qst[q.id].wrongLast).length; const missed = d.qs.filter((q) => qst[q.id]?.wrongLast);
  const sorted = d.decks.slice().sort((x, y) => x.week - y.week || x.title.localeCompare(y.title));
  const decks = sorted.filter((x) => of(x.id).length); const talks = sorted.filter((x) => x.open?.length); const nOpen = talks.reduce((a, x) => a + x.open.length, 0);
  const tag = (x) => html`<span class="row" style="gap:6px"><span class="ftag" style="--c:${TYPE_COLOR[x.kind] || '#64748B'}">${x.kind}</span><span class="muted small">Week ${x.week}${x.side ? ` · ${x.side}` : ''}</span></span>`;
  mount(el, html`<header class="phead"><h1>Student PPD & CDT questions</h1>
      <p class="muted" style="max-width:72ch">The questions the students who presented each PPD and CDT session put at the end of their slides, ${d.qs.length} from ${decks.length} sessions. After each one you see the answer the presenters gave, why, and the slide it comes from.${nOpen ? ` Below them are ${nOpen} discussion questions from the female side slides.` : ''}</p></header>
    <div class="note" role="note" style="margin-bottom:16px">These were written by the presenting students, not by the doctors, and they are not past exam questions. The final has 6 theme MCQs (CDT, PPD &amp; EBM), so they are a good warm-up for that part.</div>
    <div class="pqstats"><div><b>${done.length}</b><span>of ${d.qs.length} done</span></div><div><b>${done.length ? pct(right, done.length) + '%' : '–'}</b><span>right</span></div><div><b>${missed.length}</b><span>missed last time</span></div><div><b>${decks.length}</b><span>sessions</span></div></div>
    <section class="section"><h2>Start</h2><div class="fcquick">
      <a class="fcq" href="#/ppdq/all" style="--k:#BE185D">${icon('shuffle')}<b>All questions</b><span>${d.qs.length}, shuffled</span></a>
      ${missed.length ? html`<a class="fcq" href="#/ppdq/missed" style="--k:#B45309">${icon('redo')}<b>Missed last time</b><span>${missed.length} to put right</span></a>` : ''}
    </div></section>
    <section class="section"><h2>By session</h2><div class="grid wide">${decks.map((x) => { const qs = of(x.id); const dn = qs.filter((q) => qst[q.id]?.a).length;
      return html`<a class="card link" href="#/ppdq/${x.id}">${tag(x)}
        <h3 style="margin:6px 0 4px">${x.title}</h3><p class="muted small" style="margin:0">${qs.length} question${qs.length === 1 ? '' : 's'} · ${dn}/${qs.length} done</p></a>`; })}</div></section>
    ${talks.length ? html`<section class="section" id="pqopen"><h2>Discussion questions</h2><p class="muted" style="max-width:72ch;margin:0 0 12px">Cases the presenters asked the class, with no choices. Answer in your head first, then open the answer they gave. These are not scored.</p>
      <div class="stack" style="gap:14px">${talks.map((x) => html`<div class="card">${tag(x)}<h3 style="margin:6px 0 12px">${x.title}</h3><div class="stack" style="gap:16px">${x.open.map((o, i) => html`<div>
        <p class="muted" style="margin:0 0 6px;max-width:72ch">${rich(o.case)}</p><p style="margin:0 0 8px;max-width:72ch"><b>${o.ask}</b></p>
        <details class="hacks"><summary>${icon('eye')} Show the answer</summary><ul>${o.ans.map((a) => html`<li>${rich(a)}</li>`)}</ul>
          <button class="slidepic" style="margin:12px 0 10px" data-opic="${x.id}:${i}" aria-label="Open slide ${o.s} full screen"><img data-img="${o.img}" alt="Slide ${o.s} of ${x.title}"><span>${icon('zoom')} Slide ${o.s}</span></button>
          <button class="btn sm" data-oslides="${x.id}:${i}">${icon('eye')} Open the slides at slide ${o.s}</button></details></div>`)}</div></div>`)}</div></section>` : ''}`);
  D.hydrate(el);
  const pick = (v) => { const [id, i] = v.split(':'); const x = d.decks.find((k) => k.id === id); return [x, x.open[+i]]; };
  on(el, 'click', '[data-opic]', async (e, t) => {
    const [x, o] = pick(t.dataset.opic); const { openViewer } = await import('./viewer.js');
    openViewer([{ src: () => D.imgURL(o.img), cap: `${x.kind} ${x.title} · slide ${o.s}`, alt: `Slide ${o.s} of ${x.title}` }], { title: `Slide ${o.s}` });
  });
  on(el, 'click', '[data-oslides]', async (e, t) => {
    const [x, o] = pick(t.dataset.oslides); const f = D.files().find((k) => k.name === x.file); if (!f) return toast('That file is not on the site.');
    const { preview } = await import('./files.js'); preview(f, null, { page: o.s });
  });
  return () => stop?.();
}
