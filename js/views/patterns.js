// Mistake patterns: what kind of slip you make most, read from your own answer log (store.answerLog).
import * as store from '../store.js';
import { html, mount, icon, on, pct } from '../ui.js';
import { block, allQuestions } from './common.js';
import { runQuiz } from './quiz.js';

export async function render(el) {
  const [b, all] = await Promise.all([block(), allQuestions()]); const bid = b.block.id;
  const byId = new Map(all.map((q) => [q.id, q])); const subj = new Map(b.lectures.map((l) => [l.code, l.subject || 'Other']));
  const log = Object.values(store.answerLog(bid)).filter((e) => e && byId.has(e.q)).sort((a, c) => c.at - a.at);
  let stop = null;
  function home() {
    if (log.length < 10) { mount(el, html`<div class="phead"><h1>Mistake patterns</h1></div><div class="empty"><h3>Answer a few more questions first</h3><p>After about 10 answers (question bank, exams, question of the day) this page shows the kind of mistakes you make most, so you can fix the habit and not just the fact. You have ${log.length} so far.</p><p><a class="btn primary" href="#/practice">Open the question bank</a></p></div>`); return; }
    const wrong = log.filter((e) => !e.ok);
    const grp = (f) => { const all2 = log.filter(f); const w = all2.filter((e) => !e.ok); return { n: all2.length, w: w.length, ids: [...new Set(w.map((e) => e.q))] }; };
    const P = [
      { id: 'neg', t: '“EXCEPT / NOT” questions', d: 'Questions that ask for the exception. The usual slip is picking a true statement.', g: grp((e) => e.neg), tip: 'Circle the NOT before you read the choices, and turn each choice into “true or false?”.' },
      { id: 'sure', t: 'Sure, but wrong', d: 'Answers you marked “Sure” that were wrong: facts you think you know.', g: grp((e) => e.conf === 'sure'), tip: 'Re-read these slides first. A wrong “sure” costs more than a guess.' },
      { id: 'chg', t: 'Changed answers', d: 'Questions where you changed your answer before it was marked.', g: grp((e) => e.chg), tip: 'Change only when you find a real reason in the stem.' },
      { id: 'rush', t: 'Rushed (under 20 seconds)', d: 'Quick answers.', g: grp((e) => e.secs > 0 && e.secs < 20), tip: 'Read the last line of the stem twice before you pick.' },
      { id: 'slow', t: 'Stuck (over 2 minutes)', d: 'Answers that took longer than the exam allows per question.', g: grp((e) => e.secs > 120), tip: 'In the exam, flag it and come back. Revise these lectures.' },
    ].filter((p) => p.g.n >= 3);
    const avg = pct(log.length - wrong.length, log.length);
    const bySubj = {}; for (const e of log) { const s = subj.get(String(e.lec || byId.get(e.q).lec).split(' + ')[0]) || 'PBL, themes and older papers'; const x = bySubj[s] || (bySubj[s] = { n: 0, w: 0, ids: new Set() }); x.n++; if (!e.ok) { x.w++; x.ids.add(e.q); } }
    const byLec = {}; for (const e of wrong) { const l = byId.get(e.q).lec; byLec[l] = (byLec[l] || 0) + 1; }
    mount(el, html`<div class="phead"><h1>Mistake patterns</h1><p class="muted">From your last ${log.length} answers: ${avg}% right. A pattern is worth fixing when its share right is well below your average.</p></div>
      <div class="grid wide section">${P.map((p) => { const r = pct(p.g.n - p.g.w, p.g.n); const bad = r < avg - 10; return html`<article class="card"><div class="spread"><h3 style="margin:0">${p.t}</h3><span class="pill ${bad ? 'bad' : r < avg ? 'warn' : 'ok'}">${r}% right</span></div><p class="small muted">${p.d} ${p.g.n} answers, ${p.g.w} wrong.</p>${bad ? html`<p class="small"><b>Tip:</b> ${p.tip}</p>` : ''}${p.g.ids.length ? html`<button class="btn sm" data-go="${p.id}">${icon('redo')} Practise these ${p.g.ids.length}</button>` : ''}</article>`; })}</div>
      <section class="section"><h2>By subject</h2><div class="card">${Object.entries(bySubj).sort((a, c) => a[1].n - a[1].w - (c[1].n - c[1].w) || 0).sort((a, c) => (a[1].n - a[1].w) / a[1].n - (c[1].n - c[1].w) / c[1].n).map(([s, x]) => html`<div style="margin:10px 0"><div class="spread small"><span><b>${s}</b> · ${x.n} answers</span><span>${pct(x.n - x.w, x.n)}%</span></div><div class="bar ${pct(x.n - x.w, x.n) >= 70 ? 'ok' : pct(x.n - x.w, x.n) >= 50 ? 'warn' : 'bad'}"><i style="width:${pct(x.n - x.w, x.n)}%"></i></div></div>`)}</div></section>
      ${Object.keys(byLec).length ? html`<section class="section"><h2>Lectures you miss most</h2><div class="stack">${Object.entries(byLec).sort((a, c) => c[1] - a[1]).slice(0, 6).map(([l, n]) => html`<a class="card spread" href="#/practice/${encodeURIComponent(l)}"><span><b>${l}</b> ${byId.get(wrong.find((e) => byId.get(e.q).lec === l).q).lecture}</span><span class="pill bad">${n} missed</span></a>`)}</div></section>` : ''}`);
    el._P = P;
  }
  home();
  on(el, 'click', '[data-go]', (e, t) => {
    const p = el._P.find((x) => x.id === t.dataset.go); const qs = p.g.ids.map((id) => byId.get(id)).filter(Boolean); if (!qs.length) return;
    const box = document.createElement('div'); el.replaceChildren(box);
    stop = runQuiz(box, { bid, qs, mode: 'tutor', title: `${p.t} · ${qs.length} questions`, onExit: () => { stop?.(); stop = null; home(); }, onRetry: () => {} });
  });
  return () => stop?.();
}
