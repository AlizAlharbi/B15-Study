// Continue (#/continue): opens the question you were on, from whichever page you were answering it.
//   - a question set left part-way (question bank, AI practice, a lecture from the study plan, mistakes …):
//     the same set, at the same question, with your answers in it
//   - a Teach me lecture, when that is the newer of the two: back to its step
//   - nothing left open: the next question you have not done, in the lecture today's study plan gives you
//     (else the first lecture in the block order that still has questions you have not done)
import * as store from '../store.js';
import * as cont from '../cont.js';
import { html, mount, icon } from '../ui.js';
import { block, questions, allQuestions, emptyState } from './common.js';
import { runQuiz } from './quiz.js';
import { buildPlan } from '../planner.js';
import { codesMatch } from './lectures.js';

export async function render(el) {
  const b = await block(); const bid = b.block.id;
  const c = cont.current(bid);
  if (c?.kind === 't') { location.replace(c.href); return; }
  const s = c?.kind === 'q' ? cont.quiz(bid) : null;
  if (s) {
    const byId = new Map((await allQuestions()).map((q) => [q.id, q]));
    const qs = s.ids.map((id) => byId.get(id)).filter(Boolean);
    if (qs.length) {
      if (qs.length < s.ids.length) cont.clearQuiz(bid, s.sig); // some questions have gone: start this shorter set afresh
      const back = s.from && s.from !== '#/continue' ? s.from : '#/home';
      let stop = null;
      const box = document.createElement('div'); el.replaceChildren(box);
      stop = runQuiz(box, { bid, qs, mode: 'tutor', title: s.title || 'Questions', from: s.from, fromT: s.fromT,
        onExit: () => { stop?.(); stop = null; location.hash = back; },
        onRetry: (w) => { stop?.(); const b2 = document.createElement('div'); el.replaceChildren(b2); stop = runQuiz(b2, { bid, qs: w, mode: 'tutor', title: 'Retry missed questions', onExit: () => { location.hash = back; } }); } });
      return () => stop?.();
    }
    cont.clearQuiz(bid);
  }
  // Nothing open: the next lecture with questions you have not done
  const qs = await questions(); const st = store.qstat(bid);
  const left = (code) => qs.some((q) => codesMatch(q.lec, code) && !st[q.id]?.a);
  const plan = buildPlan(b, qs, bid); const today = plan.days?.[0];
  const pick = [...(today?.lecs || []), ...(today?.done || [])].find((l) => left(l.code))
    || b.lectures.filter((l) => l.date && l.date <= new Date().toISOString().slice(0, 10)).find((l) => left(l.code))
    || b.lectures.find((l) => left(l.code));
  if (pick) { location.replace(`#/practice/${encodeURIComponent(pick.code)}`); return; }
  mount(el, html`<h1>Continue</h1>${emptyState('Nothing left to carry on', 'You have answered every question in the bank. Try the AI practice questions or a timed exam.')}
    <div class="row" style="justify-content:center;margin-top:12px"><a class="btn primary" href="#/aiq">${icon('spark')} AI practice questions</a><a class="btn" href="#/exam">${icon('clock')} Exam simulator</a></div>`);
}

/** The "carry on" strip for the top of the question pages, Teach me, the study plan and Home. Empty when nothing is open. */
export function contStrip(bid, { here = '' } = {}) {
  const c = cont.current(bid); if (!c) return '';
  return html`<a class="card link contstrip" href="${c.href}" data-cont><span class="sres-i">${icon('play')}</span><span class="sres-t"><b>Continue · ${c.head}</b><span class="small">${c.title}</span><small class="muted">${c.sub}</small></span><span class="btn sm primary">${icon('play')} Continue</span></a>${c.other && here !== c.other.href ? html`<p class="small muted contother">Also open: <a href="${c.other.href}">${c.other.t}</a></p>` : ''}`;
}
