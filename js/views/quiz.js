// The quiz engine used by the question bank (tutor mode) and the exam simulator (timed).
import * as store from '../store.js';
import * as cont from '../cont.js';
import { html, rich, mount, icon, on, toast, confirmBox, fmtTime, pct, shareOrCopy, download, debounce, $, esc, raw } from '../ui.js';
import { flagPills, tierOf, qFoot, reportMistake } from './common.js';
import { hydrate, imgURL, data, aiUsable } from '../data.js';
import { openViewer } from './viewer.js';

const letter = (q) => (q.short ? null : q.key[0]);
const keyNote = (q) => (q.short ? '' : q.key.slice(1).replace(/^[\s—-]+/, '').trim());

/**
 * opts: { bid, qs, mode: 'tutor'|'exam', seconds, title, weightPerQ, examName, onExit }
 * Returns a cleanup function (stops the timer).
 */
export function runQuiz(el, opts) {
  const { bid, qs, mode } = opts;
  const st = { i: 0, ans: {}, flags: new Set(), struck: {}, revealed: {}, start: Date.now(), spent0: 0, done: false, left: opts.seconds || 0, tq: {}, chg: {}, first: {}, conf: {}, enter: Date.now() };
  const askConf = store.settings().conf !== false && !opts.noConf;
  const saved = mode === 'exam' ? store.get('exam:active', null) : null;
  if (mode === 'tutor') { const fl = store.flagged(bid); for (const q of qs) if (fl[q.id]) st.flags.add(q.id); } // flags kept from before
  if (saved && saved.sig === opts.sig) { Object.assign(st, { i: Math.min(saved.i || 0, qs.length - 1), ans: saved.ans || {}, flags: new Set(saved.flags || []), left: saved.left, spent0: saved.spent || 0, tq: saved.tq || {}, chg: saved.chg || {}, first: saved.first || {}, conf: saved.conf || {} }); }
  // Tutor sets are remembered for "Continue" (cont.js): the same list opened again, from any page, resumes where it was
  // left with its answers. opts.startAt opens a fresh set further in (a lecture carried on from its first question not done).
  const track = mode === 'tutor' && !opts.review && opts.cont !== false && qs.length > 0;
  const sig = track ? cont.sigOf(qs.map((q) => q.id)) : null;
  const from = opts.from || location.hash; const fromT = opts.fromT || document.querySelector('#ptitle')?.textContent || '';
  let kept = false;
  if (track) {
    const c = cont.quiz(bid);
    if (c && c.sig === sig) { st.i = Math.max(0, Math.min(qs.length - 1, c.i || 0)); st.ans = c.ans && typeof c.ans === 'object' ? { ...c.ans } : {}; kept = true; }
    else if (opts.startAt > 0) st.i = Math.min(qs.length - 1, opts.startAt);
    if (opts.goTo >= 0) st.i = Math.min(qs.length - 1, opts.goTo); // a question picked by hand: open that one, keep the answers
  }
  const saveCont = () => { if (!track || st.done) return; if (!kept && !Object.keys(st.ans).length) return; kept = true; cont.saveQuiz(bid, { sig, ids: qs.map((q) => q.id), i: st.i, ans: st.ans, title: opts.title || '', from, fromT }); };
  if (opts.review) { const v = opts.review; Object.assign(st, { ans: v.ans || {}, flags: new Set(v.flags || []), tq: v.tq || {}, chg: v.chg || {}, first: v.first || {}, conf: v.conf || {}, done: true }); }
  let timer = null; const warned = new Set();
  // Which part of the paper a question is in (the full final has the written paper, then the theme MCQs).
  const partOf = (i) => (opts.parts || []).find((p) => i >= p.from && i <= p.to) || null;
  // Pace: at 2 min per question, how far along you should be by now, against how many you have answered.
  const paceInfo = () => {
    if (!opts.seconds) return null; const used = opts.seconds - st.left; if (used < 240) return { cls: '', t: 'Pace: just started' };
    const should = Math.min(qs.length, Math.floor(used / (opts.seconds / qs.length))); const done = Object.keys(st.ans).length; const d = done - should;
    return d >= -1 ? { cls: 'ok', t: d >= 3 ? `Pace: ${d} ahead` : 'Pace: on time' } : { cls: d <= -5 ? 'bad' : 'warn', t: `Pace: ${-d} behind` };
  };
  // Time actually spent on this set, across leaving and resuming.
  const spent = () => st.spent0 + (Date.now() - st.start) / 1000;
  const persist = () => { saveCont(); if (mode === 'exam' && !st.done) store.set('exam:active', { ...store.get('exam:active', {}), sig: opts.sig, i: st.i, ans: st.ans, flags: [...st.flags], left: st.left, spent: spent(), title: opts.title, at: Date.now(), tq: st.tq, chg: st.chg, first: st.first, conf: st.conf }); };
  // time on each question: counted while it is on screen
  const clock = () => { const q = qs[st.i]; if (q) st.tq[q.id] = (st.tq[q.id] || 0) + (Date.now() - st.enter) / 1000; st.enter = Date.now(); };
  const CONF = [['sure', 'Sure'], ['unsure', 'Not sure'], ['guess', 'Guessing']];
  function logOne(q, ok) {
    const c = st.conf[q.id] || null;
    import('../batch.js').then((m) => m.sendAnswer(bid, q.id, !!ok)).catch(() => {});
    store.logAnswer(bid, { q: q.id, ok: !!ok, conf: c, neg: store.isNegative(q.stem), chg: (st.chg[q.id] || 0) > 0, secs: Math.round(st.tq[q.id] || 0), lec: q.lec });
    if (c) store.update(`conf:${bid}`, {}, (m) => { m = m && typeof m === 'object' ? m : {}; const x = m[c] || { a: 0, c: 0 }; x.a++; if (ok) x.c++; m[c] = x; return m; });
  }
  // Tutor mode marks only what you answered; an exam counts every question, like the real paper.
  const counted = (q) => (mode === 'exam' ? !q.short || st.ans[q.id] != null : st.ans[q.id] != null);
  const missed = (q) => !q.short && counted(q) && st.ans[q.id] !== letter(q);

  function tick() {
    st.left--; const t = $('#tm', el);
    if (t) { t.textContent = tfmt(st.left); t.classList.toggle('low', st.left < 300); }
    const t2 = $('#tm2', el); if (t2) t2.textContent = fmtTime(st.left);
    st.alarms?.forEach((x, k) => { const a2 = $('#al' + k, el); if (a2) a2.textContent = fmtTime(st.left - x); });
    if (st.alarms?.includes(st.left)) { st.alarms = st.alarms.filter((x) => x !== st.left); ring(); toast('⏰ Alarm: ' + fmtTime(st.left) + ' left', 6000); if (hallOn() && st.panel === 'tools') draw(); }
    if (st.left % 10 === 0) { const pe = $('#pace', el); const pi = paceInfo(); if (pe && pi) { pe.textContent = pi.t; pe.className = (hallOn() ? '' : 'pill ') + 'pace ' + pi.cls; } }
    for (const m of [30, 10, 5, 1]) if (st.left === m * 60 && opts.seconds > m * 120 && !warned.has(m)) { warned.add(m); const un = qs.filter((q) => !q.short && st.ans[q.id] == null).length; toast(`${m} minute${m > 1 ? 's' : ''} left${un ? ` · ${un} not answered yet` : ''}`, 5000); }
    if (st.left % 15 === 0) persist();
    if (st.left <= 0) { toast('Time is up'); finish(); }
  }
  if (mode === 'exam' && opts.seconds) timer = setInterval(tick, 1000);

  function qView() {
    const q = qs[st.i]; const a = st.ans[q.id]; const showKey = mode === 'tutor' && (a != null || st.revealed[q.id]);
    const [tier, tc] = tierOf(q.n); const qsAll = store.qstat(bid); const qsS = qsAll[q.id];
    const nDone = Object.keys(st.ans).length; const nRight = mode === 'tutor' ? qs.filter((x) => st.ans[x.id] != null && (x.short ? st.ans[x.id] === '1' : st.ans[x.id] === letter(x))).length : 0;
    return html`
    <div class="qprog" aria-hidden="true"><i style="width:${pct(nDone, qs.length)}%"></i></div>
    <div class="spread qhead">
      <div class="row"><b>Question ${st.i + 1} of ${qs.length}</b>${mode === 'tutor' && nDone ? html`<span class="pill ${nRight / nDone >= 0.7 ? 'ok' : nRight / nDone >= 0.5 ? 'warn' : 'bad'}" title="Right answers so far in this set">${nRight}/${nDone} right</span>` : ''}${partOf(st.i) ? html`<span class="pill block">${partOf(st.i).name}</span>` : ''}${mode === 'exam' && opts.seconds ? html`<span class="pill" aria-label="Time left">${icon('clock')} <span class="timer" id="tm">${fmtTime(st.left)}</span></span>${paceHTML()}` : ''}</div>
      <div class="row"><button class="btn sm ${st.flags.has(q.id) ? 'primary' : ''}" data-flag aria-pressed="${st.flags.has(q.id)}" title="Flag (F)" aria-label="Flag this question">${icon('flag')}<span class="qhl">${st.flags.has(q.id) ? 'Flagged' : 'Flag'}</span></button>
        <button class="btn sm" data-star aria-pressed="${!!qsS?.star}" title="Save to my starred list" aria-label="Star this question">${icon('star')}<span class="qhl">${qsS?.star ? 'Starred' : 'Star'}</span></button>
        ${mode === 'exam' ? html`<button class="btn sm primary" data-submit>Submit</button>` : html`<button class="btn sm" data-exit>Finish</button>`}</div>
    </div>
    <article class="card" aria-live="polite">
      <div class="meta"><span class="pill block">${q.lec}</span>${mode === 'tutor' && !q.ai && !q.tn && !q.pq ? html`<span class="pill ${tc}" title="How many past papers asked it">${tier}</span>` : ''}${q.pq ? html`<span class="pill" title="Written by the students who presented this session">Student-made</span>` : ''}${mode === 'tutor' ? flagPills(q) : ''}${mode === 'tutor' && a == null && qsS?.a ? html`<span class="pill ${qsS.wrongLast ? 'bad' : 'ok'}" title="You answered it before, here or on another page">Done before · ${qsS.wrongLast ? 'missed' : 'right'} last time</span>` : ''}</div>
      <p class="muted small" style="margin:0 0 6px">${q.lecture}</p>
      ${q.imgs?.length ? html`<div class="qimgs">${q.imgs.map((n, k) => html`<button class="qimg" data-zoom="${k}" aria-label="Enlarge picture ${k + 1}"><img data-img="${n}" alt="Station picture ${k + 1}"></button>`)}</div>` : ''}
      <div class="q" id="qstem">${q.stem}</div>
      ${q.short ? html`<div class="note">Short-answer question (the bank kept no options). Think of your answer, then reveal it.</div>
        ${showKey ? html`<div class="note ok" style="margin-top:10px"><b>Answer:</b> ${q.key}</div><div class="row" style="margin-top:10px"><button class="btn sm" data-self="1">${icon('check')} I got it</button><button class="btn sm" data-self="0">${icon('x')} I missed it</button></div>` : html`<button class="btn primary" style="margin-top:10px" data-reveal>Reveal answer</button>`}`
      : html`${askConf && !(mode === 'tutor' && a != null) ? html`<div class="confrow" role="group" aria-label="How sure are you?"><span class="small muted">How sure?</span>${CONF.map(([k, t]) => html`<button class="chip ${st.conf[q.id] === k ? 'on' : ''}" data-conf="${k}" aria-pressed="${st.conf[q.id] === k}">${t}</button>`)}</div>` : ''}<div class="opts" role="group" aria-labelledby="qstem">${q.ch.map(([l, t]) => {
        let cls = ''; if (showKey) { if (l === letter(q)) cls = 'right'; else if (a === l) cls = 'wrong'; }
        if (st.struck[q.id + l]) cls += ' struck';
        return html`<button class="opt ${cls}" data-opt="${l}" aria-pressed="${a === l}" ${mode === 'tutor' && a != null ? 'disabled' : ''}><span class="l">${l}</span><span class="t">${t}</span><span class="small muted" data-strike="${l}" role="button" aria-label="Cross out ${l}" title="Cross out" style="padding:6px">${icon('x')}</span></button>`;
      })}</div>`}
      ${showKey ? html`<div class="why note ${q.short || a === letter(q) ? 'ok' : 'bad'}">${q.short ? '' : html`<b>${a === letter(q) ? 'Correct.' : `Answer: ${letter(q)}.`}</b> `}${keyNote(q) ? html`<span class="pill bad">${keyNote(q)}</span> ` : ''}${rich(q.why || '')}${!q.short && a != null && a !== letter(q) ? (q.wrong?.[a] ? html`<div class="qpick"><b>${a}.</b> ${rich(q.wrong[a])}</div>` : html`<div class="qpick" data-picked="${q.id}" hidden></div>`) : ''}<div class="muted small" style="margin-top:6px">${q.papers.join(' · ')}</div></div>
      <details class="qnote" ${store.qnotes(bid)[q.id] ? 'open' : ''}><summary class="small">${icon('pen')} My note on this question <span class="muted" data-qsaved></span></summary><label class="field small"><span class="sr">My note on this question</span><textarea data-qnote="${q.id}" maxlength="1500" rows="2" placeholder="Why I missed it, a memory trick, what the doctor said… Saved on this device.">${store.qnotes(bid)[q.id] || ''}</textarea></label></details>${qFoot(q)}` : ''}
    </article>
    <div class="spread qbar"><button class="btn" data-prev ${st.i === 0 ? 'disabled' : ''} aria-label="Previous question">${icon('left')}<span class="qhl">Previous</span></button>${mode === 'tutor' && a == null && !q.short && !showKey ? html`<button class="btn ghost" data-reveal>${icon('eye')} Show answer</button>` : mode === 'tutor' && showKey && aiUsable() ? html`<button class="btn ghost" data-askai>${icon('spark')} Ask AI why</button>` : html`<span class="muted small qkeys">Keys: A–E answer · ← → move · F flag</span>`}<button class="btn primary" data-next>${st.i === qs.length - 1 ? (mode === 'exam' ? 'Review & submit' : 'Finish') : 'Next'} ${icon('right')}</button></div>
    <details class="card" style="margin-top:14px" ${qs.length <= 60 ? 'open' : ''}><summary><b>All questions</b> · ${Object.keys(st.ans).length} answered · ${st.flags.size} flagged</summary>
      <div class="qnav" style="margin-top:10px">${qs.map((x, k) => {
        let c = ''; if (st.ans[x.id] != null) c = mode === 'tutor' && !x.short ? (st.ans[x.id] === letter(x) ? 'right' : 'wrong') : 'ans'; else if (mode === 'tutor' && qsAll[x.id]?.a) c = 'before';
        return html`<button data-go="${k}" class="${c} ${st.flags.has(x.id) ? 'flag' : ''} ${k === st.i ? 'cur' : ''}" aria-label="Question ${k + 1}${st.ans[x.id] != null ? ', answered' : ''}${st.flags.has(x.id) ? ', flagged' : ''}">${k + 1}</button>`;
      })}</div></details>`;
  }
  const hallOn = () => !!opts.hall && mode === 'exam' && !st.done;
  // Exam-hall look: laid out like a computer-based exam screen: a dark top bar with
  // the student, the exam and the clock, Exam controls and a Tool kit; the question list down the left with a filter;
  // grey answer rows with an eye to cross a choice out; a colour highlighter; timers and alarms, an overview and notes
  // in the tool kit; Previous / Next in the bottom bar. No colours for right or wrong until submitted.
  const hms = (x) => { x = Math.max(0, Math.round(x)); return [Math.floor(x / 3600), Math.floor((x % 3600) / 60), x % 60].map((n) => String(n).padStart(2, '0')).join(':'); };
  const tfmt = (x) => (hallOn() ? hms(x) : fmtTime(x));
  const SVG = (d) => raw(`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`);
  const I = {
    timer: SVG('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M10 2h4M12 2v3"/>'),
    alarm: SVG('<circle cx="12" cy="13" r="7"/><path d="M12 10v3l2 2M5 3 2 6M19 3l3 3"/>'),
    wrench: SVG('<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" fill="currentColor"/>'),
    grid: SVG('<path d="M5 5h2v2H5zM11 5h2v2h-2zM17 5h2v2h-2zM5 11h2v2H5zM11 11h2v2h-2zM17 11h2v2h-2zM5 17h2v2H5zM11 17h2v2h-2zM17 17h2v2h-2z" fill="currentColor"/>'),
    lines: SVG('<path d="M4 6h16M4 10h16M4 14h16M4 18h12"/>'),
    eye: SVG('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3" fill="currentColor"/>'),
    eyeOff: SVG('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path d="M3 3l18 18"/>'),
    flag: SVG('<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>'),
    plus: SVG('<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>'),
    dots: SVG('<circle cx="12" cy="5" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="19" r="1.6" fill="currentColor"/>'),
  };
  if (st.panel === undefined) st.panel = innerWidth >= 1100 ? 'tools' : null;
  st.alarms ||= [];
  const navShow = (x) => { const f = st.filt || 'all'; return f === 'all' || (f === 'un' ? st.ans[x.id] == null : f === 'ans' ? st.ans[x.id] != null : st.flags.has(x.id)); };
  function hallTop() {
    const a = store.get('sync:acct', null) || {}; const nm = String(a.name || store.settings().name || 'Student').toUpperCase();
    return html`<header class="hall-top"><div class="xm-id">${a.badge ? html`<span class="xm-badge">${a.badge}</span>` : ''}<b>${nm}</b><span class="xm-title">${String(opts.title).toUpperCase()}</span></div>
      ${opts.seconds ? html`<button class="xm-timer" data-hidet title="${st.hideT ? 'Show the time' : 'Hide the time'}">${I.timer}${st.hideT ? html`<span>Show time</span>` : html`<span class="timer" id="tm">${hms(st.left)}</span>`}</button>` : ''}
      <div class="xm-ctrl"><button class="xm-ctrlb" data-ctrl aria-expanded="${!!st.ctrl}" aria-haspopup="menu">EXAM CONTROLS <span aria-hidden="true">▾</span></button>
        ${st.ctrl ? html`<div class="xm-menu" role="menu"><button role="menuitem" data-xc="review">Review all questions</button><button role="menuitem" data-xc="flag">${st.flags.has(qs[st.i].id) ? 'Remove flag from this question' : 'Flag this question'}</button>${opts.seconds ? html`<button role="menuitem" data-xc="time">${st.hideT ? 'Show time' : 'Hide time'}</button>` : ''}<button role="menuitem" data-xc="leave">Save and leave (resume later)</button><button role="menuitem" class="xm-sub" data-submit>Submit exam</button></div>` : ''}</div>
      <button class="xm-kit" data-kit aria-pressed="${!!st.panel}">TOOL KIT ${I.dots}</button></header>`;
  }
  function hallView() {
    const q = qs[st.i]; const a = st.ans[q.id]; const L = q.ch.map((c) => c[0]); const P = st.panel; const pt = partOf(st.i);
    const pi = paceInfo();
    return html`${hallTop()}
      <div class="hall-body ${P ? 'kit' : ''}">
      <nav class="hall-nav" aria-label="Questions"><div class="xm-filter"><button data-filt aria-expanded="${!!st.filtOpen}">FILTER <span aria-hidden="true">${st.filtOpen ? '‹' : '›'}</span></button>
        ${st.filtOpen ? html`<div class="xm-fmenu" role="group" aria-label="Show">${[['all', 'All questions'], ['un', 'Not answered'], ['ans', 'Answered'], ['flag', 'Flagged']].map(([k, t]) => html`<button data-filtv="${k}" aria-pressed="${(st.filt || 'all') === k}">${t}</button>`)}</div>` : ''}</div>
        <div class="xm-nums">${qs.map((x, k) => html`${partOf(k)?.from === k && opts.parts?.length > 1 ? html`<span class="hall-part">${partOf(k).name}</span>` : ''}${navShow(x) || k === st.i ? html`<button data-go="${k}" class="${k === st.i ? 'cur' : ''} ${st.ans[x.id] != null ? 'done' : ''}" aria-current="${k === st.i}" aria-label="Question ${k + 1}${st.ans[x.id] != null ? ', answered' : ''}${st.flags.has(x.id) ? ', flagged' : ''}"><span class="n">${k + 1}</span>${st.flags.has(x.id) ? html`<i class="xm-f">${I.flag}</i>` : ''}</button>` : ''}`)}</div></nav>
      <main class="hall-q">
        <div class="xm-qhead"><span class="xm-qn">Question ${st.i + 1}${pt ? html` · ${pt.name}` : ''}</span><button class="xm-flagb" data-flag aria-pressed="${st.flags.has(q.id)}" title="Flag for review (F)">${I.flag} ${st.flags.has(q.id) ? 'Flagged' : 'Flag'}</button></div>
        ${q.imgs?.length ? html`<div class="qimgs">${q.imgs.map((n, k) => html`<button class="qimg" data-zoom="${k}" aria-label="Enlarge picture ${k + 1}"><img data-img="${n}" alt="Picture ${k + 1}"></button>`)}</div>` : ''}
        <div class="q hall-stem" id="qstem">${st.hlStem?.[q.id] ? raw(st.hlStem[q.id]) : q.stem}</div>
        <div class="xm-anslab">Answers ${L[0]} - ${L[L.length - 1]}</div>
        <div class="hall-opts" role="radiogroup" aria-labelledby="qstem">${q.ch.map(([l, t]) => html`<div class="xm-row ${a === l ? 'sel' : ''} ${st.struck[q.id + l] ? 'struck' : ''}"><button class="hall-opt" role="radio" data-opt="${l}" aria-checked="${a === l}"><span class="l">${l}</span><span class="t">${t}</span></button><button class="xm-eye" data-strike="${l}" aria-pressed="${!!st.struck[q.id + l]}" aria-label="${st.struck[q.id + l] ? 'Bring back' : 'Cross out'} choice ${l}" title="${st.struck[q.id + l] ? 'Bring this choice back' : 'Cross out this choice'}">${st.struck[q.id + l] ? I.eyeOff : I.eye}</button></div>`)}</div>
      </main>
      <button class="xm-tab" data-kit aria-label="${P ? 'Hide' : 'Show'} the tool kit">${P ? '›' : '‹'}</button>
      ${P ? html`<aside class="xm-panel" aria-label="Tool kit"><div class="xm-ptabs" role="tablist">${[['tools', I.wrench, 'Tools'], ['grid', I.grid, 'All questions'], ['notes', I.lines, 'Notes']].map(([k, ic, t]) => html`<button role="tab" data-pt="${k}" aria-selected="${P === k}" aria-label="${t}" title="${t}">${ic}</button>`)}</div>
        <div class="xm-pbody">${P === 'tools' ? html`<h4>TIMERS</h4>
          ${opts.seconds ? html`<div class="xm-line">${I.timer}<span><span id="tm2">${fmtTime(st.left)}</span> Time Remaining</span></div>` : html`<div class="xm-line">${I.timer}<span>Untimed</span></div>`}
          ${pi ? html`<div class="xm-line">${I.lines}<span id="pace" class="pace ${pi.cls}" title="At 2 minutes a question, how many you have answered against how many you should have by now">${pi.t}</span></div>` : ''}
          ${st.alarms.map((x, k) => html`<div class="xm-line">${I.alarm}<span id="al${k}">${fmtTime(st.left - x)}</span><button class="xm-x" data-alx="${k}" aria-label="Remove alarm">×</button></div>`)}
          ${opts.seconds ? (st.alForm ? html`<form class="xm-alf" data-alf><label>Alarm in <input type="number" name="m" min="1" max="${Math.max(1, Math.floor(st.left / 60))}" value="15" inputmode="numeric"> min</label><button class="btn sm primary">Set</button><button type="button" class="btn sm" data-alcancel>Cancel</button></form>` : html`<button class="xm-add" data-aladd>${I.plus} Add alarm</button>`) : ''}
          <h4>HIGHLIGHTER</h4><p class="xm-hint">Select words in the question, then pick a colour. White takes a highlight off.</p>
          <h4>EXAM</h4><p class="xm-hint">${qs.length} questions · ${Object.keys(st.ans).length} answered · ${st.flags.size} flagged${opts.seconds ? ` · 2 minutes per question` : ''}</p>`
        : P === 'grid' ? html`<h4>ALL QUESTIONS</h4><div class="qnav xm-grid">${qs.map((x, k) => html`<button data-go="${k}" class="${st.ans[x.id] != null ? 'ans' : ''} ${st.flags.has(x.id) ? 'flag' : ''} ${k === st.i ? 'cur' : ''}" aria-label="Question ${k + 1}">${k + 1}</button>`)}</div><p class="xm-hint"><i class="lg ans"></i> answered <i class="lg flag" style="margin-left:10px"></i> flagged</p>`
        : html`<h4>NOTES</h4><textarea data-padtxt rows="12" placeholder="Scratch notes. Not marked, gone when the exam ends.">${st.pad || ''}</textarea>`}</div></aside>` : ''}
      </div>
      <footer class="xm-foot"><span>${st.i + 1} OF ${qs.length} QUESTIONS</span><span class="xm-ver">${pt ? pt.name.toUpperCase() : 'B15 STUDY MOCK'}</span><span class="xm-grow"></span><button class="xm-prev" data-prev ${st.i === 0 ? 'disabled' : ''}>Previous</button><button class="xm-next" data-next>${st.i === qs.length - 1 ? 'Review' : 'Next'}</button></footer>`;
  }
  const paceHTML = () => { const p = paceInfo(); return p ? html`<span class="pill pace ${p.cls}" id="pace" title="At 2 minutes a question, how many you have answered against how many you should have by now">${p.t}</span>` : ''; };
  // The review screen before submitting, as computer-based exams have: every question with its state, jump to any.
  function reviewView() {
    const f = st.rvF || 'all'; const un = qs.filter((q) => !q.short && st.ans[q.id] == null).length;
    const show = (x) => f === 'all' || (f === 'un' ? st.ans[x.id] == null : f === 'flag' ? st.flags.has(x.id) : f === 'unsure' ? st.conf[x.id] && st.conf[x.id] !== 'sure' : true);
    return html`<div class="card exrev"><div class="spread"><h1 style="font-size:1.4rem;margin:0">Review before you submit</h1>${opts.seconds && !hallOn() ? html`<span class="pill">${icon('clock')} <span class="timer" id="tm">${fmtTime(st.left)}</span></span>` : ''}</div>
      <p class="muted" style="margin:6px 0 14px">${qs.length - un} of ${qs.length} answered · ${un} not answered · ${st.flags.size} flagged. Tap a number to go back to it.${opts.seconds ? ' The clock keeps running.' : ''}</p>
      <div class="seg" role="group" aria-label="Show"><button data-rvf="all" aria-pressed="${f === 'all'}">All</button><button data-rvf="un" aria-pressed="${f === 'un'}">Not answered (${un})</button><button data-rvf="flag" aria-pressed="${f === 'flag'}">Flagged (${st.flags.size})</button>${Object.keys(st.conf).length ? html`<button data-rvf="unsure" aria-pressed="${f === 'unsure'}">Not sure / guessing</button>` : ''}</div>
      ${(opts.parts?.length ? opts.parts : [{ from: 0, to: qs.length - 1, name: '' }]).map((p) => { const ks = qs.map((x, k) => k).filter((k) => k >= p.from && k <= p.to && show(qs[k])); return ks.length ? html`${p.name ? html`<h3 style="margin:16px 0 8px">${p.name}</h3>` : ''}<div class="qnav exrev-g" style="margin-top:12px">${ks.map((k) => { const x = qs[k]; return html`<button data-rvgo="${k}" class="${st.ans[x.id] != null ? 'ans' : 'un'} ${st.flags.has(x.id) ? 'flag' : ''}" aria-label="Question ${k + 1}${st.ans[x.id] != null ? ', answered ' + st.ans[x.id] : ', not answered'}${st.flags.has(x.id) ? ', flagged' : ''}">${k + 1}<small>${st.ans[x.id] || '–'}</small></button>`; })}</div>` : ''; })}
      ${f !== 'all' && !qs.some(show) ? html`<p class="muted">Nothing here.</p>` : ''}
      <div class="row small muted" style="margin-top:14px;gap:14px"><span><i class="lg ans"></i> answered</span><span><i class="lg un"></i> not answered</span><span><i class="lg flag"></i> flagged</span></div>
      <div class="spread" style="margin-top:18px"><button class="btn" data-rvback>${icon('left')} Back to the exam</button><button class="btn primary" data-rvsubmit>Submit the exam</button></div></div>`;
  }
  const setHallBody = (on2) => document.body.classList.toggle('in-hall', !!on2);
  const draw = () => {
    hidePal();
    if (st.reviewing && !st.done) { el.classList.toggle('hall', hallOn()); setHallBody(hallOn()); mount(el, hallOn() ? html`${hallTop()}<div class="xm-revwrap">${reviewView()}</div>` : reviewView()); return; }
    el.classList.toggle('hall', hallOn()); setHallBody(hallOn());
    mount(el, hallOn() ? hallView() : html`<h1 style="font-size:1.4rem">${opts.title}</h1>${qView()}`); hydrate(el);
    el.querySelector('.hall-nav .cur')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  };
  on(el, 'click', '[data-hidet]', () => { st.hideT = !st.hideT; draw(); });
  on(el, 'click', '[data-ctrl]', () => { st.ctrl = !st.ctrl; draw(); });
  on(el, 'click', '[data-xc]', (e, t) => {
    const k = t.dataset.xc; st.ctrl = false;
    if (k === 'review') return submit();
    if (k === 'flag') return el.querySelector('[data-flag]') ? (draw(), el.querySelector('[data-flag]').click()) : draw();
    if (k === 'time') { st.hideT = !st.hideT; return draw(); }
    if (k === 'leave') { persist(); toast('Saved. Resume it any time from the Exam simulator.'); if (opts.onLeave) opts.onLeave(); else location.hash = '#/home'; }
  });
  on(el, 'click', '[data-kit]', () => { st.panel = st.panel ? null : 'tools'; draw(); });
  on(el, 'click', '[data-pt]', (e, t) => { st.panel = t.dataset.pt; draw(); });
  on(el, 'click', '[data-filt]', () => { st.filtOpen = !st.filtOpen; draw(); });
  on(el, 'click', '[data-filtv]', (e, t) => { st.filt = t.dataset.filtv; st.filtOpen = false; draw(); });
  on(el, 'click', '[data-aladd]', () => { st.alForm = true; draw(); el.querySelector('[data-alf] input')?.focus(); });
  on(el, 'click', '[data-alcancel]', () => { st.alForm = false; draw(); });
  on(el, 'click', '[data-alx]', (e, t) => { st.alarms.splice(+t.dataset.alx, 1); draw(); });
  el.addEventListener('submit', (e) => {
    if (!e.target.matches?.('[data-alf]')) return; e.preventDefault();
    const m = Math.round(+e.target.m.value); if (!(m >= 1) || m * 60 >= st.left) { toast('Pick a time before the exam ends'); return; }
    st.alarms.push(st.left - m * 60); st.alarms.sort((x, y) => y - x); st.alForm = false; draw(); toast(`Alarm set for ${m} min from now`);
  });
  el.addEventListener('input', (e) => { if (e.target.matches?.('[data-padtxt]')) st.pad = e.target.value; });
  // close the menus on a click elsewhere
  el.addEventListener('pointerdown', (e) => {
    if (st.ctrl && !e.target.closest('.xm-ctrl')) { st.ctrl = false; el.querySelector('.xm-menu')?.remove(); el.querySelector('[data-ctrl]')?.setAttribute('aria-expanded', 'false'); }
    if (!e.target.closest('.xm-pal') && !e.target.closest('.hall-stem')) hidePal();
  });
  const ring = () => { try { const ac = new (window.AudioContext || window.webkitAudioContext)(); [0, 0.35, 0.7].forEach((d) => { const o = ac.createOscillator(); const g = ac.createGain(); o.frequency.value = 880; g.gain.value = 0.08; o.connect(g); g.connect(ac.destination); o.start(ac.currentTime + d); o.stop(ac.currentTime + d + 0.2); }); setTimeout(() => ac.close(), 1500); } catch { /* no sound */ } };
  // Colour highlighter: select words in the question, a palette opens above them; white takes highlights off.
  const COLS = [['#ff3b3b', 'Red'], ['#f5e03a', 'Yellow'], ['#35e035', 'Green'], ['#1ccdf5', 'Blue'], ['#ff2d87', 'Pink'], ['#ffffff', 'Remove highlight'], ['#cfcfcf', 'Grey']];
  let pal = null; let palT = null;
  function hidePal() { pal?.remove(); pal = null; palT = null; }
  function showPal(rect, target) {
    hidePal(); pal = document.createElement('div'); pal.className = 'xm-pal'; pal.setAttribute('role', 'toolbar'); pal.setAttribute('aria-label', 'Highlight colour');
    for (const [c, n] of COLS) { const b2 = document.createElement('button'); b2.dataset.hlc = c; b2.style.setProperty('--c', c); b2.setAttribute('aria-label', n); b2.title = n; pal.append(b2); }
    el.append(pal); const w = pal.offsetWidth; const x = Math.max(8, Math.min(innerWidth - w - 8, rect.left + rect.width / 2 - w / 2));
    pal.style.left = x + 'px'; pal.style.top = Math.max(8, rect.top - pal.offsetHeight - 12) + 'px'; palT = target;
  }
  const saveStem = () => { const stem = el.querySelector('.hall-stem'); if (stem) (st.hlStem ||= {})[qs[st.i].id] = stem.innerHTML; };
  el.addEventListener('pointerup', (e) => {
    if (!hallOn() || e.target.closest('.xm-pal')) return; const stem = el.querySelector('.hall-stem'); if (!stem) return;
    setTimeout(() => {
      const sel = getSelection();
      if (sel && !sel.isCollapsed && stem.contains(sel.anchorNode) && stem.contains(sel.focusNode)) { const r = sel.getRangeAt(0); showPal(r.getBoundingClientRect(), { range: r.cloneRange() }); return; }
      const m = e.target.closest?.('.hall-stem mark'); if (m) showPal(m.getBoundingClientRect(), { mark: m });
    }, 0);
  });
  el.addEventListener('click', (e) => {
    const b2 = e.target.closest?.('[data-hlc]'); if (!b2 || !palT) return; const c = b2.dataset.hlc; const stem = el.querySelector('.hall-stem');
    try {
      if (palT.mark) { if (c === '#ffffff') palT.mark.replaceWith(...palT.mark.childNodes); else palT.mark.style.setProperty('--hl', c); }
      else if (c === '#ffffff') { for (const m of [...stem.querySelectorAll('mark')]) if (palT.range.intersectsNode(m)) m.replaceWith(...m.childNodes); }
      else { const m = document.createElement('mark'); m.style.setProperty('--hl', c); m.appendChild(palT.range.extractContents()); palT.range.insertNode(m); }
      stem.normalize(); saveStem();
    } catch { /* a selection across tags */ }
    getSelection()?.removeAllRanges(); hidePal();
  });
  on(el, 'click', '[data-zoom]', (e, t) => { const q = qs[st.i]; openViewer(q.imgs.map((n) => ({ src: imgURL(n), cap: q.lecture })), { start: +t.dataset.zoom, title: q.lecture }); });

  function answer(l) {
    const q = qs[st.i]; if (st.done || q.short) return;
    if (mode === 'tutor' && st.ans[q.id] != null) return;
    if (st.ans[q.id] == null) st.first[q.id] = l; else if (st.ans[q.id] !== l) st.chg[q.id] = (st.chg[q.id] || 0) + 1;
    st.ans[q.id] = l;
    if (mode === 'tutor') { clock(); store.recordAnswer(bid, q.id, l === letter(q)); logOne(q, l === letter(q)); }
    persist(); draw();
    if (mode === 'tutor') { el.querySelector('.why')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); if (l !== letter(q)) pickedNote(q, l); }
  }
  // A wrong choice: what the lecture itself says about the choice you picked (explain.json), under the reason.
  async function pickedNote(q, l) {
    if (q.ai || q.tn || q.pq || q.wrong?.[l]) return;
    const o = (await data('explain').catch(() => null))?.[q.id]?.others?.[l]; const box = el.querySelector(`[data-picked="${CSS.escape(q.id)}"]`); if (!o?.x || !box) return;
    mount(box, html`<b>You picked ${l}. ${q.ch.find((c) => c[0] === l)?.[1] || ''}</b> <span class="muted small">· slide ${o.s}</span><br>${rich(o.x)}`); box.hidden = false;
    el.querySelector('.why')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  function move(d) { clock(); st.i = Math.max(0, Math.min(qs.length - 1, st.i + d)); persist(); draw(); window.scrollTo({ top: 0 }); const q = qs[st.i]; const a = st.ans[q.id]; if (mode === 'tutor' && a != null && !q.short && a !== letter(q)) pickedNote(q, a); }
  // Touch: swipe left for the next question, right for the one before (not in the exam hall, where text is selected).
  { let x0 = null; let y0 = 0; let t0 = 0;
    el.addEventListener('touchstart', (e) => { x0 = e.touches.length === 1 && !st.done && !hallOn() && !st.reviewing && !e.target.closest('.scroll, textarea, input, .slidepic, .qimgs, .qnav') ? e.touches[0].clientX : null; y0 = e.touches[0].clientY; t0 = Date.now(); }, { passive: true });
    el.addEventListener('touchend', (e) => { if (x0 == null || !e.target.closest('article.card')) return; const t = e.changedTouches[0]; const dx = t.clientX - x0; x0 = null; if (Date.now() - t0 > 700 || Math.abs(dx) < 80 || Math.abs(t.clientY - y0) > 45 || String(getSelection())) return; if (dx < 0 && st.i < qs.length - 1) move(1); else if (dx > 0 && st.i > 0) move(-1); }, { passive: true }); }

  async function finish() {
    if (st.done) return; clock(); st.done = true; el.classList.remove('hall'); setHallBody(false); hidePal(); clearInterval(timer); document.removeEventListener('keydown', key); if (mode === 'exam') store.del('exam:active');
    if (track) cont.clearQuiz(bid, sig);
    const scored = qs.filter(counted);
    if (!scored.length) return opts.onExit?.(); // nothing answered: nothing to mark or save
    let right = 0; const byLec = {};
    for (const q of scored) {
      const ok = q.short ? st.ans[q.id] === '1' : st.ans[q.id] === letter(q);
      if (ok) right++;
      if (mode === 'exam' && st.ans[q.id] != null) { store.recordAnswer(bid, q.id, ok); logOne(q, ok); }
      const b = byLec[q.lec] || (byLec[q.lec] = { lec: q.lec, title: q.lecture, n: 0, r: 0 }); b.n++; if (ok) b.r++;
    }
    // the deeper review: time per question, answers changed, how sure you were
    const mcqs = scored.filter((q) => !q.short && st.ans[q.id] != null);
    const chg = { wr: 0, rw: 0, ww: 0 }; for (const q of mcqs) if (st.chg[q.id] && st.first[q.id]) { const f = st.first[q.id] === letter(q), l2 = st.ans[q.id] === letter(q); if (!f && l2) chg.wr++; else if (f && !l2) chg.rw++; else if (!f && !l2) chg.ww++; }
    const cf = {}; for (const q of mcqs) { const c = st.conf[q.id]; if (!c) continue; const x = cf[c] || (cf[c] = { n: 0, r: 0 }); x.n++; if (st.ans[q.id] === letter(q)) x.r++; }
    const times = mcqs.map((q) => Math.round(st.tq[q.id] || 0));
    const review = { avg: times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : 0, slow: mcqs.filter((q) => (st.tq[q.id] || 0) > 120).length, chg, cf, neg: { n: mcqs.filter((q) => store.isNegative(q.stem)).length, r: mcqs.filter((q) => store.isNegative(q.stem) && st.ans[q.id] === letter(q)).length } };
    const res = { id: store.uid(), at: Date.now(), title: opts.title, mode, n: scored.length, right, secs: Math.round(spent()), weight: opts.weightPerQ || null, exam: opts.examName || null, byLec: Object.values(byLec), review };
    if (opts.parts?.length) res.parts = opts.parts.map((p) => { const ps = scored.filter((q) => { const k = qs.indexOf(q); return k >= p.from && k <= p.to; }); return { name: p.name, n: ps.length, r: ps.filter((q) => st.ans[q.id] === letter(q)).length, w: p.w ?? null, of: p.of ?? null }; });
    // the answers themselves, so the attempt can be opened and reviewed again later (kept for the newest exams only)
    if (opts.keepAnswers) res.qa = { ids: qs.map((q) => q.id), a: qs.map((q) => st.ans[q.id] || ''), t: qs.map((q) => Math.round(st.tq[q.id] || 0)), f: qs.map((q, k) => (st.flags.has(q.id) ? k : -1)).filter((k) => k >= 0), c: qs.map((q) => (st.conf[q.id] || ' ')[0]).join(''), fa: qs.map((q) => (st.chg[q.id] ? st.first[q.id] || '' : '')), parts: opts.parts || null };
    store.addResult(bid, res);
    if (opts.onFinish) { opts.onFinish(res, { ...st.ans }); return; }
    results(res);
  }

  function results(res) {
    const p = pct(res.right, res.n);
    const wrong = qs.filter(missed);
    const marks = res.weight ? (res.right * res.weight).toFixed(1) : null;
    mount(el, html`<div class="card fade-in" style="text-align:center">
      <div class="ring" style="--p:${p};margin:8px auto 14px"><div>${p}%</div></div>
      <h1 style="font-size:1.6rem">${res.right} / ${res.n} correct</h1>
      <p class="muted">${opts.title} · ${fmtTime(res.secs)}${marks ? html` · worth <b>${marks}%</b> of your block grade at ${res.weight}% per question (block book)` : ''}</p>
      <p>${p >= 85 ? 'Excellent — exam-ready on this set.' : p >= 70 ? 'Solid. Review the misses below and you’ll lock these in.' : p >= 50 ? 'Getting there. Go through the explanations, then retry the missed ones.' : 'A tough set. Read each explanation, then retry the missed questions in tutor mode.'}</p>
      <div class="row" style="justify-content:center">${wrong.length ? html`<button class="btn primary" data-retry>${icon('refresh')} Retry ${wrong.length} missed</button>` : ''}<button class="btn ${wrong.length ? '' : 'primary'}" data-exit>Done</button><button class="btn" data-share>${icon('share')} Share</button><button class="btn" data-card>${icon('dl')} Result card</button></div>
    </div>
    ${res.parts?.length > 1 ? html`<section class="section"><h2>By part of the paper</h2><div class="grid stats">${res.parts.map((p) => html`<div class="card stat"><b>${p.r}/${p.n}</b><span>${p.name}${p.w ? html` · <span style="font-weight:700;color:var(--ink)">${(p.r * p.w).toFixed(1)}%</span> of ${p.of ?? (p.n * p.w)}% of the block grade` : ''}</span></div>`)}</div></section>` : ''}
    ${weekHTML(res)}
    <section class="section"><h2>By lecture</h2><div class="card">${res.byLec.sort((a, b) => a.r / a.n - b.r / b.n).map((b) => html`<div style="margin:10px 0"><div class="spread small"><span><b>${b.lec}</b> ${b.title}</span><span>${b.r}/${b.n}</span></div><div class="bar ${pct(b.r, b.n) >= 70 ? 'ok' : pct(b.r, b.n) >= 50 ? 'warn' : 'bad'}"><i style="width:${pct(b.r, b.n)}%"></i></div></div>`)}</div></section>
    ${reviewHTML(res)}
    <section class="section"><h2>Review</h2><div class="seg" role="group" aria-label="Review filter"><button data-rf="slow" aria-pressed="false">Slowest</button><button data-rf="chg" aria-pressed="false">Changed (${Object.keys(st.chg).length})</button><button data-rf="wrong" aria-pressed="true">Missed (${wrong.length})</button><button data-rf="flag" aria-pressed="false">Flagged (${st.flags.size})</button><button data-rf="all" aria-pressed="false">All</button></div><div id="rv" class="stack" style="margin-top:14px"></div></section>`);
    const rv = (f) => {
      const list = f === 'slow' ? [...qs].filter((q) => st.tq[q.id]).sort((a, b) => (st.tq[b.id] || 0) - (st.tq[a.id] || 0)).slice(0, 10) : qs.filter((q) => f === 'all' || (f === 'flag' ? st.flags.has(q.id) : f === 'chg' ? st.chg[q.id] : missed(q)));
      mount($('#rv', el), list.length ? html`${list.map((q) => html`<article class="card"><div class="meta"><span class="pill block">${q.lec}</span>${flagPills(q)}</div><p class="q" style="font-size:1rem">${q.stem}</p>
        ${q.ch.map(([l, t]) => html`<div style="padding:6px 10px;border-radius:9px;margin:3px 0;${l === letter(q) ? 'background:var(--ok-bg);font-weight:650' : st.ans[q.id] === l ? 'background:var(--bad-bg)' : ''}"><b>${l}.</b> ${t} ${l === letter(q) ? '✓' : st.ans[q.id] === l ? '✗ your answer' : ''}</div>`)}
        ${q.short ? html`<p><b>Answer:</b> ${q.key}</p>` : st.ans[q.id] == null ? html`<p class="pill warn">Not answered</p>` : ''}
        <p class="small" style="margin-top:8px">${keyNote(q) ? html`<span class="pill bad">${keyNote(q)}</span> ` : ''}<b>Why:</b> ${rich(q.why)}</p>${st.tq[q.id] ? html`<p class="muted small" style="margin:0">${fmtTime(st.tq[q.id])} on this question${st.conf[q.id] ? ` · you said “${CONF.find((c) => c[0] === st.conf[q.id])[1]}”` : ''}${st.chg[q.id] ? ` · first answer ${st.first[q.id]}` : ''}</p>` : ''}${store.qnotes(bid)[q.id] ? html`<div class="mynote small"><b>My note:</b> ${store.qnotes(bid)[q.id]}</div>` : ''}<p class="muted small">${q.papers.join(' · ')}</p>${qFoot(q)}</article>`)}` : html`<p class="muted">Nothing here.</p>`);
    };
    rv('wrong');
    on(el, 'click', '[data-rf]', (e, t) => { el.querySelectorAll('[data-rf]').forEach((b) => b.setAttribute('aria-pressed', b === t)); rv(t.dataset.rf); });
    const shareText = () => `B15 Study · ${opts.title}\n${res.right}/${res.n} correct (${p}%) in ${fmtTime(res.secs)}${marks ? `\n≈ ${marks}% of the block grade` : ''}\nWeakest: ${res.byLec.slice(0, 2).map((b) => b.title).join(', ')}`;
    el.querySelector('[data-share]').onclick = async () => { const blob = await card(res, p, marks); shareOrCopy({ title: 'B15 Study result', text: shareText(), file: blob ? new File([blob], 'b15-result.png', { type: 'image/png' }) : null }); };
    el.querySelector('[data-card]').onclick = async () => { const blob = await card(res, p, marks); if (blob) download(blob, 'b15-result.png'); };
    el.querySelector('[data-retry]')?.addEventListener('click', () => { opts.onRetry?.(wrong); });
    el.querySelectorAll('[data-exit]').forEach((b) => b.addEventListener('click', () => opts.onExit?.()));
  }

  async function card(res, p, marks) {
    const c = document.createElement('canvas'); c.width = 1080; c.height = 1080; const g = c.getContext('2d');
    const col = getComputedStyle(document.documentElement).getPropertyValue('--block').trim() || '#0E7C86';
    g.fillStyle = col; g.fillRect(0, 0, 1080, 1080);
    g.fillStyle = 'rgba(255,255,255,.12)'; g.beginPath(); g.arc(900, 180, 260, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.font = '700 46px Inter, system-ui, sans-serif'; g.fillText('B15 Study', 80, 130);
    g.font = '500 34px Inter, system-ui, sans-serif'; wrap(g, opts.title, 80, 210, 920, 44);
    g.lineWidth = 34; g.strokeStyle = 'rgba(255,255,255,.25)'; g.beginPath(); g.arc(540, 560, 190, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = '#fff'; g.beginPath(); g.arc(540, 560, 190, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * p) / 100); g.stroke();
    g.textAlign = 'center'; g.font = '800 120px Inter, system-ui, sans-serif'; g.fillText(p + '%', 540, 600);
    g.font = '600 40px Inter, system-ui, sans-serif'; g.fillText(`${res.right} / ${res.n} correct · ${fmtTime(res.secs)}`, 540, 850);
    if (marks) { g.font = '500 32px Inter, system-ui, sans-serif'; g.fillText(`≈ ${marks}% of the block grade`, 540, 900); }
    g.font = '500 28px Inter, system-ui, sans-serif'; g.fillStyle = 'rgba(255,255,255,.8)'; g.fillText('Made with ♥ by A A · KSAU-HS B15', 540, 1010);
    return new Promise((r) => c.toBlob(r, 'image/png'));
  }
  function wrap(g, text, x, y, w, lh) { const words = String(text).split(' '); let line = ''; for (const wd of words) { if (g.measureText(line + wd).width > w) { g.fillText(line, x, y); line = ''; y += lh; } line += wd + ' '; } g.fillText(line, x, y); }

  function weekHTML(res) {
    if (!opts.weekOf) return ''; const W = {};
    for (const b of res.byLec) { const w = opts.weekOf(b.lec); const k = w ? 'Week ' + w : /^Case/.test(b.lec) ? 'PBL cases' : b.lec === 'EBM·PPD·CDT' || /^EBM/.test(b.lec) ? 'Theme (CDT, PPD & EBM)' : 'Other'; const x = W[k] || (W[k] = { k, w: w || 99, n: 0, r: 0 }); x.n += b.n; x.r += b.r; }
    const list = Object.values(W).sort((a, b) => a.w - b.w || a.k.localeCompare(b.k)); if (list.length < 2) return '';
    return html`<section class="section"><h2>By week</h2><div class="card wkbars">${list.map((x) => html`<div class="wkb"><span class="small"><b>${x.k}</b></span><div class="bar ${pct(x.r, x.n) >= 70 ? 'ok' : pct(x.r, x.n) >= 50 ? 'warn' : 'bad'}"><i style="width:${pct(x.r, x.n)}%"></i></div><span class="small">${x.r}/${x.n} · ${pct(x.r, x.n)}%</span></div>`)}</div></section>`;
  }
  function reviewHTML(res) {
    const r = res.review; if (!r) return '';
    const per = res.n ? Math.round(res.secs / res.n) : 0; const C = r.cf || {}; const lab = Object.fromEntries(CONF);
    const over = C.sure ? C.sure.n - C.sure.r : 0;
    return html`<section class="section"><h2>How you sat it</h2><div class="grid stats">
      <div class="card stat"><b>${fmtTime(per)}</b><span>per question on average${mode === 'exam' ? ' (the exam gives 2:00)' : ''}</span></div>
      <div class="card stat"><b>${r.slow}</b><span>questions took you over 2 minutes</span></div>
      <div class="card stat"><b>${r.chg.wr}↑ ${r.chg.rw}↓</b><span>changed answers: ${r.chg.wr} wrong → right, ${r.chg.rw} right → wrong${r.chg.ww ? `, ${r.chg.ww} wrong → wrong` : ''}</span></div>
      ${r.neg.n ? html`<div class="card stat"><b>${r.neg.r}/${r.neg.n}</b><span>right on “EXCEPT / NOT” questions</span></div>` : ''}</div>
      ${Object.keys(C).length ? html`<div class="card" style="margin-top:14px"><b>Your confidence against your answers</b>${['sure', 'unsure', 'guess'].filter((k) => C[k]).map((k) => html`<div style="margin:10px 0"><div class="spread small"><span>${lab[k]}</span><span>${C[k].r}/${C[k].n} right</span></div><div class="bar ${pct(C[k].r, C[k].n) >= 70 ? 'ok' : pct(C[k].r, C[k].n) >= 50 ? 'warn' : 'bad'}"><i style="width:${pct(C[k].r, C[k].n)}%"></i></div></div>`)}
        ${over ? html`<p class="small" style="margin:6px 0 0"><b>${over}</b> answer${over > 1 ? 's' : ''} you were sure of ${over > 1 ? 'were' : 'was'} wrong. These are the facts you think you know: look at them first.</p>` : ''}</div>` : ''}
      ${r.chg.rw > r.chg.wr ? html`<p class="note warn" style="margin-top:12px">You changed more right answers to wrong than the other way. On this set your first answer was the better one.</p>` : ''}</section>`;
  }

  // ---- events
  on(el, 'click', '[data-conf]', (e, t) => { const id = qs[st.i].id; st.conf[id] = st.conf[id] === t.dataset.conf ? undefined : t.dataset.conf; if (!st.conf[id]) delete st.conf[id]; persist(); draw(); });
  on(el, 'click', '[data-report]', (e, t) => { const q = qs.find((x) => x.id === t.dataset.report); if (q) reportMistake(q); });
  const saveNote = debounce((t) => { store.setQnote(bid, t.dataset.qnote, t.value); const s = t.closest('.qnote')?.querySelector('[data-qsaved]'); if (s) s.textContent = t.value.trim() ? '· saved' : ''; }, 350);
  el.addEventListener('input', (e) => { if (e.target.matches?.('[data-qnote]')) saveNote(e.target); });
  el.addEventListener('change', (e) => { if (e.target.matches?.('[data-qnote]')) store.setQnote(bid, e.target.dataset.qnote, e.target.value); });
  on(el, 'click', '[data-opt]', (e, t) => { if (e.target.closest('[data-strike]')) return; answer(t.dataset.opt); });
  on(el, 'click', '[data-strike]', (e, t) => { e.stopPropagation(); const k = qs[st.i].id + t.dataset.strike; st.struck[k] = !st.struck[k]; draw(); });
  on(el, 'click', '[data-next]', () => { if (st.i === qs.length - 1) { mode === 'exam' ? submit() : finish(); } else move(1); });
  on(el, 'click', '[data-prev]', () => move(-1));
  on(el, 'click', '[data-go]', (e, t) => { clock(); st.i = +t.dataset.go; persist(); draw(); });
  on(el, 'click', '[data-flag]', () => { const id = qs[st.i].id; const on2 = !st.flags.has(id); on2 ? st.flags.add(id) : st.flags.delete(id); store.setFlag(bid, id, on2); persist(); draw(); toast(on2 ? 'Flagged. Find it under Flagged questions' : 'Flag taken off'); });
  on(el, 'click', '[data-star]', () => { const on2 = store.toggleStar(bid, qs[st.i].id); toast(on2 ? 'Starred' : 'Removed from starred'); draw(); });
  on(el, 'click', '[data-askai]', () => {
    const q = qs[st.i]; const a = st.ans[q.id]; const k = q.short ? q.key : `${letter(q)}. ${(q.ch.find((c) => c[0] === letter(q)) || [, ''])[1]}`;
    document.dispatchEvent(new CustomEvent('b15:ask', { detail: { lec: q.lec.split(' + ')[0], q: `Explain this question simply, in a few short points: why the answer is right${a && a !== letter(q) && !q.short ? `, and why ${a} (which I picked) is wrong` : ', and why the other choices are wrong'}.\n\n${q.stem}\n${q.ch.map(([l, t]) => `${l}. ${t}`).join('\n')}\n\nAnswer: ${k}` } }));
  });
  on(el, 'click', '[data-reveal]', () => { st.revealed[qs[st.i].id] = true; draw(); });
  on(el, 'click', '[data-self]', (e, t) => { const q = qs[st.i]; st.ans[q.id] = t.dataset.self; store.recordAnswer(bid, q.id, t.dataset.self === '1'); logOne(q, t.dataset.self === '1'); move(1); });
  on(el, 'click', '[data-submit]', () => submit());
  on(el, 'click', '[data-rvf]', (e, t) => { st.rvF = t.dataset.rvf; draw(); });
  on(el, 'click', '[data-rvgo]', (e, t) => { st.reviewing = false; st.i = +t.dataset.rvgo; st.enter = Date.now(); persist(); draw(); window.scrollTo({ top: 0 }); });
  on(el, 'click', '[data-rvback]', () => { st.reviewing = false; st.enter = Date.now(); draw(); });
  on(el, 'click', '[data-rvsubmit]', async () => { const un = qs.filter((q) => !q.short && st.ans[q.id] == null).length; st.enter = Date.now(); if (!un || await confirmBox('Submit with questions not answered?', `${un} question${un > 1 ? 's are' : ' is'} not answered. An unanswered question scores zero, like a wrong one.`, { ok: 'Submit' })) finish(); });
  el.addEventListener('click', (e) => { if (e.target.closest('[data-exit]') && !st.done) { st.revealed = {}; finish(); } });
  async function submit() {
    if (qs.length >= 5) { clock(); st.reviewing = true; st.rvF = 'all'; draw(); window.scrollTo({ top: 0 }); return; }
    const un = qs.filter((q) => !q.short && st.ans[q.id] == null).length;
    if (await confirmBox('Submit the exam?', un ? `${un} question${un > 1 ? 's are' : ' is'} unanswered and ${st.flags.size} flagged.` : `All answered${st.flags.size ? `, ${st.flags.size} flagged` : ''}.`, { ok: 'Submit' })) finish();
  }
  function key(e) {
    if (st.done || st.reviewing || e.target.closest?.('input,textarea,select') || e.metaKey || e.ctrlKey || e.altKey) return;
    if (document.querySelector('dialog[open], .viewer')) return; // a pop-up or the photo viewer has the keyboard
    if (e.key === 'Escape' && (st.ctrl || st.filtOpen || pal)) { st.ctrl = false; st.filtOpen = false; hidePal(); draw(); return; }
    const k = e.key.toUpperCase();
    if (/^[A-E]$/.test(k) && qs[st.i].ch.some((c) => c[0] === k)) answer(k);
    else if (e.key === 'ArrowRight') move(1); else if (e.key === 'ArrowLeft') move(-1);
    else if (k === 'F') { el.querySelector('[data-flag]')?.click(); }
  }
  if (opts.review) { results(opts.review.res); return () => {}; }
  document.addEventListener('keydown', key);
  draw();
  return () => { clearInterval(timer); persist(); document.removeEventListener('keydown', key); setHallBody(false); hidePal(); };
}
export { esc };
