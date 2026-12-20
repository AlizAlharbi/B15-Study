import * as store from '../store.js';
import { html, mount, icon, on, shuffle, pct, $ } from '../ui.js';
import { block, questions, topics } from './common.js';
import { runQuiz } from './quiz.js';
import { codesMatch } from './lectures.js';
import { continueOrder } from '../cont.js';
import { contStrip } from './continue.js';
import { lfMount, lfApply, lfMatch, lfOn, lfText } from '../lecfilter.js';

export async function render(el, params) {
  const [b, qs, tps] = await Promise.all([block(), questions(), topics()]); const allQs = qs;
  const bid = b.block.id;
  const weakMode = params[0] === 'weak'; const pre = weakMode ? null : params[0] || null;
  const saved = store.get('practice:cfg', { sel: [], filter: 'all', order: 'rank', count: 20, ai: true });
  const cfg = { ...saved, sel: pre ? [pre] : saved.sel };
  let stop = null; let bypass = false; // a lecture opened by link shows all its questions, whatever the filters

  function pool() {
    const qst = store.qstat(bid);
    let p = qs.filter((q) => (!cfg.sel.length || cfg.sel.some((c) => q.lec === c || codesMatch(q.lec, c))) && (bypass || (lfMatch(b, q.lec) && paperOk(q))));
    if (!cfg.ai) p = p.filter((q) => !q.flags.includes('ai'));
    if (cfg.filter === 'new') p = p.filter((q) => !qst[q.id]?.a);
    if (cfg.filter === 'missed') p = p.filter((q) => qst[q.id]?.wrongLast);
    if (cfg.filter === 'star') p = p.filter((q) => qst[q.id]?.star);
    if (cfg.filter === 'hot') p = p.filter((q) => q.n >= 2);
    if (cfg.filter === 'own') p = p.filter((q) => q.own);
    if (cfg.filter === 'noted') { const nt = store.qnotes(bid); p = p.filter((q) => nt[q.id]); }
    return p;
  }
  // which past papers a question came from: a midterm, a final, or either
  const PAPER = { mid: /^Mid\b/, final: /^Final\b/ };
  const paperOk = (q) => !cfg.paper || q.papers.some((x) => PAPER[cfg.paper]?.test(x));
  // the lecture's week from the block schedule; PBL cases and others go last
  const weekOf = new Map(b.lectures.map((l) => [l.code, l.week]));
  const wk = (c) => weekOf.get(c) ?? (c.startsWith('Case') ? 'PBL' : 'Other');
  const weeks = [...new Set(tps.map((t) => wk(t.code)))];
  const weekNow = (() => { const today = new Date().toISOString().slice(0, 10); const L = b.lectures.filter((l) => l.date && l.date <= today).sort((x, y) => (x.date < y.date ? 1 : -1)); return L[0]?.week || null; })();
  let find = '';
  function quickSets() {
    const qst = store.qstat(bid); const qs = allQs.filter((q) => lfMatch(b, q.lec) && paperOk(q));
    const missed = qs.filter((q) => qst[q.id]?.wrongLast);
    const fresh = qs.filter((q) => !qst[q.id]?.a);
    const smart = [...shuffle(missed).slice(0, 8), ...[...fresh].sort((a2, b2) => b2.n - a2.n).slice(0, 40)].filter((q, i, a2) => a2.indexOf(q) === i);
    const thisWk = weekNow ? qs.filter((q) => weekOf.get(q.lec) === weekNow) : [];
    return {
      smart: { q: shuffle(smart.slice(0, 20)), t: 'Smart 20', d: 'Missed ones back, then the most asked you have not done', i: 'bolt', k: '#C2502E' },
      missed: { q: shuffle(missed).slice(0, 40), t: 'Missed last time', d: `${missed.length} to put right`, i: 'redo', k: '#B3423A' },
      hot: { q: qs.filter((q) => q.n >= 3).sort((a2, b2) => b2.n - a2.n).slice(0, 30), t: 'Asked 3 times or more', d: `${qs.filter((q) => q.n >= 3).length} questions, most asked first`, i: 'star', k: '#B7791F' },
      week: { q: shuffle(thisWk).slice(0, 20), t: `This week${weekNow ? ` (week ${weekNow})` : ''}`, d: `${thisWk.length} questions from this week's lectures`, i: 'cal', k: '#3D7EA6' },
      rand: { q: shuffle(qs).slice(0, 20), t: 'Random 20', d: lfOn() || cfg.paper ? 'Any question in the filter' : 'Any lecture, any paper', i: 'shuffle', k: '#4A6650' },
    };
  }
  function setup() {
    const qst = store.qstat(bid); const p = pool();
    const answered = qs.filter((q) => qst[q.id]?.a); const right = answered.filter((q) => !qst[q.id].wrongLast).length;
    const Q = quickSets();
    const acc = (code) => { const m = qs.filter((q) => q.lec === code && qst[q.id]?.a); return m.length >= 3 ? m.filter((q) => !qst[q.id].wrongLast).length / m.length : null; };
    const card = (t) => { const done = qs.filter((q) => q.lec === t.code && qst[q.id]?.a).length; const on2 = cfg.sel.includes(t.code); const a2 = acc(t.code);
      return html`<button class="pqcard" data-t="${t.code}" data-lf="${t.code}" aria-pressed="${on2}" data-k="${(t.code + ' ' + t.title).toLowerCase()}">
        <span class="row" style="gap:6px"><span class="pill block">${t.code}</span>${a2 != null ? html`<span class="pqacc ${a2 >= 0.8 ? 'g' : a2 >= 0.6 ? 'a' : 'r'}" title="Right last time">${Math.round(a2 * 100)}%</span>` : ''}</span>
        <b>${t.title}</b><span class="bar"><i style="width:${pct(done, t.n)}%"></i></span><span class="muted small">${done}/${t.n} done · asked ${t.occ}×</span></button>`; };
    mount(el, html`<div class="phead"><h1>Question bank</h1>
      <p class="muted">${qs.length} questions from every MSK midterm and final paper (all batches), grouped by lecture, ranked by how often they were asked. Every answer has a short “why”. Tutor mode shows the answer as soon as you pick.</p></div>
      ${contStrip(bid)}
      <div class="pqstats"><div><b>${answered.length}</b><span>of ${qs.length} done</span></div><div><b>${answered.length ? Math.round(right / answered.length * 100) + '%' : '–'}</b><span>right last time</span></div><div><b>${Q.missed.d.split(' ')[0]}</b><span>missed to put right</span></div><a href="#/practice/weak"><b>${icon('target')}</b><span>My weakest lectures</span></a></div>
      <section class="section"><h2>Start quickly${lfOn() || cfg.paper ? html` <span class="muted small" style="font-weight:500">· ${[lfText(b), cfg.paper ? (cfg.paper === 'mid' ? 'midterm papers' : 'final papers') : ''].filter(Boolean).join(' · ')}</span>` : ''}</h2><div class="fcquick">${Object.entries(Q).filter(([, v]) => v.q.length).map(([k, v]) => html`<button class="fcq" data-quick="${k}" style="--k:${v.k}">${icon(v.i)}<b>${v.t}</b><span>${v.d}</span></button>`)}</div></section>
      <section class="card section stack">
        <div class="spread"><h2 style="margin:0">Or build your own · 1 · Lectures</h2><div class="row"><input class="pqfind" type="search" placeholder="Find a lecture" value="${find}" aria-label="Find a lecture"><button class="btn sm" data-none>Clear</button></div></div>
        <div id="lfbar"></div>
        ${weeks.map((w) => { const ts = tps.filter((t) => wk(t.code) === w); const all = ts.every((t) => cfg.sel.includes(t.code));
          return html`<div class="pqweek" data-wk="${w}" data-lfsec><div class="spread"><h3>${typeof w === 'number' || /^\d+$/.test(w) ? `Week ${w}` : w === 'PBL' ? 'PBL cases' : 'Other papers'}${w === weekNow ? html` <span class="pill info">this week</span>` : ''}</h3><button class="btn sm" data-wsel="${w}" aria-pressed="${all}">${all ? 'Unselect week' : 'Select week'}</button></div>
            <div class="pqgrid" role="group" aria-label="Week ${w}">${ts.map(card)}</div></div>`; })}
        <h2 style="margin:8px 0 0">2 · Which questions</h2>
        <div class="chips">${[['all', 'All'], ['new', 'Not done yet'], ['missed', 'Missed last time'], ['star', 'Starred'], ['hot', 'Repeated ×2+'], ['own', 'Our midterm B15/11'], ['noted', 'With my notes']].map(([k, t]) => html`<button class="chip" data-f="${k}" aria-pressed="${cfg.filter === k}">${t}</button>`)}</div>
        <div class="chips" role="group" aria-label="Paper"><span class="small muted" style="align-self:center">From:</span>${[['', 'Any paper'], ['mid', 'Midterm papers'], ['final', 'Final papers']].map(([k, t]) => html`<button class="chip" data-paper="${k}" aria-pressed="${(cfg.paper || '') === k}">${t} <span class="muted small">${qs.filter((q) => !k || q.papers.some((x) => PAPER[k].test(x))).length}</span></button>`)}</div>
        <label class="check"><input type="checkbox" id="ai" ${cfg.ai ? 'checked' : ''}> Include questions whose choices were rebuilt by AI (◆ — the answer is still the bank’s)</label>
        <div class="row"><label class="field" style="max-width:180px">How many<select id="cnt">${[10, 20, 40, 60, 100, 0].map((n) => html`<option value="${n}" ${cfg.count === n ? 'selected' : ''}>${n || 'All'}</option>`)}</select></label>
          <label class="field" style="max-width:240px">Order<select id="ord"><option value="rank" ${cfg.order === 'rank' ? 'selected' : ''}>Most repeated first</option><option value="random" ${cfg.order === 'random' ? 'selected' : ''}>Shuffled</option></select></label></div>
      </section>
      <div class="pqbar"><span><b>${p.length}</b> questions match${cfg.sel.length ? html` <span class="muted small">· ${cfg.sel.length} lecture${cfg.sel.length > 1 ? 's' : ''}</span>` : html` <span class="muted small">· ${lfOn() ? 'all shown lectures' : 'all lectures'}</span>`}${lfOn() ? html` <span class="muted small">· ${lfText(b)}</span>` : ''}</span><button class="btn primary" data-start ${p.length ? '' : 'disabled'}>${icon('play')} Start<span class="pqlong"> tutor mode</span></button></div>`);
    lfMount(el.querySelector('#lfbar'), b, tps.map((t) => t.code), () => setup(), { noun: 'lecture' });
    filt();
  }
  function filt() { for (const c of el.querySelectorAll('.pqcard')) c.hidden = !!find && !c.dataset.k.includes(find); for (const w of el.querySelectorAll('.pqweek')) w.hidden = ![...w.querySelectorAll('.pqcard')].some((c) => !c.hidden); lfApply(el, b); }
  function start(list, carry = false) {
    if (!carry) store.set('practice:cfg', { ...cfg, sel: pre ? saved.sel : cfg.sel });
    let p = list || pool(); let at = 0;
    if (!list) { p = cfg.order === 'random' && !carry ? shuffle(p) : [...p].sort((a, b2) => b2.n - a.n); if (cfg.count) p = p.slice(0, cfg.count); }
    // one lecture opened from a link (study plan, lecture page, Teach me): carry on at its first question not done yet
    if (carry) ({ qs: p, at } = continueOrder(bid, p));
    const box = document.createElement('div'); el.replaceChildren(box);
    stop?.();
    stop = runQuiz(box, { bid, qs: p, mode: 'tutor', title: cfg.sel.length === 1 ? (tps.find((t) => t.code === cfg.sel[0])?.title || 'Practice') : `Practice · ${p.length} questions`, startAt: at, onExit: () => { stop?.(); stop = null; setup(); }, onRetry: (w) => start(w) });
  }
  setup();
  on(el, 'click', '[data-t]', (e, t) => { const c = t.dataset.t; cfg.sel = cfg.sel.includes(c) ? cfg.sel.filter((x) => x !== c) : [...cfg.sel, c]; setup(); });
  on(el, 'click', '[data-all]', () => { cfg.sel = []; setup(); });
  on(el, 'click', '[data-none]', () => { cfg.sel = []; setup(); });
  on(el, 'click', '[data-f]', (e, t) => { cfg.filter = t.dataset.f; setup(); });
  on(el, 'click', '[data-paper]', (e, t) => { cfg.paper = t.dataset.paper; setup(); });
  on(el, 'click', '[data-wsel]', (e, t) => { const w = t.dataset.wsel; const cs = tps.filter((x) => String(wk(x.code)) === w).map((x) => x.code); const all = cs.every((c) => cfg.sel.includes(c)); cfg.sel = all ? cfg.sel.filter((c) => !cs.includes(c)) : [...new Set([...cfg.sel, ...cs])]; setup(); });
  on(el, 'click', '[data-quick]', (e, t) => { const v = quickSets()[t.dataset.quick]; if (!v?.q.length) return; const box = document.createElement('div'); el.replaceChildren(box); stop?.(); stop = runQuiz(box, { bid, qs: v.q, mode: 'tutor', title: v.t, onExit: () => { stop?.(); stop = null; setup(); }, onRetry: (w) => start(w) }); });
  el.addEventListener('input', (e) => { if (e.target.classList.contains('pqfind')) { find = e.target.value.trim().toLowerCase(); filt(); } });
  el.addEventListener('change', (e) => {
    if (e.target.id === 'ai') { cfg.ai = e.target.checked; setup(); }
    if (e.target.id === 'cnt') cfg.count = +e.target.value;
    if (e.target.id === 'ord') cfg.order = e.target.value;
  });
  on(el, 'click', '[data-start]', () => start());
  if (pre && qs.some((q) => q.lec === pre || codesMatch(q.lec, pre))) { const keep = { count: cfg.count, filter: cfg.filter }; cfg.count = 0; cfg.filter = 'all'; bypass = true; start(null, true); bypass = false; Object.assign(cfg, keep); }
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
