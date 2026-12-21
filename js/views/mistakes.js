// My mistakes: every question answered wrong goes into this notebook and comes back for a re-test:
// the next day, then 3 days later (and once more after 7 days if it was missed three times or more).
// It leaves the notebook when it is answered right at those checks. The rules live in store.js (noteMistake).
import * as store from '../store.js';
import { html, rich, mount, icon, on, fmtDay, localISO, confirmBox, toast } from '../ui.js';
import { foldSections } from '../fold.js';
import { block, allQuestions as questions, qFoot, reportMistake, emptyState, tierOf } from './common.js';
import { runQuiz } from './quiz.js';

export async function render(el, params) {
  const [b, qs] = await Promise.all([block(), questions()]);
  const bid = b.block.id; const byId = new Map(qs.map((q) => [q.id, q]));
  let stop = null;
  const entries = () => { const m = store.mistakes(bid); return Object.entries(m).filter(([id, x]) => id !== '_done' && byId.has(id) && x && typeof x === 'object').map(([id, x]) => ({ q: byId.get(id), ...x })); };

  function review(list, title) {
    if (!list.length) return;
    const box = document.createElement('div'); el.replaceChildren(box);
    stop = runQuiz(box, { bid, qs: list.map((x) => x.q), mode: 'tutor', title, onExit: () => { stop?.(); stop = null; draw(); window.scrollTo({ top: 0 }); }, onRetry: () => { stop?.(); stop = null; draw(); } });
  }

  function draw() {
    const today = localISO(); const all = entries().sort((x, y) => x.due.localeCompare(y.due) || y.n - x.n || y.q.n - x.q.n);
    const due = all.filter((x) => x.due <= today); const done = Number(store.mistakes(bid)._done) || 0;
    const groups = new Map(); for (const x of all) { const k = x.q.lec; if (!groups.has(k)) groups.set(k, { lec: k, title: x.q.lecture, items: [] }); groups.get(k).items.push(x); }
    const when = (x) => (x.due <= today ? html`<span class="pill bad">Due now</span>` : html`<span class="pill">Back ${fmtDay(x.due, { weekday: 'short', day: 'numeric', month: 'short' })}</span>`);
    mount(el, html`<header class="phead"><h1>My mistakes</h1><p class="muted" style="max-width:72ch">Every question you get wrong is kept here and comes back for a re-test: the next day, then 3 days later. Get it right at both and it leaves the notebook. A question missed three times or more gets one more check after 7 days.</p></header>
      <div class="row" role="group" aria-label="My mistakes pages"><span class="btn sm primary" aria-current="page">${icon('redo')} My mistakes (${all.length})</span><a class="btn sm" href="#/flagged">${icon('flag')} Flagged (${Object.keys(store.flagged(bid)).filter((id) => byId.has(id)).length})</a></div>
      <div class="grid stats">
        <div class="card stat"><b>${due.length}</b><span>due for re-test now</span></div>
        <div class="card stat"><b>${all.length}</b><span>in the notebook</span></div>
        <div class="card stat"><b>${done}</b><span>cleared so far</span></div>
      </div>
      ${all.length ? html`<div class="row section">
          ${due.length ? html`<button class="btn primary" data-go="due">${icon('redo')} Re-test the ${due.length} due now</button>` : html`<span class="note ok" style="margin:0">Nothing is due today. ${all.length === 1 ? 'The question below comes back on its day.' : `The ${all.length} questions below come back on their days.`}</span>`}
          <button class="btn" data-go="all">${icon('quiz')} Practise all ${all.length}</button></div><p class="small muted" style="margin:8px 0 0">Practising early does not count as a re-test.</p>
        ${[...groups.values()].sort((x, y) => y.items.length - x.items.length).map((g) => html`<section class="section" data-fold="${g.lec}"><h2 style="font-size:1.15rem">${g.lec.startsWith('Case') || g.lec === 'APP' ? '' : g.lec + ' '}${g.title} <span class="count-pill">${g.items.length}</span></h2>
          <div class="stack" style="gap:10px">${g.items.map((x) => { const q = x.q; const need = x.n >= 3 ? 3 : 2;
            return html`<details class="card mis"><summary><span class="mis-s">${q.stem}</span><span class="row small" style="margin-top:8px">${when(x)}<span class="pill ${x.n >= 3 ? 'bad' : x.n === 2 ? 'warn' : ''}">missed ${x.n}×</span><span class="pill">${x.step || 0} of ${need} re-tests right</span>${q.ai ? html`<span class="pill aiq">✦ AI practice</span>` : html`<span class="pill ${tierOf(q.n)[1]}">asked ${q.n}× in exams</span>`}</span></summary>
              <div style="margin-top:12px">${q.ch.map((c) => html`<div class="${c[0] === q.key[0] && !q.short ? 'pill ok' : ''}" style="margin:4px 0;${c[0] === q.key[0] && !q.short ? 'display:block;border-radius:10px;padding:8px 10px' : 'padding:2px 10px'}"><b>${c[0]}.</b> ${c[1]}</div>`)}${q.short ? html`<p><b>Answer:</b> ${q.key}</p>` : ''}
                <p class="small"><b>Why:</b> ${rich(q.why || '—')}</p><p class="muted small">${q.papers.join(' · ')}</p>
                ${qFoot(q)}<p style="margin:10px 0 0"><button class="btn ghost sm" data-drop="${q.id}">${icon('check')} I know this now, remove it</button></p></div></details>`; })}</div></section>`)}`
      : html`<div class="section">${emptyState(done ? 'The notebook is empty' : 'No mistakes yet', done ? `You cleared ${done} ${done === 1 ? 'question' : 'questions'}. New wrong answers will show up here.` : 'Answer questions in the question bank or an exam. The ones you get wrong are collected here by themselves.')}<p style="text-align:center"><a class="btn primary" href="#/practice">${icon('quiz')} Open the question bank</a></p></div>`}`);
    foldSections(el, { key: 'mistakes' });
  }
  on(el, 'click', '[data-go]', (e, t) => { const today = localISO(); const all = entries().sort((x, y) => y.n - x.n || y.q.n - x.q.n);
    if (t.dataset.go === 'due') review(all.filter((x) => x.due <= today), 'My mistakes · re-test'); else review(all, 'My mistakes · practice'); });
  on(el, 'click', '[data-drop]', async (e, t) => { if (await confirmBox('Remove this question?', 'It leaves the notebook now. If you get it wrong again it comes back.', { ok: 'Remove' })) { store.dropMistake(bid, t.dataset.drop); toast('Removed'); draw(); } });
  on(el, 'click', '[data-report]', (e, t) => { if (stop) return; const q = byId.get(t.dataset.report); if (q) reportMistake(q); });
  draw();
  if (params[0] === 'review') { const today = localISO(); review(entries().filter((x) => x.due <= today).sort((x, y) => y.n - x.n), 'My mistakes · re-test'); }
  return () => stop?.();
}
