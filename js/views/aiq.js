// AI practice questions (#/aiq, #/aiq/<lecture code>): new questions written by AI from each lecture's slides, in the
// doctors' style. Every one carries its slide number and the slide picture, like the question bank. They are kept
// apart from the bank (aiq.json, ids "ai-…") so the bank's counts, ranks and readiness stay past-paper only.
import * as store from '../store.js';
import { html, mount, icon, on, shuffle, pct } from '../ui.js';
import { block, aiQuestions, emptyState } from './common.js';
import { runQuiz } from './quiz.js';

export const AI_DISCLAIMER = 'These questions were written by AI from the lecture slides, to copy the way our doctors ask. They are not past exam questions and they will not be the same as the exam. Each answer was checked against the slide it came from, and that slide is shown with the answer. If something looks wrong, trust the slide and press “Report a mistake”.';

export async function render(el, params) {
  const [b, qs] = await Promise.all([block(), aiQuestions()]);
  const bid = b.block.id; const pre = params[0] || null;
  const order = new Map(b.lectures.map((l, i) => [l.code, i]));
  const ord = (c) => order.get(String(c).split('+')[0].trim()) ?? order.get(c) ?? 800;
  const tps = [...qs.reduce((m, q) => { const t = m.get(q.lec) || { code: q.lec, title: q.lecture, n: 0 }; t.n++; return m.set(q.lec, t); }, new Map()).values()]
    .sort((x, y) => ord(x.code) - ord(y.code) || x.code.localeCompare(y.code));
  const saved = store.get('aiq:cfg', { sel: [], filter: 'all', order: 'slide', count: 20 });
  const cfg = { ...saved, sel: pre ? [pre] : saved.sel };
  // EBM (and later CDT, PPD) sit in their own group, apart from the block lectures.
  const OTHER = /^(EBM|CDT|PPD)/i;
  const groups = [{ key: 'lec', name: 'Lectures', items: tps.filter((t) => !OTHER.test(t.code)) }, { key: 'other', name: 'EBM, CDT, PPD', items: tps.filter((t) => OTHER.test(t.code)) }].filter((g) => g.items.length);
  const card = (t, qst) => { const done = qs.filter((q) => q.lec === t.code && qst[q.id]?.a).length; const sel = cfg.sel.includes(t.code); return html`<button class="card" style="text-align:start;cursor:pointer;padding:12px;border-color:${sel ? 'var(--block)' : 'var(--line)'};background:${sel ? 'color-mix(in srgb, var(--block) 9%, var(--paper))' : 'var(--paper)'}" data-t="${t.code}" aria-pressed="${sel}">
          <span class="pill block">${t.code}</span><div style="font-weight:600;font-size:.9rem;margin:6px 0">${t.title}</div><div class="bar"><i style="width:${pct(done, t.n)}%"></i></div><div class="muted small" style="margin-top:4px">${done}/${t.n} done</div></button>`; };
  let stop = null;

  function pool() {
    const qst = store.qstat(bid);
    let p = qs.filter((q) => !cfg.sel.length || cfg.sel.includes(q.lec));
    if (cfg.filter === 'new') p = p.filter((q) => !qst[q.id]?.a);
    if (cfg.filter === 'missed') p = p.filter((q) => qst[q.id]?.wrongLast);
    if (cfg.filter === 'star') p = p.filter((q) => qst[q.id]?.star);
    return p;
  }
  function setup() {
    if (!qs.length) { mount(el, html`<h1>AI practice questions</h1>${emptyState('Not here yet', 'The AI practice questions are being added. Check again soon.')}`); return; }
    const qst = store.qstat(bid); const p = pool();
    mount(el, html`<header class="phead"><h1>AI practice questions</h1>
      <p class="muted" style="max-width:72ch">${qs.length} new questions from ${tps.length} lectures, written in the style of our doctors' questions. Each answer has its explanation, the slide number, and the picture of that slide.</p></header>
      <div class="note aiq" role="note" style="margin-bottom:16px"><b>✦ Please read: AI-written questions.</b> ${AI_DISCLAIMER}</div>
      <section class="card section stack">
        <div class="spread"><h2 style="margin:0">1 · Lectures</h2><div class="row"><button class="btn sm" data-all>All</button><button class="btn sm" data-none>Clear</button></div></div>
        ${groups.map((g) => html`<div class="spread" style="margin-top:4px"><h3 style="margin:0">${g.name}</h3><button class="btn sm" data-g="${g.key}">Select this group</button></div>
        <div class="grid tight" role="group" aria-label="${g.name}">${g.items.map((t) => card(t, qst))}</div>`)}
        <h2 style="margin:8px 0 0">2 · Which questions</h2>
        <div class="chips">${[['all', 'All'], ['new', 'Not done yet'], ['missed', 'Missed last time'], ['star', 'Starred']].map(([k, t]) => html`<button class="chip" data-f="${k}" aria-pressed="${cfg.filter === k}">${t}</button>`)}</div>
        <div class="row"><label class="field" style="max-width:180px">How many<select id="cnt">${[10, 20, 30, 50, 100, 0].map((n) => html`<option value="${n}" ${cfg.count === n ? 'selected' : ''}>${n || 'All'}</option>`)}</select></label>
          <label class="field" style="max-width:240px">Order<select id="ord"><option value="slide" ${cfg.order === 'slide' ? 'selected' : ''}>Lecture order (slide by slide)</option><option value="random" ${cfg.order === 'random' ? 'selected' : ''}>Shuffled</option></select></label></div>
        <div class="spread"><b>${p.length} questions match</b><button class="btn primary" data-start ${p.length ? '' : 'disabled'}>${icon('play')} Start tutor mode</button></div>
      </section>`);
  }
  function start() {
    store.set('aiq:cfg', { ...cfg, sel: pre ? saved.sel : cfg.sel });
    let p = pool();
    p = cfg.order === 'random' ? shuffle(p) : [...p].sort((x, y) => ord(x.lec) - ord(y.lec) || (x.src?.s || 0) - (y.src?.s || 0));
    if (cfg.count) p = p.slice(0, cfg.count);
    const box = document.createElement('div'); el.replaceChildren(box);
    stop?.();
    stop = runQuiz(box, { bid, qs: p, mode: 'tutor', title: cfg.sel.length === 1 ? `AI practice · ${tps.find((t) => t.code === cfg.sel[0])?.title || ''}` : `AI practice · ${p.length} questions`, onExit: () => { stop?.(); stop = null; setup(); }, onRetry: (w) => { const box2 = document.createElement('div'); el.replaceChildren(box2); stop?.(); stop = runQuiz(box2, { bid, qs: w, mode: 'tutor', title: 'AI practice · retry', onExit: () => { stop?.(); stop = null; setup(); } }); } });
  }
  setup();
  on(el, 'click', '[data-t]', (e, t) => { const c = t.dataset.t; cfg.sel = cfg.sel.includes(c) ? cfg.sel.filter((x) => x !== c) : [...cfg.sel, c]; setup(); });
  on(el, 'click', '[data-all]', () => { cfg.sel = tps.map((t) => t.code); setup(); });
  on(el, 'click', '[data-g]', (e, b) => { cfg.sel = groups.find((g) => g.key === b.dataset.g).items.map((t) => t.code); setup(); });
  on(el, 'click', '[data-none]', () => { cfg.sel = []; setup(); });
  on(el, 'click', '[data-f]', (e, t) => { cfg.filter = t.dataset.f; setup(); });
  el.addEventListener('change', (e) => {
    if (e.target.id === 'cnt') cfg.count = +e.target.value;
    if (e.target.id === 'ord') cfg.order = e.target.value;
  });
  on(el, 'click', '[data-start]', () => start());
  if (pre && qs.some((q) => q.lec === pre)) { cfg.count = 0; start(); }
  return () => stop?.();
}
