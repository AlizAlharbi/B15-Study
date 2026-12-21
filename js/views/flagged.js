// Flagged questions: only the questions the student flagged (the Flag button or the F key in the question bank,
// the exams and the re-tests). They stay until the flag is taken off, here or in a quiz. Saved in store.js (flagged).
import * as store from '../store.js';
import { html, rich, mount, icon, on, fmtDay, confirmBox, toast } from '../ui.js';
import { foldSections } from '../fold.js';
import { block, allQuestions as questions, qFoot, reportMistake, emptyState, tierOf } from './common.js';
import { runQuiz } from './quiz.js';

export async function render(el) {
  const [b, qs] = await Promise.all([block(), questions()]);
  const bid = b.block.id; const byId = new Map(qs.map((q) => [q.id, q]));
  let stop = null;
  const entries = () => Object.entries(store.flagged(bid)).filter(([id]) => byId.has(id)).map(([id, x]) => ({ q: byId.get(id), at: typeof x?.at === 'string' ? x.at : '' }));

  function review(list, title) {
    if (!list.length) return;
    const box = document.createElement('div'); el.replaceChildren(box);
    const back = () => { stop?.(); stop = null; draw(); window.scrollTo({ top: 0 }); };
    stop = runQuiz(box, { bid, qs: list.map((x) => x.q), mode: 'tutor', title, onExit: back, onRetry: back });
  }

  function draw() {
    const all = entries().sort((x, y) => y.at.localeCompare(x.at) || y.q.n - x.q.n);
    const groups = new Map(); for (const x of all) { const k = x.q.lec; if (!groups.has(k)) groups.set(k, { lec: k, title: x.q.lecture, items: [] }); groups.get(k).items.push(x); }
    const mis = Object.keys(store.mistakes(bid)).filter((id) => id !== '_done' && byId.has(id)).length;
    mount(el, html`<header class="phead"><h1>Flagged questions</h1><p class="muted" style="max-width:72ch">Only the questions you flagged. Press <b>Flag</b> (or the F key) on any question in the question bank, an exam or a re-test, and it is kept here until you take the flag off.</p></header>
      <div class="row" role="group" aria-label="My mistakes pages"><a class="btn sm" href="#/mistakes">${icon('redo')} My mistakes${mis ? ` (${mis})` : ''}</a><span class="btn sm primary" aria-current="page">${icon('flag')} Flagged (${all.length})</span></div>
      ${all.length ? html`<div class="row section">
          <button class="btn primary" data-go="all">${icon('quiz')} Practise all ${all.length} flagged</button>
          <button class="btn ghost" data-clear>${icon('x')} Take every flag off</button></div>
        ${[...groups.values()].sort((x, y) => y.items.length - x.items.length).map((g) => html`<section class="section" data-fold="${g.lec}"><div class="spread"><h2 style="font-size:1.15rem;margin:0">${g.lec.startsWith('Case') || g.lec === 'APP' ? '' : g.lec + ' '}${g.title} <span class="count-pill">${g.items.length}</span></h2>${g.items.length > 1 ? html`<button class="btn sm" data-lec="${g.lec}">${icon('quiz')} Practise these ${g.items.length}</button>` : ''}</div>
          <div class="stack" style="gap:10px;margin-top:10px">${g.items.map((x) => { const q = x.q;
            return html`<details class="card mis"><summary><span class="mis-s">${q.stem}</span><span class="row small" style="margin-top:8px"><span class="pill warn">${icon('flag')} flagged${x.at ? ` ${fmtDay(x.at, { day: 'numeric', month: 'short' })}` : ''}</span>${q.ai ? html`<span class="pill aiq">✦ AI practice</span>` : html`<span class="pill ${tierOf(q.n)[1]}">asked ${q.n}× in exams</span>`}</span></summary>
              <div style="margin-top:12px">${q.ch.map((c) => html`<div class="${c[0] === q.key[0] && !q.short ? 'pill ok' : ''}" style="margin:4px 0;${c[0] === q.key[0] && !q.short ? 'display:block;border-radius:10px;padding:8px 10px' : 'padding:2px 10px'}"><b>${c[0]}.</b> ${c[1]}</div>`)}${q.short ? html`<p><b>Answer:</b> ${q.key}</p>` : ''}
                <p class="small"><b>Why:</b> ${rich(q.why || '—')}</p><p class="muted small">${q.papers.join(' · ')}</p>
                ${qFoot(q)}<p style="margin:10px 0 0"><button class="btn ghost sm" data-unflag="${q.id}">${icon('x')} Take the flag off</button></p></div></details>`; })}</div></section>`)}`
      : html`<div class="section">${emptyState('No flagged questions', 'Press Flag on a question in the question bank or an exam, and it shows up here.')}<p style="text-align:center"><a class="btn primary" href="#/practice">${icon('quiz')} Open the question bank</a></p></div>`}`);
    foldSections(el, { key: 'flagged' });
  }
  on(el, 'click', '[data-go]', () => review(entries().sort((x, y) => y.q.n - x.q.n), 'Flagged questions'));
  on(el, 'click', '[data-lec]', (e, t) => review(entries().filter((x) => x.q.lec === t.dataset.lec), `Flagged · ${t.dataset.lec}`));
  on(el, 'click', '[data-unflag]', (e, t) => { store.setFlag(bid, t.dataset.unflag, false); toast('Flag taken off'); draw(); });
  on(el, 'click', '[data-clear]', async () => { const n = entries().length; if (await confirmBox('Take every flag off?', `${n} ${n === 1 ? 'question leaves' : 'questions leave'} this list. The questions stay in the question bank.`, { ok: 'Take them off' })) { for (const x of entries()) store.setFlag(bid, x.q.id, false); toast('Flags taken off'); draw(); } });
  on(el, 'click', '[data-report]', (e, t) => { if (stop) return; const q = byId.get(t.dataset.report); if (q) reportMistake(q); });
  draw();
  return () => stop?.();
}
