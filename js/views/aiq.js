// AI practice questions (#/aiq, #/aiq/<lecture code>, #/aiq/top = the "Most likely" set): new questions written by AI from each lecture's slides, in the
// doctors' style. Every one carries its slide number and the slide picture, like the question bank. They are kept
// apart from the bank (aiq.json, ids "ai-…") so the bank's counts, ranks and readiness stay past-paper only.
import * as store from '../store.js';
import { html, mount, icon, on, shuffle, pct } from '../ui.js';
import { block, aiQuestions, emptyState, topWhy } from './common.js';
import { runQuiz } from './quiz.js';
import { continueOrder } from '../cont.js';
import { contStrip } from './continue.js';
import { lfMount, lfApply, lfMatch, lfOn, lfText } from '../lecfilter.js';
import { foldSections, currentWeek } from '../fold.js';

export const AI_DISCLAIMER = 'These questions were written by AI from the lecture slides, to copy the way our doctors ask. They are not past exam questions and they will not be the same as the exam. Each answer was checked against the slide it came from, and that slide is shown with the answer. If something looks wrong, trust the slide and press “Report a mistake”.';

export async function render(el, params) {
  const [b, qs] = await Promise.all([block(), aiQuestions()]); const allQs = qs;
  const bid = b.block.id; const onTop = params[0] === 'top'; const pre = onTop ? null : params[0] || null;
  // the "Most likely" set: questions that carry `top` (rank and the past papers that asked the same point)
  const topQs = qs.filter((q) => q.top).sort((x, y) => x.top.r - y.top.r);
  const order = new Map(b.lectures.map((l, i) => [l.code, i]));
  const ord = (c) => order.get(String(c).split('+')[0].trim()) ?? order.get(c) ?? 800;
  const tps = [...qs.reduce((m, q) => { const t = m.get(q.lec) || { code: q.lec, title: q.lecture, n: 0 }; t.n++; return m.set(q.lec, t); }, new Map()).values()]
    .sort((x, y) => ord(x.code) - ord(y.code) || x.code.localeCompare(y.code));
  const saved = store.get('aiq:cfg', { sel: [], filter: 'all', order: 'slide', count: 20 });
  const cfg = { ...saved, sel: pre ? [pre] : saved.sel };
  // EBM (and later CDT, PPD) sit in their own group, apart from the block lectures.
  const OTHER = /^(EBM|CDT|PPD)/i;
  const weekOf = new Map(b.lectures.map((l) => [l.code, l.week]));
  const wkOf = (c) => (OTHER.test(c) ? 'other' : weekOf.get(String(c).split('+')[0].trim()) ?? 'other');
  const weeks = [...new Set(tps.map((t) => wkOf(t.code)))].sort((x, y) => (x === 'other') - (y === 'other') || x - y);
  const weekNow = currentWeek(b);
  let find = '';
  const card = (t, qst) => { const done = qs.filter((q) => q.lec === t.code && qst[q.id]?.a); const sel = cfg.sel.includes(t.code); const a2 = done.length >= 3 ? done.filter((q) => !qst[q.id].wrongLast).length / done.length : null;
    return html`<button class="pqcard" data-t="${t.code}" data-lf="${t.code}" aria-pressed="${sel}" data-k="${(t.code + ' ' + t.title).toLowerCase()}"><span class="row" style="gap:6px"><span class="pill block">${t.code}</span>${a2 != null ? html`<span class="pqacc ${a2 >= 0.8 ? 'g' : a2 >= 0.6 ? 'a' : 'r'}">${Math.round(a2 * 100)}%</span>` : ''}</span>
      <b>${t.title}</b><span class="bar"><i style="width:${pct(done.length, t.n)}%"></i></span><span class="muted small">${done.length}/${t.n} done</span></button>`; };
  const quick = () => { const qst = store.qstat(bid); const qs = allQs.filter((q) => lfMatch(b, q.lec)); const fresh = qs.filter((q) => !qst[q.id]?.a); const missed = qs.filter((q) => qst[q.id]?.wrongLast); const wk = weekNow ? qs.filter((q) => wkOf(q.lec) === weekNow) : [];
    return { fresh: { q: shuffle(fresh).slice(0, 20), t: '20 I have not done', d: `${fresh.length} left to try`, i: 'spark', k: '#7A5AA6' }, missed: { q: shuffle(missed).slice(0, 30), t: 'Missed last time', d: `${missed.length} to put right`, i: 'redo', k: '#B3423A' }, week: { q: shuffle(wk).slice(0, 20), t: `This week${weekNow ? ` (week ${weekNow})` : ''}`, d: `${wk.length} questions`, i: 'cal', k: '#3D7EA6' }, rand: { q: shuffle(qs).slice(0, 20), t: 'Random 20', d: lfOn() ? 'Any question in the filter' : 'Any lecture', i: 'shuffle', k: '#4A6650' } }; };
  const topStat = (list = topQs) => { const qst = store.qstat(bid); const done = list.filter((q) => qst[q.id]?.a); const missed = done.filter((q) => qst[q.id].wrongLast); return { done, missed, left: list.length - done.length }; };
  const TOPT = 'AI practice · Most likely';
  const topCard = () => { if (!topQs.length) return ''; const s = topStat();
    return html`<section class="section mlk"><div class="mlk-t"><span class="pill mlkp">${icon('target')} For the final</span><h2>Most likely ${topQs.length}</h2>
      <p>The AI questions closest to what past finals, midterms and the doctors' own hints point to, most asked first.</p>
      <span class="bar" role="img" aria-label="${s.done.length} of ${topQs.length} done"><i style="width:${pct(s.done.length, topQs.length)}%"></i></span><span class="muted small">${s.done.length} of ${topQs.length} done${s.missed.length ? ` · ${s.missed.length} to put right` : ''}</span></div>
      <div class="mlk-b"><button class="btn primary" data-top="go">${icon('play')} ${!s.done.length ? 'Start' : s.left ? 'Continue' : 'Go through again'}</button><a class="btn" href="#/aiq/top">${icon('eye')} See the set</a></div></section>`; };
  function topPage() {
    const s = topStat(); const right = s.done.length - s.missed.length; const wks = weeks.map((w) => [w, topQs.filter((q) => wkOf(q.lec) === w)]).filter(([, l]) => l.length);
    const have = new Set(qs.map((q) => q.lec)); const later = b.lectures.filter((l) => l.week && !have.has(l.code) && ![...have].some((c) => c.split(' + ').includes(l.code))).sort((x, y) => x.code.localeCompare(y.code));
    mount(el, html`<header class="phead"><p style="margin:0"><a href="#/aiq">AI practice questions</a></p><h1>Most likely ${topQs.length}</h1>
      <p class="muted" style="max-width:72ch">Picked from the ${allQs.length} AI questions by reading every past paper on the site beside them. A question is here when past finals or midterms asked the same or a very close point, or a doctor's hint named it. The more finals asked it, the higher it ranks, and the last three finals count a little more.</p></header>
      <div class="note aiq" role="note" style="margin-bottom:16px"><b>✦ A prediction, not a promise.</b> These are AI-written questions, not past exam questions, and the final can ask anything from the block.${later.length ? html` No AI questions yet for ${later.map((l) => l.code).join(', ')}, so those lectures are not in this set. Study them from their past papers.` : ''} PBL, PPD and CDT are not in it: use the <a href="#/practice">question bank</a> and the slides for those.</div>
      <div class="pqstats"><div><b>${s.done.length}</b><span>of ${topQs.length} done</span></div><div><b>${s.done.length ? Math.round(right / s.done.length * 100) + '%' : '–'}</b><span>right last time</span></div><div><b>${s.missed.length}</b><span>to put right</span></div></div>
      <div class="row mlk-row"><button class="btn primary" data-top="go">${icon('play')} ${!s.done.length ? 'Start from number 1' : s.left ? `Continue · ${s.left} left` : 'Go through again'}</button>${s.missed.length ? html`<button class="btn" data-top="missed">${icon('redo')} Missed (${s.missed.length})</button>` : ''}<button class="btn" data-top="rand">${icon('shuffle')} Random 20</button></div>
      <h2 class="section">By week</h2>
      ${wks.map(([w, l]) => { const d = topStat(l); return html`<div class="pqweek" data-fold="${w}"><div class="spread"><h3>${w === 'other' ? 'EBM' : `Week ${w}`} <span class="muted small" style="font-weight:500">${d.done.length}/${l.length} done</span></h3><button class="btn sm" data-topw="${w}">${icon('play')} Practise ${l.length}</button></div>
        <ol class="mlkl">${l.map((q) => { const x = store.qstat(bid)[q.id]; return html`<li><button data-topq="${q.id}"><span class="mlkr">${q.top.r}</span><span class="mlks">${q.stem}<small><b>${q.lec}</b> · ${topWhy(q.top)}</small></span>${x?.a ? html`<span class="pill ${x.wrongLast ? 'bad' : 'ok'}">${x.wrongLast ? 'missed' : '✓ done'}</span>` : ''}</button></li>`; })}</ol></div>`; })}`);
    foldSections(el, { key: 'aiqtop', open: wks[0]?.[0] });
  }
  const home = () => (onTop && topQs.length ? topPage() : setup());
  function startTop(k) {
    const s = topStat(); if (k === 'go') { const { qs: list, at } = continueOrder(bid, topQs); return startList(list, TOPT, at); }
    if (k === 'missed') return startList(s.missed, `${TOPT}, missed`);
    startList(shuffle(topQs).slice(0, 20), `${TOPT}, random 20`);
  }
  let stop = null; let bypass = false; // a lecture opened by link shows all its questions, whatever the filter

  function pool() {
    const qst = store.qstat(bid);
    let p = qs.filter((q) => (!cfg.sel.length || cfg.sel.includes(q.lec)) && (bypass || lfMatch(b, q.lec)));
    if (cfg.filter === 'new') p = p.filter((q) => !qst[q.id]?.a);
    if (cfg.filter === 'missed') p = p.filter((q) => qst[q.id]?.wrongLast);
    if (cfg.filter === 'top') p = p.filter((q) => q.top);
    if (cfg.filter === 'star') p = p.filter((q) => qst[q.id]?.star);
    return p;
  }
  function setup() {
    if (!qs.length) { mount(el, html`<h1>AI practice questions</h1>${emptyState('Not here yet', 'The AI practice questions are being added. Check again soon.')}`); return; }
    const qst = store.qstat(bid); const p = pool();
    mount(el, html`<header class="phead"><h1>AI practice questions</h1>
      <p class="muted" style="max-width:72ch">${qs.length} new questions from ${tps.length} lectures, written in the style of our doctors' questions. Each answer has its explanation, the slide number, and the picture of that slide.</p></header>
      ${contStrip(bid)}
      ${topCard()}
      <div class="note aiq" role="note" style="margin-bottom:16px"><b>✦ Please read: AI-written questions.</b> ${AI_DISCLAIMER}</div>
      ${(() => { const answered = qs.filter((q) => qst[q.id]?.a); const right = answered.filter((q) => !qst[q.id].wrongLast).length; return html`<div class="pqstats"><div><b>${answered.length}</b><span>of ${qs.length} done</span></div><div><b>${answered.length ? Math.round(right / answered.length * 100) + '%' : '–'}</b><span>right last time</span></div><div><b>${tps.length}</b><span>lectures covered</span></div><a href="#/mistakes"><b>${icon('redo')}</b><span>My mistakes</span></a></div>`; })()}
      <section class="section"><h2>Start quickly${lfOn() ? html` <span class="muted small" style="font-weight:500">· ${lfText(b)}</span>` : ''}</h2><div class="fcquick">${Object.entries(quick()).filter(([, v]) => v.q.length).map(([k, v]) => html`<button class="fcq" data-quick="${k}" style="--k:${v.k}">${icon(v.i)}<b>${v.t}</b><span>${v.d}</span></button>`)}</div></section>
      <section class="card section stack">
        <div class="spread"><h2 style="margin:0">Or build your own · 1 · Lectures</h2><div class="row"><input class="pqfind" type="search" placeholder="Find a lecture" value="${find}" aria-label="Find a lecture"><button class="btn sm" data-none>Clear</button></div></div>
        <div id="lfbar"></div>
        ${weeks.map((w) => { const ts = tps.filter((t) => wkOf(t.code) === w); const all = ts.every((t) => cfg.sel.includes(t.code));
          return html`<div class="pqweek" data-lfsec data-fold="${w}"><div class="spread"><h3>${w === 'other' ? 'EBM, CDT, PPD' : `Week ${w}`}${w === weekNow ? html` <span class="pill info">this week</span>` : ''}</h3><button class="btn sm" data-wsel="${w}" aria-pressed="${all}">${all ? 'Unselect week' : 'Select week'}</button></div><div class="pqgrid">${ts.map((t) => card(t, qst))}</div></div>`; })}
        <h2 style="margin:8px 0 0">2 · Which questions</h2>
        <div class="chips">${[['all', 'All'], ...(topQs.length ? [['top', 'Most likely']] : []), ['new', 'Not done yet'], ['missed', 'Missed last time'], ['star', 'Starred']].map(([k, t]) => html`<button class="chip" data-f="${k}" aria-pressed="${cfg.filter === k}">${t}</button>`)}</div>
        <div class="row"><label class="field" style="max-width:180px">How many<select id="cnt">${[10, 20, 30, 50, 100, 0].map((n) => html`<option value="${n}" ${cfg.count === n ? 'selected' : ''}>${n || 'All'}</option>`)}</select></label>
          <label class="field" style="max-width:240px">Order<select id="ord"><option value="slide" ${cfg.order === 'slide' ? 'selected' : ''}>Lecture order (slide by slide)</option><option value="random" ${cfg.order === 'random' ? 'selected' : ''}>Shuffled</option></select></label></div>
      </section>
      <div class="pqbar"><span><b>${p.length}</b> questions match <span class="muted small">· ${cfg.sel.length ? `${cfg.sel.length} lecture${cfg.sel.length > 1 ? 's' : ''}` : lfOn() ? 'all shown lectures' : 'all lectures'}${lfOn() ? ` · ${lfText(b)}` : ''}</span></span><button class="btn primary" data-start ${p.length ? '' : 'disabled'}>${icon('play')} Start<span class="pqlong"> tutor mode</span></button></div>`);
    lfMount(el.querySelector('#lfbar'), b, tps.map((t) => t.code), () => setup());
    foldSections(el, { key: 'aiq', open: weekNow });
    filt();
  }
  function filt() { for (const c of el.querySelectorAll('.pqcard')) c.hidden = !!find && !c.dataset.k.includes(find); for (const w of el.querySelectorAll('.pqweek')) w.hidden = ![...w.querySelectorAll('.pqcard')].some((c) => !c.hidden); el.classList.toggle('fold-all', !!find); lfApply(el, b); }
  function startList(list, title, goTo) { const box = document.createElement('div'); el.replaceChildren(box); stop?.(); stop = runQuiz(box, { bid, qs: list, mode: 'tutor', title, goTo, onExit: () => { stop?.(); stop = null; home(); }, onRetry: (w) => startList(w, 'Retry missed questions') }); }
  function start(carry = false) {
    if (!carry) store.set('aiq:cfg', { ...cfg, sel: pre ? saved.sel : cfg.sel });
    let p = pool(); let at = 0;
    p = cfg.order === 'random' && !carry ? shuffle(p) : [...p].sort((x, y) => ord(x.lec) - ord(y.lec) || (x.src?.s || 0) - (y.src?.s || 0));
    if (cfg.count) p = p.slice(0, cfg.count);
    // one lecture opened from a link (Teach me, the study plan): slide order, carrying on at the first question not done
    if (carry) ({ qs: p, at } = continueOrder(bid, p));
    const box = document.createElement('div'); el.replaceChildren(box);
    stop?.();
    stop = runQuiz(box, { bid, qs: p, mode: 'tutor', title: cfg.sel.length === 1 ? `AI practice · ${tps.find((t) => t.code === cfg.sel[0])?.title || ''}` : `AI practice · ${p.length} questions`, startAt: at, onExit: () => { stop?.(); stop = null; setup(); }, onRetry: (w) => { const box2 = document.createElement('div'); el.replaceChildren(box2); stop?.(); stop = runQuiz(box2, { bid, qs: w, mode: 'tutor', title: 'AI practice · retry', onExit: () => { stop?.(); stop = null; setup(); } }); } });
  }
  home();
  on(el, 'click', '[data-top]', (e, t) => startTop(t.dataset.top));
  on(el, 'click', '[data-topw]', (e, t) => { const l = topQs.filter((q) => String(wkOf(q.lec)) === t.dataset.topw); const o = continueOrder(bid, l); startList(o.qs, `${TOPT}, ${t.dataset.topw === 'other' ? 'EBM' : `week ${t.dataset.topw}`}`, o.at); });
  on(el, 'click', '[data-topq]', (e, t) => startList(topQs, TOPT, topQs.findIndex((q) => q.id === t.dataset.topq)));
  on(el, 'click', '[data-t]', (e, t) => { const c = t.dataset.t; cfg.sel = cfg.sel.includes(c) ? cfg.sel.filter((x) => x !== c) : [...cfg.sel, c]; setup(); });
  on(el, 'click', '[data-all]', () => { cfg.sel = tps.map((t) => t.code); setup(); });
  on(el, 'click', '[data-wsel]', (e, t) => { const w = t.dataset.wsel; const cs = tps.filter((x) => String(wkOf(x.code)) === w).map((x) => x.code); const all = cs.every((c) => cfg.sel.includes(c)); cfg.sel = all ? cfg.sel.filter((c) => !cs.includes(c)) : [...new Set([...cfg.sel, ...cs])]; setup(); });
  on(el, 'click', '[data-quick]', (e, t) => { const v = quick()[t.dataset.quick]; if (v?.q.length) startList(v.q, `AI practice · ${v.t}`); });
  el.addEventListener('input', (e) => { if (e.target.classList.contains('pqfind')) { find = e.target.value.trim().toLowerCase(); filt(); } });
  on(el, 'click', '[data-none]', () => { cfg.sel = []; setup(); });
  on(el, 'click', '[data-f]', (e, t) => { cfg.filter = t.dataset.f; setup(); });
  el.addEventListener('change', (e) => {
    if (e.target.id === 'cnt') cfg.count = +e.target.value;
    if (e.target.id === 'ord') cfg.order = e.target.value;
  });
  on(el, 'click', '[data-start]', () => start());
  if (pre && qs.some((q) => q.lec === pre)) { const keep = { count: cfg.count, filter: cfg.filter }; cfg.count = 0; cfg.filter = 'all'; bypass = true; start(true); bypass = false; Object.assign(cfg, keep); }
  return () => stop?.();
}
