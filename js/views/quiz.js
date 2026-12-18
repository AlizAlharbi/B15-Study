// The quiz engine used by the question bank (tutor mode) and the exam simulator (timed).
import * as store from '../store.js';
import { html, mount, icon, on, toast, confirmBox, fmtTime, pct, shareOrCopy, download, debounce, $, esc, raw } from '../ui.js';
import { flagPills, tierOf, qFoot, reportMistake } from './common.js';
import { hydrate, imgURL } from '../data.js';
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
  const persist = () => { if (mode === 'exam' && !st.done) store.set('exam:active', { ...store.get('exam:active', {}), sig: opts.sig, i: st.i, ans: st.ans, flags: [...st.flags], left: st.left, spent: spent(), title: opts.title, at: Date.now(), tq: st.tq, chg: st.chg, first: st.first, conf: st.conf }); };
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
    if (t) { t.textContent = fmtTime(st.left); t.classList.toggle('low', st.left < 300); }
    if (st.left % 10 === 0) { const pe = $('#pace', el); const pi = paceInfo(); if (pe && pi) { pe.textContent = pi.t; pe.className = 'pill pace ' + pi.cls; } }
    for (const m of [30, 10, 5, 1]) if (st.left === m * 60 && opts.seconds > m * 120 && !warned.has(m)) { warned.add(m); const un = qs.filter((q) => !q.short && st.ans[q.id] == null).length; toast(`${m} minute${m > 1 ? 's' : ''} left${un ? ` · ${un} not answered yet` : ''}`, 5000); }
    if (st.left % 15 === 0) persist();
    if (st.left <= 0) { toast('Time is up'); finish(); }
  }
  if (mode === 'exam' && opts.seconds) timer = setInterval(tick, 1000);

  function qView() {
    const q = qs[st.i]; const a = st.ans[q.id]; const showKey = mode === 'tutor' && (a != null || st.revealed[q.id]);
    const [tier, tc] = tierOf(q.n); const qsS = store.qstat(bid)[q.id];
    return html`
    <div class="spread" style="margin-bottom:12px">
      <div class="row"><b>Question ${st.i + 1} of ${qs.length}</b>${partOf(st.i) ? html`<span class="pill block">${partOf(st.i).name}</span>` : ''}${mode === 'exam' && opts.seconds ? html`<span class="pill" aria-label="Time left">${icon('clock')} <span class="timer" id="tm">${fmtTime(st.left)}</span></span>${paceHTML()}` : ''}</div>
      <div class="row"><button class="btn sm ${st.flags.has(q.id) ? 'primary' : ''}" data-flag aria-pressed="${st.flags.has(q.id)}" title="Flag (F)">${icon('flag')} Flag</button>
        <button class="btn sm" data-star aria-pressed="${!!qsS?.star}" title="Save to my starred list">${icon('star')} ${qsS?.star ? 'Starred' : 'Star'}</button>
        ${mode === 'exam' ? html`<button class="btn sm primary" data-submit>Submit</button>` : html`<button class="btn sm" data-exit>Finish</button>`}</div>
    </div>
    <article class="card" aria-live="polite">
      <div class="meta"><span class="pill block">${q.lec}</span>${mode === 'tutor' && !q.ai && !q.tn && !q.pq ? html`<span class="pill ${tc}" title="How many past papers asked it">${tier}</span>` : ''}${q.pq ? html`<span class="pill" title="Written by the students who presented this session">Student-made</span>` : ''}${mode === 'tutor' ? flagPills(q) : ''}</div>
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
      ${showKey ? html`<div class="why note ${q.short || a === letter(q) ? 'ok' : 'bad'}">${q.short ? '' : html`<b>${a === letter(q) ? 'Correct.' : `Answer: ${letter(q)}.`}</b> `}${keyNote(q) ? html`<span class="pill bad">${keyNote(q)}</span> ` : ''}${q.why || ''}<div class="muted small" style="margin-top:6px">${q.papers.join(' · ')}</div></div>
      <div class="qnote"><label class="field small">My note on this question <span class="muted" data-qsaved style="font-weight:400"></span><textarea data-qnote="${q.id}" maxlength="1500" rows="2" placeholder="Why I missed it, a memory trick, what the doctor said… Saved on this device.">${store.qnotes(bid)[q.id] || ''}</textarea></label></div>${qFoot(q)}` : ''}
      ${mode === 'tutor' && a == null && !q.short ? html`<button class="btn ghost sm" style="margin-top:10px" data-reveal>${icon('eye')} Show answer</button>` : ''}
    </article>
    <div class="spread" style="margin-top:14px"><button class="btn" data-prev ${st.i === 0 ? 'disabled' : ''}>${icon('left')} Previous</button><span class="muted small">Keys: A–E answer · ← → move · F flag</span><button class="btn primary" data-next>${st.i === qs.length - 1 ? (mode === 'exam' ? 'Review & submit' : 'Finish') : 'Next'} ${icon('right')}</button></div>
    <details class="card" style="margin-top:14px" ${qs.length <= 60 ? 'open' : ''}><summary><b>All questions</b> · ${Object.keys(st.ans).length} answered · ${st.flags.size} flagged</summary>
      <div class="qnav" style="margin-top:10px">${qs.map((x, k) => {
        let c = ''; if (st.ans[x.id] != null) c = mode === 'tutor' && !x.short ? (st.ans[x.id] === letter(x) ? 'right' : 'wrong') : 'ans';
        return html`<button data-go="${k}" class="${c} ${st.flags.has(x.id) ? 'flag' : ''} ${k === st.i ? 'cur' : ''}" aria-label="Question ${k + 1}${st.ans[x.id] != null ? ', answered' : ''}${st.flags.has(x.id) ? ', flagged' : ''}">${k + 1}</button>`;
      })}</div></details>`;
  }
  const hallOn = () => !!opts.hall && mode === 'exam' && !st.done;
  // Exam-hall look: laid out like the computer-based exam software the college uses (question list down the side,
  // plain choices with round buttons, a highlighter, a scratch pad, the timer at the top). No colours until submitted.
  function hallView() {
    const q = qs[st.i]; const a = st.ans[q.id];
    return html`<div class="hall-top"><b>${opts.title}</b><span class="row" style="gap:8px">${opts.seconds ? html`<span class="hall-timer" ${st.hideT ? 'hidden' : ''}>${icon('clock')} <span class="timer" id="tm">${fmtTime(st.left)}</span></span>${st.hideT ? '' : paceHTML()}<button class="btn sm" data-hidet>${st.hideT ? 'Show time' : 'Hide time'}</button>` : ''}<button class="btn sm" data-hl aria-pressed="${!!st.hlOn}" title="Select words in the question to highlight them">${icon('pen')} Highlighter</button><button class="btn sm" data-pad aria-pressed="${!!st.padOn}">${icon('note')} Notes</button><button class="btn sm primary" data-submit>Submit</button></span></div>
      <div class="hall-body"><nav class="hall-nav" aria-label="Questions">${qs.map((x, k) => html`${partOf(k)?.from === k ? html`<span class="hall-part">${partOf(k).name}</span>` : ''}<button data-go="${k}" class="${k === st.i ? 'cur' : ''}" aria-current="${k === st.i}"><span>${k + 1}</span>${st.ans[x.id] != null ? html`<i class="dot" title="Answered"></i>` : html`<i class="dot no" title="Not answered"></i>`}${st.flags.has(x.id) ? icon('flag') : ''}</button>`)}</nav>
      <main class="hall-q"><div class="spread small muted"><span>Question ${st.i + 1} of ${qs.length}${partOf(st.i) ? ` · ${partOf(st.i).name}` : ''}</span><button class="btn sm ${st.flags.has(q.id) ? 'primary' : ''}" data-flag aria-pressed="${st.flags.has(q.id)}">${icon('flag')} ${st.flags.has(q.id) ? 'Flagged' : 'Flag for review'}</button></div>
        ${q.imgs?.length ? html`<div class="qimgs">${q.imgs.map((n, k) => html`<button class="qimg" data-zoom="${k}" aria-label="Enlarge picture ${k + 1}"><img data-img="${n}" alt="Picture ${k + 1}"></button>`)}</div>` : ''}
        <div class="q hall-stem" id="qstem">${st.hlStem?.[q.id] ? raw(st.hlStem[q.id]) : q.stem}</div>
        <div class="hall-opts" role="radiogroup" aria-labelledby="qstem">${q.ch.map(([l, t]) => html`<button class="hall-opt ${st.struck[q.id + l] ? 'struck' : ''}" role="radio" data-opt="${l}" aria-checked="${a === l}"><span class="rd"></span><span class="l">${l}.</span><span class="t">${t}</span><span class="small muted" data-strike="${l}" role="button" aria-label="Cross out ${l}" title="Cross out">${icon('x')}</span></button>`)}</div>
        ${st.padOn ? html`<label class="field small" style="margin-top:14px">Notes (scratch pad, not marked)<textarea data-padtxt rows="4">${st.pad || ''}</textarea></label>` : ''}
        <div class="spread hall-foot"><button class="btn" data-prev ${st.i === 0 ? 'disabled' : ''}>${icon('left')} Previous</button><button class="btn primary" data-next>${st.i === qs.length - 1 ? 'Review & submit' : 'Next'} ${icon('right')}</button></div></main></div>`;
  }
  const paceHTML = () => { const p = paceInfo(); return p ? html`<span class="pill pace ${p.cls}" id="pace" title="At 2 minutes a question, how many you have answered against how many you should have by now">${p.t}</span>` : ''; };
  // The review screen before submitting, like the exam software's: every question with its state, jump to any.
  function reviewView() {
    const f = st.rvF || 'all'; const un = qs.filter((q) => !q.short && st.ans[q.id] == null).length;
    const show = (x) => f === 'all' || (f === 'un' ? st.ans[x.id] == null : f === 'flag' ? st.flags.has(x.id) : f === 'unsure' ? st.conf[x.id] && st.conf[x.id] !== 'sure' : true);
    return html`<div class="card exrev"><div class="spread"><h1 style="font-size:1.4rem;margin:0">Review before you submit</h1>${opts.seconds ? html`<span class="pill">${icon('clock')} <span class="timer" id="tm">${fmtTime(st.left)}</span></span>` : ''}</div>
      <p class="muted" style="margin:6px 0 14px">${qs.length - un} of ${qs.length} answered · ${un} not answered · ${st.flags.size} flagged. Tap a number to go back to it.${opts.seconds ? ' The clock keeps running.' : ''}</p>
      <div class="seg" role="group" aria-label="Show"><button data-rvf="all" aria-pressed="${f === 'all'}">All</button><button data-rvf="un" aria-pressed="${f === 'un'}">Not answered (${un})</button><button data-rvf="flag" aria-pressed="${f === 'flag'}">Flagged (${st.flags.size})</button>${Object.keys(st.conf).length ? html`<button data-rvf="unsure" aria-pressed="${f === 'unsure'}">Not sure / guessing</button>` : ''}</div>
      ${(opts.parts?.length ? opts.parts : [{ from: 0, to: qs.length - 1, name: '' }]).map((p) => { const ks = qs.map((x, k) => k).filter((k) => k >= p.from && k <= p.to && show(qs[k])); return ks.length ? html`${p.name ? html`<h3 style="margin:16px 0 8px">${p.name}</h3>` : ''}<div class="qnav exrev-g" style="margin-top:12px">${ks.map((k) => { const x = qs[k]; return html`<button data-rvgo="${k}" class="${st.ans[x.id] != null ? 'ans' : 'un'} ${st.flags.has(x.id) ? 'flag' : ''}" aria-label="Question ${k + 1}${st.ans[x.id] != null ? ', answered ' + st.ans[x.id] : ', not answered'}${st.flags.has(x.id) ? ', flagged' : ''}">${k + 1}<small>${st.ans[x.id] || '–'}</small></button>`; })}</div>` : ''; })}
      ${f !== 'all' && !qs.some(show) ? html`<p class="muted">Nothing here.</p>` : ''}
      <div class="row small muted" style="margin-top:14px;gap:14px"><span><i class="lg ans"></i> answered</span><span><i class="lg un"></i> not answered</span><span><i class="lg flag"></i> flagged</span></div>
      <div class="spread" style="margin-top:18px"><button class="btn" data-rvback>${icon('left')} Back to the exam</button><button class="btn primary" data-rvsubmit>Submit the exam</button></div></div>`;
  }
  const draw = () => { if (st.reviewing && !st.done) { el.classList.remove('hall'); mount(el, reviewView()); return; } el.classList.toggle('hall', hallOn()); mount(el, hallOn() ? hallView() : html`<h1 style="font-size:1.4rem">${opts.title}</h1>${qView()}`); hydrate(el); el.querySelector('.hall-nav .cur')?.scrollIntoView?.({ block: 'nearest' }); };
  on(el, 'click', '[data-hidet]', () => { st.hideT = !st.hideT; draw(); });
  on(el, 'click', '[data-pad]', () => { st.padOn = !st.padOn; draw(); });
  el.addEventListener('input', (e) => { if (e.target.matches?.('[data-padtxt]')) st.pad = e.target.value; });
  on(el, 'click', '[data-hl]', () => { st.hlOn = !st.hlOn; draw(); toast(st.hlOn ? 'Highlighter on: select words in the question' : 'Highlighter off'); });
  // highlighter: wrap the selected words of the question in <mark>; tap a mark to remove it
  el.addEventListener('pointerup', () => {
    if (!hallOn() || !st.hlOn) return; const sel = getSelection(); const stem = el.querySelector('.hall-stem');
    if (!sel || sel.isCollapsed || !stem || !stem.contains(sel.anchorNode) || !stem.contains(sel.focusNode)) return;
    try { const r = sel.getRangeAt(0); const m = document.createElement('mark'); m.appendChild(r.extractContents()); r.insertNode(m); sel.removeAllRanges(); (st.hlStem ||= {})[qs[st.i].id] = stem.innerHTML; } catch { /* a selection across tags */ }
  });
  on(el, 'click', '.hall-stem mark', (e, t) => { if (!st.hlOn) return; t.replaceWith(...t.childNodes); (st.hlStem ||= {})[qs[st.i].id] = el.querySelector('.hall-stem').innerHTML; });
  on(el, 'click', '[data-zoom]', (e, t) => { const q = qs[st.i]; openViewer(q.imgs.map((n) => ({ src: imgURL(n), cap: q.lecture })), { start: +t.dataset.zoom, title: q.lecture }); });

  function answer(l) {
    const q = qs[st.i]; if (st.done || q.short) return;
    if (mode === 'tutor' && st.ans[q.id] != null) return;
    if (st.ans[q.id] == null) st.first[q.id] = l; else if (st.ans[q.id] !== l) st.chg[q.id] = (st.chg[q.id] || 0) + 1;
    st.ans[q.id] = l;
    if (mode === 'tutor') { clock(); store.recordAnswer(bid, q.id, l === letter(q)); logOne(q, l === letter(q)); }
    persist(); draw();
  }
  function move(d) { clock(); st.i = Math.max(0, Math.min(qs.length - 1, st.i + d)); persist(); draw(); window.scrollTo({ top: 0, behavior: 'smooth' }); }

  async function finish() {
    if (st.done) return; clock(); st.done = true; el.classList.remove('hall'); clearInterval(timer); document.removeEventListener('keydown', key); store.del('exam:active');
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
      <div class="row" style="justify-content:center"><button class="btn primary" data-share>${icon('share')} Share result</button><button class="btn" data-card>${icon('dl')} Result card (PNG)</button>${wrong.length ? html`<button class="btn" data-retry>${icon('refresh')} Retry ${wrong.length} missed</button>` : ''}<button class="btn" data-exit>Done</button></div>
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
        <p class="small" style="margin-top:8px">${keyNote(q) ? html`<span class="pill bad">${keyNote(q)}</span> ` : ''}<b>Why:</b> ${q.why}</p>${st.tq[q.id] ? html`<p class="muted small" style="margin:0">${fmtTime(st.tq[q.id])} on this question${st.conf[q.id] ? ` · you said “${CONF.find((c) => c[0] === st.conf[q.id])[1]}”` : ''}${st.chg[q.id] ? ` · first answer ${st.first[q.id]}` : ''}</p>` : ''}${store.qnotes(bid)[q.id] ? html`<div class="mynote small"><b>My note:</b> ${store.qnotes(bid)[q.id]}</div>` : ''}<p class="muted small">${q.papers.join(' · ')}</p>${qFoot(q)}</article>`)}` : html`<p class="muted">Nothing here.</p>`);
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
    const k = e.key.toUpperCase();
    if (/^[A-E]$/.test(k) && qs[st.i].ch.some((c) => c[0] === k)) answer(k);
    else if (e.key === 'ArrowRight') move(1); else if (e.key === 'ArrowLeft') move(-1);
    else if (k === 'F') { el.querySelector('[data-flag]')?.click(); }
  }
  if (opts.review) { results(opts.review.res); return () => {}; }
  document.addEventListener('keydown', key);
  draw();
  return () => { clearInterval(timer); persist(); document.removeEventListener('keydown', key); };
}
export { esc };
