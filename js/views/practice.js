import * as store from '../store.js';
import { html, mount, icon, on, shuffle, pct, $ } from '../ui.js';
import { block, questions, topics } from './common.js';
import { runQuiz } from './quiz.js';
import { codesMatch } from './lectures.js';

export async function render(el, params) {
  const [b, qs, tps] = await Promise.all([block(), questions(), topics()]);
  const bid = b.block.id;
  const weakMode = params[0] === 'weak'; const pre = weakMode ? null : params[0] || null;
  const saved = store.get('practice:cfg', { sel: [], filter: 'all', order: 'rank', count: 20, ai: true });
  const cfg = { ...saved, sel: pre ? [pre] : saved.sel };
  let stop = null;

  function pool() {
    const qst = store.qstat(bid);
    let p = qs.filter((q) => !cfg.sel.length || cfg.sel.some((c) => q.lec === c || codesMatch(q.lec, c)));
    if (!cfg.ai) p = p.filter((q) => !q.flags.includes('ai'));
    if (cfg.filter === 'new') p = p.filter((q) => !qst[q.id]?.a);
    if (cfg.filter === 'missed') p = p.filter((q) => qst[q.id]?.wrongLast);
    if (cfg.filter === 'star') p = p.filter((q) => qst[q.id]?.star);
    if (cfg.filter === 'hot') p = p.filter((q) => q.n >= 2);
    if (cfg.filter === 'own') p = p.filter((q) => q.own);
    if (cfg.filter === 'noted') { const nt = store.qnotes(bid); p = p.filter((q) => nt[q.id]); }
    return p;
  }
  function setup() {
    const qst = store.qstat(bid); const p = pool();
    mount(el, html`<h1>Question bank</h1>
      <p class="muted">${qs.length} questions from every MSK midterm and final paper (all batches), grouped by lecture, ranked by how often they were asked. Every answer has a short “why”. Tutor mode shows the answer as soon as you pick.</p>
      <section class="card section stack">
        <div class="spread"><h2 style="margin:0">1 · Lectures</h2><div class="row"><button class="btn sm" data-all>All</button><button class="btn sm" data-none>Clear</button></div></div>
        <div class="grid tight" role="group" aria-label="Lectures">${tps.map((t) => { const done = qs.filter((q) => q.lec === t.code && qst[q.id]?.a).length; const on2 = cfg.sel.includes(t.code); return html`<button class="card" style="text-align:start;cursor:pointer;padding:12px;border-color:${on2 ? 'var(--block)' : 'var(--line)'};background:${on2 ? 'color-mix(in srgb, var(--block) 9%, var(--paper))' : 'var(--paper)'}" data-t="${t.code}" aria-pressed="${on2}">
          <span class="pill block">${t.code}</span><div style="font-weight:600;font-size:.9rem;margin:6px 0">${t.title}</div><div class="bar"><i style="width:${pct(done, t.n)}%"></i></div><div class="muted small" style="margin-top:4px">${done}/${t.n} done · asked ${t.occ}×</div></button>`; })}</div>
        <h2 style="margin:8px 0 0">2 · Which questions</h2>
        <div class="chips">${[['all', 'All'], ['new', 'Not done yet'], ['missed', 'Missed last time'], ['star', 'Starred'], ['hot', 'Repeated ×2+'], ['own', 'Our midterm B15/11'], ['noted', 'With my notes']].map(([k, t]) => html`<button class="chip" data-f="${k}" aria-pressed="${cfg.filter === k}">${t}</button>`)}</div>
        <label class="check"><input type="checkbox" id="ai" ${cfg.ai ? 'checked' : ''}> Include questions whose choices were rebuilt by AI (◆ — the answer is still the bank’s)</label>
        <div class="row"><label class="field" style="max-width:180px">How many<select id="cnt">${[10, 20, 40, 60, 100, 0].map((n) => html`<option value="${n}" ${cfg.count === n ? 'selected' : ''}>${n || 'All'}</option>`)}</select></label>
          <label class="field" style="max-width:240px">Order<select id="ord"><option value="rank" ${cfg.order === 'rank' ? 'selected' : ''}>Most repeated first</option><option value="random" ${cfg.order === 'random' ? 'selected' : ''}>Shuffled</option></select></label></div>
        <div class="spread"><b>${p.length} questions match</b><button class="btn primary" data-start ${p.length ? '' : 'disabled'}>${icon('play')} Start tutor mode</button></div>
      </section>`);
  }
  function start(list) {
    store.set('practice:cfg', { ...cfg, sel: pre ? saved.sel : cfg.sel });
    let p = list || pool();
    if (!list) { p = cfg.order === 'random' ? shuffle(p) : [...p].sort((a, b2) => b2.n - a.n); if (cfg.count) p = p.slice(0, cfg.count); }
    const box = document.createElement('div'); el.replaceChildren(box);
    stop?.();
    stop = runQuiz(box, { bid, qs: p, mode: 'tutor', title: cfg.sel.length === 1 ? (tps.find((t) => t.code === cfg.sel[0])?.title || 'Practice') : `Practice · ${p.length} questions`, onExit: () => { stop?.(); stop = null; setup(); }, onRetry: (w) => start(w) });
  }
  setup();
  on(el, 'click', '[data-t]', (e, t) => { const c = t.dataset.t; cfg.sel = cfg.sel.includes(c) ? cfg.sel.filter((x) => x !== c) : [...cfg.sel, c]; setup(); });
  on(el, 'click', '[data-all]', () => { cfg.sel = []; setup(); });
  on(el, 'click', '[data-none]', () => { cfg.sel = []; setup(); });
  on(el, 'click', '[data-f]', (e, t) => { cfg.filter = t.dataset.f; setup(); });
  el.addEventListener('change', (e) => {
    if (e.target.id === 'ai') { cfg.ai = e.target.checked; setup(); }
    if (e.target.id === 'cnt') cfg.count = +e.target.value;
    if (e.target.id === 'ord') cfg.order = e.target.value;
  });
  on(el, 'click', '[data-start]', () => start());
  if (pre && qs.some((q) => q.lec === pre || codesMatch(q.lec, pre))) { cfg.count = 0; start(); }
  if (weakMode) {
    // 20 questions from your weakest lectures: the ones you missed first, then the ones you have not tried, most examined first.
    const qst = store.qstat(bid); const acc = new Map();
    for (const t of tps) { const mine = qs.filter((q) => q.lec === t.code && qst[q.id]?.a); if (mine.length >= 3) acc.set(t.code, mine.filter((q) => !qst[q.id].wrongLast).length / mine.length); }
    const weakest = [...acc].sort((a, b2) => a[1] - b2[1]).slice(0, 5).map((x) => x[0]);
    const pick = (weakest.length ? qs.filter((q) => weakest.includes(q.lec)) : qs.filter((q) => q.lec !== 'APP')).filter((q) => !qst[q.id]?.a || qst[q.id].wrongLast)
      .sort((a, b2) => (qst[b2.id]?.wrongLast ? 1 : 0) - (qst[a.id]?.wrongLast ? 1 : 0) || b2.n - a.n).slice(0, 20);
    if (pick.length) { const box = document.createElement('div'); el.replaceChildren(box); stop = runQuiz(box, { bid, qs: pick, mode: 'tutor', title: weakest.length ? 'My weakest lectures · 20 questions' : 'Most examined questions I have not done', onExit: () => { stop?.(); stop = null; location.hash = '#/progress'; }, onRetry: (w) => start(w) }); }
  }
  return () => stop?.();
}
