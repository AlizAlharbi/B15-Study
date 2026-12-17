// Adaptive test: 20 past-paper MCQs that get harder after a right answer and easier after a wrong one, then an
// estimate of the score on the final's question pool. A simple one-parameter (Rasch) model:
//   chance of a right answer = 1 / (1 + e^(difficulty - ability)).
// Difficulty comes from the batch's own answers when enough students have answered the question (How the batch
// did), otherwise from the question itself (EXCEPT/NOT stems, long stems and rarely asked questions count as harder).
import * as store from '../store.js';
import { html, mount, icon, on, pct, rich } from '../ui.js';
import { block, questions, qFoot, reportMistake } from './common.js';
import { batchStats } from '../batch.js';

const logistic = (x) => 1 / (1 + Math.exp(-x));
export async function render(el) {
  const [b, all] = await Promise.all([block(), questions()]); const bid = b.block.id;
  const pool = all.filter((q) => !q.short && q.lec !== 'APP' && q.ch?.length);
  const stats = await batchStats(bid).catch(() => ({}));
  const diff = (q) => {
    const s = stats[q.id]; if (s && s.t >= 8) { const p = Math.min(0.97, Math.max(0.03, s.r / s.t)); return Math.log((1 - p) / p); }
    return -0.6 + (store.isNegative(q.stem) ? 0.5 : 0) + (q.stem.length > 220 ? 0.3 : 0) - Math.min(0.8, Math.log(q.n || 1) * 0.35) + 0.25 * ((q.ch.length || 4) - 4);
  };
  const N = 20; let theta = 0; let asked = []; let cur = null; let picked = null;
  function next() {
    const seen = new Set(asked.map((a) => a.q.id));
    const cands = pool.filter((q) => !seen.has(q.id)).map((q) => ({ q, d: Math.abs(diff(q) - theta) + Math.random() * 0.35 })).sort((a, c) => a.d - c.d);
    cur = cands[0]?.q; picked = null; draw();
  }
  function draw() {
    if (!cur || (asked.length >= N && !picked)) return end();
    const lvl = Math.max(1, Math.min(5, Math.round(3 + theta * 1.2)));
    mount(el, html`<div class="spread"><b>Adaptive test · ${asked.length + 1} of ${N}</b><span class="pill" title="Level of the questions you are getting now">Level ${'●'.repeat(lvl)}${'○'.repeat(5 - lvl)}</span></div>
      <article class="card section"><div class="meta"><span class="pill block">${cur.lec}</span></div><p class="muted small" style="margin:0 0 6px">${cur.lecture}</p><div class="q">${cur.stem}</div>
        <div class="opts">${cur.ch.map(([l, t]) => html`<button class="opt ${picked ? (l === cur.key[0] ? 'right' : picked === l ? 'wrong' : '') : ''}" data-a="${l}" ${picked ? 'disabled' : ''}><span class="l">${l}</span><span class="t">${t}</span></button>`)}</div>
        ${picked ? html`<div class="why note ${picked === cur.key[0] ? 'ok' : 'bad'}"><b>${picked === cur.key[0] ? 'Correct.' : `Answer: ${cur.key[0]}.`}</b> ${rich(cur.why || '')}</div>${qFoot(cur)}<div class="row end" style="margin-top:12px"><button class="btn primary" data-n>${asked.length >= N ? 'See my estimate' : 'Next'} ${icon('right')}</button></div>` : ''}</article>`);
  }
  function end() {
    const exp = pool.reduce((a, q) => a + logistic(theta - diff(q)), 0) / pool.length;
    const right = asked.filter((a) => a.ok).length; const lo = Math.max(0, Math.round(exp * 100 - 9)), hi = Math.min(100, Math.round(exp * 100 + 9));
    store.addResult(bid, { id: store.uid(), at: Date.now(), title: 'Adaptive test', mode: 'adaptive', n: asked.length, right, secs: 0, exam: 'adaptive', byLec: [], est: Math.round(exp * 100) });
    mount(el, html`<div class="card" style="text-align:center"><p class="muted" style="margin:0">Estimated score on the final's question pool</p><div class="ring" style="--p:${Math.round(exp * 100)};margin:12px auto"><div>${Math.round(exp * 100)}%</div></div>
      <p>Likely range <b>${lo}–${hi}%</b> · you got ${right}/${asked.length} here</p>
      <p class="small muted" style="max-width:60ch;margin-inline:auto">An estimate from 20 questions, not a promise. Harder questions count for more. It becomes sharper as more of the batch answers questions, because the site then knows how hard each one really is.</p>
      <div class="row" style="justify-content:center"><button class="btn primary" data-again>${icon('refresh')} Again</button><a class="btn" href="#/practice/weak">Practise my weakest lectures</a></div></div>
      <section class="section"><h2>Your answers</h2><div class="stack">${asked.map((a, k) => html`<div class="card small spread"><span>${k + 1}. <b>${a.q.lec}</b> ${a.q.stem.slice(0, 110)}…</span><span class="pill ${a.ok ? 'ok' : 'bad'}">${a.ok ? 'right' : 'missed'}</span></div>`)}</div></section>`);
  }
  on(el, 'click', '[data-a]', (e, t) => {
    if (picked) return; picked = t.dataset.a; const ok = picked === cur.key[0];
    const p = logistic(theta - diff(cur)); theta += (asked.length < 6 ? 0.9 : 0.5) * ((ok ? 1 : 0) - p);
    asked.push({ q: cur, ok }); store.recordAnswer(bid, cur.id, ok); store.logAnswer(bid, { q: cur.id, ok, conf: null, neg: store.isNegative(cur.stem), chg: false, secs: 0, lec: cur.lec });
    import('../batch.js').then((m) => m.sendAnswer(bid, cur.id, ok)).catch(() => {});
    draw();
  });
  on(el, 'click', '[data-n]', () => (asked.length >= N ? end() : next()));
  on(el, 'click', '[data-again]', () => { theta = 0; asked = []; next(); });
  on(el, 'click', '[data-report]', () => reportMistake(cur));
  next();
}
