// Study plan: what to do each day up to the final written exam. The site proposes a plan from the lecture checklist
// (js/planner.js), and the student can change all of it: move a lecture to any day (drag it, or its ⋯ button), leave
// some out, turn a day into study, revision or a day off, set how many lectures it holds, add lectures and own tasks,
// choose the order, the pace and the last day, limit the plan to some subjects or weeks, and undo each change.
// What is moved by hand stays where it was put; the rest arranges itself around it.
import * as store from '../store.js';
import { html, mount, icon, on, $, $$, pct, fmtDay, localISO, daysBetween, shareOrCopy, dialog, confirmBox, toast, debounce } from '../ui.js';
import { block, questions, aiQuestions } from './common.js';
import { contStrip } from './continue.js';
import { codesMatch } from './lectures.js';
import { dueCount } from './flashcards.js';
import { lfMount, lfGet, lfSet, lfOn, lfMatch, lfText } from '../lecfilter.js';
import { buildPlan, savePlan, scopeOn, isCase } from '../planner.js';

const KIND = { study: ['Study', 'block'], rev: ['Revision', 'info'], off: ['Day off', ''], free: ['Free', ''] };
const ORDERS = [['hot', 'Most examined first'], ['weak', 'My weakest first'], ['new', 'Newest first'], ['sched', 'Lecture order']];
const WD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const SHOW = [['', 'Everything'], ['s', 'Study'], ['r', 'Revise'], ['t', 'My tasks']];
const ONLY = [['weak', 'Under 70% right'], ['noq', 'No past question done'], ['hot', 'Most examined (12× or more)'], ['mine', 'Placed by me']];
// ready-made tasks: the parts of the final that are not lectures, and the review pages
const IDEAS = [['OSPE slides', '#/slides'], ['OSPE anatomy', '#/ospe'], ['OSCE trainer', '#/osce'], ['CRE past papers', '#/cre'], ['Timed exam', '#/exam'], ['Adaptive test', '#/adaptive'], ['My mistakes', '#/mistakes'], ['Flashcards', '#/flashcards'], ['High-yield', '#/highyield'], ['PBL cases', '#/pbl']];
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const lname = (l) => (isCase(l.code) ? l.title : `${l.code} · ${l.title}`);
const lhref = (l) => (isCase(l.code) ? `#/pbl/${l.code.slice(5)}` : `#/lecture/${encodeURIComponent(l.code)}`);
const past = { bid: null, list: [] }; // changes that can be undone, newest last (until the site is closed)

export async function render(el) {
  const [b, qs, ai] = await Promise.all([block(), questions(), aiQuestions()]);
  const bid = b.block.id; const today = localISO();
  if (past.bid !== bid) { past.bid = bid; past.list = []; }
  // each lecture's questions as the question bank and AI practice count them (done = answered anywhere on the site),
  // and how far Teach me got: the links carry on where you stopped
  const aiOf = (code) => ai.filter((q) => q.lec === code || codesMatch(q.lec, code));
  const teachAt = () => { const t = store.get(`teach:${bid}`, {}); return t && typeof t === 'object' ? t : {}; };
  const due = await dueCount(bid).catch(() => 0);
  let p = null; let panel = ''; let sel = null; let find = ''; // panel: '' | 'set' | 'filt'; sel: ids ticked in Select mode
  const openDays = new Map(); // which days are open, by date

  const dayName = (d) => (d === today ? 'Today' : daysBetween(today, d) === 1 ? 'Tomorrow' : fmtDay(d, { weekday: 'long' }));
  const short = (d) => (d === today ? 'Today' : fmtDay(d));
  const said = (d) => (d === today ? 'today' : fmtDay(d)); // inside a sentence
  const count = (d) => d.items.length;
  const dayOf = (id) => p.days.find((d) => d.items.some((x) => x.id === id));
  const itemOf = (id) => dayOf(id)?.items.find((x) => x.id === id);

  // ----- filters (what is shown; subject and exam are the site-wide choice of lecfilter.js)
  const filt = () => { const f = store.get('ui:plan', {}) || {}; return { k: SHOW.some(([v]) => v === f.k) ? f.k : '', o: Array.isArray(f.o) ? f.o : [], w: Array.isArray(f.w) ? f.w : [] }; };
  const setFilt = (f) => store.set('ui:plan', f);
  const filtOn = () => { const f = filt(); return !!(f.k || f.o.length || f.w.length || find || lfOn()); };
  const flags = (x) => (x.k === 't' ? ['mine'] : [x.l.seen >= 3 && x.l.right / x.l.seen < 0.7 && 'weak', x.l.nq && !x.l.seen && 'noq', x.l.occ >= 12 && 'hot', x.pin && 'mine'].filter(Boolean));
  function match(x) {
    const f = filt();
    if (f.k && x.k !== f.k) return false;
    if (f.o.length) { const my = flags(x); if (!f.o.every((o) => my.includes(o))) return false; }
    if (f.w.length && !(x.l && f.w.includes(x.l.week))) return false;
    if (find && !(x.l ? `${x.l.code} ${x.l.title} ${x.l.who || ''}` : x.t.t).toLowerCase().includes(find)) return false;
    return !lfOn() || (!!x.l && lfMatch(b, x.l.code));
  }
  const filtText = () => { const f = filt(); return [lfText(b), f.w.length ? `Week ${[...f.w].sort((x, y) => x - y).join(', ')}` : '', f.k ? SHOW.find(([v]) => v === f.k)[1] : '', ...f.o.map((o) => ONLY.find(([v]) => v === o)?.[1]), find ? `“${find}”` : ''].filter(Boolean).join(' · '); };
  const scopeText = (s) => [lfText(b, s), s.w.length ? `Week ${[...s.w].sort((x, y) => x - y).join(', ')}` : ''].filter(Boolean).join(' · ');
  function applyFilt(open) {
    const onNow = filtOn(); let n = 0; let all = 0;
    for (const d of p.days) {
      const box = $(`[data-day="${d.date}"]`, el); if (!box) continue; let k = 0;
      for (const x of d.items) { const ok = !onNow || match(x); all++; if (ok) { k++; n++; } $(`[data-row="${CSS.escape(x.id)}"]`, box)?.classList.toggle('lf-off', !ok); }
      box.classList.toggle('lf-off', onNow && !k);
      if (open && onNow && k) box.open = true;
    }
    const line = $('#fnow', el); if (!line) return;
    line.hidden = !onNow; $('#filtbtn', el)?.classList.toggle('on', onNow);
    if (onNow) mount(line, html`<span>Showing <b>${n}</b> of ${all}: ${filtText()}.</span> <button class="linkbtn" data-fclear>Show all</button>${lfOn() || filt().w.length ? html` <button class="btn sm" data-scope>${icon('target')} Plan only these</button>` : ''}${n ? html` <button class="btn sm" data-selshown>${icon('check')} Select these ${n}</button>` : ''}`);
  }

  // ----- changing the plan
  const redraw = () => { const y = window.scrollY; el.classList.add('noanim'); draw(); window.scrollTo({ top: y }); };
  function edit(fn, msg) {
    past.list.push(JSON.stringify(store.get(`plan:${bid}`, {}))); if (past.list.length > 30) past.list.shift();
    savePlan(bid, fn, today); redraw(); if (msg) toast(msg);
  }
  /** Puts items on a day, before the item `before` (or last). Lectures stay there until they are moved again. */
  function place(c, ids, date, before = null) {
    const d = p.days.find((x) => x.date === date); if (!d) return;
    for (const id of ids) { if (id[0] === 't') { const t = c.tasks[id.slice(2)]; if (t) t.d = date; } else { c.pin[id] = date; delete c.out[id.slice(2)]; } }
    for (const k of Object.keys(c.seq)) c.seq[k] = c.seq[k].filter((x) => !ids.includes(x));
    const cur = d.items.map((x) => x.id).filter((x) => !ids.includes(x)); const at = before ? cur.indexOf(before) : -1;
    if (before || c.seq[date]) c.seq[date] = at < 0 ? [...cur, ...ids] : [...cur.slice(0, at), ...ids, ...cur.slice(at)];
  }
  const early = (ids, date) => { const n = ids.filter((id) => id[0] === 's' && (p.all.find((l) => l.code === id.slice(2))?.date || '') > date).length; return n ? ` ${n === 1 ? 'It is' : `${n} are`} given after that day.` : ''; };
  const movable = (ids) => ids.filter((id) => !(itemOf(id)?.done && id[0] !== 't'));
  const move = (ids, date, before) => { ids = movable(ids); if (ids.length) edit((c) => place(c, ids, date, before), `Moved to ${said(date)}.${early(ids, date)}`); };
  const leaveOut = (ids) => { const n = ids.length; edit((c) => { for (const id of ids) { if (id[0] === 't') delete c.tasks[id.slice(2)]; else { const code = id.slice(2); c.out[code] = 1; delete c.pin['s:' + code]; delete c.pin['r:' + code]; } } }, n === 1 ? (ids[0][0] === 't' ? 'Task deleted' : 'Left out of the plan') : `${n} taken out of the plan`); };
  const tick = (id) => { const k = id[0]; if (k === 't') savePlan(bid, (c) => { const t = c.tasks[id.slice(2)]; if (t) { if (t.ok) delete t.ok; else { t.ok = today; if (t.d < today) t.d = today; } } }, today); else store.tickLecture(bid, id.slice(2), k); };

  // ----- pieces of the page
  const qLinks = (l) => {
    const qst = store.qstat(bid); const a = aiOf(l.code); const aDone = a.filter((q) => qst[q.id]?.a).length; const tp = teachAt()[l.code];
    const go = (done, n) => (done >= n ? 'Again' : done ? 'Continue' : 'Start');
    return html`<span class="plan-qs">${l.nq ? html`<a href="#/practice/${encodeURIComponent(l.code)}" title="Opens at the first question you have not done">Past papers ${l.seen}/${l.nq} done · ${go(l.seen, l.nq)}</a>` : ''}${a.length ? html`<a href="#/aiq/${encodeURIComponent(a[0].lec)}" title="Opens at the first question you have not done">AI questions ${aDone}/${a.length} · ${go(aDone, a.length)}</a>` : ''}${isCase(l.code) ? '' : html`<a href="#/teach/${encodeURIComponent(l.code)}">Teach me${tp?.done ? ' · done' : tp?.i ? ' · carry on' : ''}</a>`}</span>`;
  };
  const row = (x, d) => {
    const l = x.l; const task = x.k === 't'; const name = task ? x.t.t : lname(l); const word = task ? 'Done' : x.k === 'r' ? 'Revised' : 'Studied';
    const acc = l && l.seen >= 3 ? pct(l.right, l.seen) : null; const fixed = x.done && !task;
    const lead = sel ? html`<input type="checkbox" class="pl-sel" data-sel="${x.id}" ${sel.has(x.id) ? 'checked' : ''} ${fixed ? 'disabled' : ''} aria-label="Select ${name}">` : fixed ? html`<span class="pl-grip" aria-hidden="true"></span>` : html`<span class="pl-grip" data-drag="${x.id}" title="Drag to another day or place" aria-hidden="true"><i></i></span>`;
    const other = !task && !x.done && ((d.kind === 'study' && x.k === 'r') || (d.kind !== 'study' && x.k === 's'));
    return html`<div class="ck-row pl-row ${x.done ? 'all' : ''}" data-row="${x.id}">${lead}<div>${task && !x.t.h ? html`<span class="ttl">${name}</span>` : html`<a class="ttl" href="${task ? x.t.h : lhref(l)}">${name}</a>`}
      <div class="small muted pl-meta">${task ? html`<span class="pill">My task</span> ` : ''}${other ? html`<span class="pill ${x.k === 'r' ? 'info' : 'block'}">${x.k === 'r' ? 'Revise' : 'Study'}</span> ` : ''}${x.late ? html`<span class="pill warn">not done ${fmtDay(x.late)}</span> ` : ''}${x.pin && !x.done ? html`<span class="pill" title="It stays on this day until you move it">placed by you</span> ` : ''}${l?.occ ? html`<span class="pill ${l.occ >= 25 ? 'bad' : l.occ >= 12 ? 'warn' : ''}">${l.occ}× in past exams</span> ` : ''}${acc != null ? html`<span class="pill ${acc >= 70 ? 'ok' : acc >= 50 ? 'warn' : 'bad'}">you: ${acc}% right</span> ` : ''}${l?.date > today ? html`<span class="pill">given ${fmtDay(l.date)}</span> ` : ''}${l ? qLinks(l) : ''}</div></div>
      <div class="row pl-acts"><button class="tick ${x.k === 'r' ? 'rev' : ''}" data-tick="${x.id}" aria-pressed="${String(!!x.done)}" aria-label="${word}: ${name}">${icon('check')} <span>${word}</span></button>${fixed ? '' : html`<button class="btn ghost icon-btn pl-more" data-item="${x.id}" aria-label="Change or move: ${name}" title="Move or change"><span aria-hidden="true">⋯</span></button>`}</div></div>`;
  };
  const dayCard = (d, k) => {
    const n = count(d); const nDone = d.items.filter((x) => x.done).length; const [kt, kc] = KIND[d.kind]; const tasks = d.tasks.length; const nl = n - tasks;
    const what = [nl || !tasks ? plural(nl, 'lecture') : '', tasks ? plural(tasks, 'task') : ''].filter(Boolean).join(' + ');
    return html`<details class="card plan-day ${k === 0 ? 'now' : ''} k-${d.kind}" data-day="${d.date}" ${openDays.get(d.date) ?? k < 2 ? 'open' : ''}><summary><span class="spread"><span class="pl-date"><b>${dayName(d.date)}</b> <span class="muted small">${fmtDay(d.date, { day: 'numeric', month: 'short' })}</span></span><span class="row pl-head"><span class="pill ${kc}">${kt}</span>${n || (d.kind !== 'off' && d.kind !== 'free') ? html`<span class="pill ${n && nDone === n ? 'ok' : ''}">${nDone ? `${nDone}/${n} done` : what}</span>` : ''}<button class="btn sm" data-daymenu="${d.date}" aria-label="Change ${short(d.date)}">${icon('pen')}<span> Change</span></button></span></span></summary>
      ${n ? html`<div class="pl-list">${d.items.map((x) => row(x, d))}</div>` : html`<p class="muted small" style="margin:10px 0 0">${d.kind === 'off' ? 'Day off. Nothing is planned here unless you add it.' : d.kind === 'free' ? 'After the day you want to finish by. Nothing is planned here unless you add it.' : 'Nothing left for this day. Use it for questions or rest.'}</p>`}
      <div class="row pl-foot"><button class="btn sm" data-add="${d.date}">${icon('plus')} Add</button>${k === 0 ? html`<a class="btn sm" href="#/flashcards">${icon('cards')} Flashcards${due ? ` · ${due} due` : ''}</a><a class="btn sm" href="#/exam">${icon('clock')} Timed exam</a>${n && nDone === n ? html`<span class="pill ok">Today’s plan is done</span>` : ''}` : ''}</div></details>`;
  };
  const strip = () => html`<nav class="pl-strip" aria-label="Days of the plan">${p.days.map((d) => html`<button type="button" class="k-${d.kind}" data-jump="${d.date}" title="${fmtDay(d.date, { weekday: 'long', day: 'numeric', month: 'long' })}: ${KIND[d.kind][0]}"><small>${d.date === today ? 'Today' : fmtDay(d.date, { weekday: 'short' })}</small><b>${fmtDay(d.date, { day: 'numeric' })}</b><span>${count(d) || (d.kind === 'off' ? 'off' : '–')}</span></button>`)}<span class="pl-exam"><small>${fmtDay(p.fw.date, { weekday: 'short' })}</small><b>${fmtDay(p.fw.date, { day: 'numeric' })}</b><span>exam</span></span></nav>`;
  const opt = (v, t, cur) => html`<option value="${v}" ${String(v) === String(cur) ? 'selected' : ''}>${t}</option>`;
  const setPanel = () => {
    const c = p.cfg; const outs = p.all.filter((l) => l.out);
    return html`<section class="card section plan-set" id="setbox" aria-label="Change the plan">
      <div class="pl-fields">
        <label class="field">Lectures on a study day<select data-set="per">${opt(0, 'Even share', c.per)}${Array.from({ length: 12 }, (_, i) => opt(i + 1, `At most ${i + 1}`, c.per))}</select></label>
        <label class="field">Revision days before the exam<select data-set="rev">${Array.from({ length: Math.max(8, c.rev + 1) }, (_, n) => opt(n, n ? plural(n, 'day') : 'None', c.rev))}</select></label>
        <label class="field">Finish everything by<select data-set="end">${opt('', 'The day before the exam', c.end)}${p.days.slice(0, -1).map((d) => opt(d.date, short(d.date), c.end))}</select></label>
      </div>
      <div class="pl-set"><span class="lflab">Order</span><div class="chips wrap" role="group" aria-label="Study order">${ORDERS.map(([v, t]) => html`<button class="chip" data-ord="${v}" aria-pressed="${c.order === v}">${t}</button>`)}</div></div>
      <div class="pl-set"><span class="lflab">Days off</span><div class="chips wrap" role="group" aria-label="Days off every week">${WD.map((t, i) => html`<button class="chip" data-wd="${i}" aria-pressed="${c.wd.includes(i)}" aria-label="${t}">${t.slice(0, 3)}</button>`)}</div></div>
      <div class="pl-set"><span class="lflab">Covers</span><div class="chips wrap"><button class="chip" data-scopeoff aria-pressed="${!scopeOn(c.scope)}">All lectures</button><button class="chip" data-tofilt aria-pressed="${scopeOn(c.scope)}">${scopeOn(c.scope) ? `Only ${scopeText(c.scope)}` : 'Only some subjects or weeks…'}</button><button class="chip" data-pbl aria-pressed="${c.pbl}">+ PBL cases</button></div></div>
      ${outs.length ? html`<div class="pl-set"><span class="lflab">Left out</span><div class="chips wrap">${outs.map((l) => html`<button class="chip" data-back="${l.code}" title="Put it back in the plan">${l.code} ${isCase(l.code) ? '' : l.title} <b aria-hidden="true">＋</b><span class="sr"> put back</span></button>`)}${outs.length > 1 ? html`<button class="linkbtn" data-back="*">Put all back</button>` : ''}</div></div>` : ''}
      <div class="row" style="margin-top:16px"><button class="btn sm" data-keep>${icon('lock')} Keep every lecture on its day</button><button class="btn sm" data-reset>${icon('refresh')} Back to the automatic plan</button></div>
      <p class="small muted" style="margin:12px 0 0">What you place yourself stays on its day; the rest is shared out around it from your <a href="#/checklist">lecture checklist</a>. Revision starts with the lectures you answer worst.</p></section>`;
  };
  const filtPanel = () => { const f = filt(); const weeks = [...new Set(p.all.filter((l) => l.week).map((l) => l.week))].sort((x, y) => x - y);
    return html`<section class="card section plan-filt" id="filtbox" aria-label="Filters">
      <label class="field">Find a lecture or task<input type="search" id="pfind" value="${find}" placeholder="e.g. shoulder, 5.02, Dr. Juman" autocomplete="off"></label>
      <div id="lfbar"></div>
      <div class="lfbar" style="margin-top:0"><div class="lfrow"><span class="lflab">Week</span><div class="chips wrap"><button class="chip" data-fw="" aria-pressed="${!f.w.length}">All weeks</button>${weeks.map((w) => html`<button class="chip" data-fw="${w}" aria-pressed="${f.w.includes(w)}">${w}</button>`)}</div></div>
      <div class="lfrow"><span class="lflab">Show</span><div class="chips wrap">${SHOW.map(([v, t]) => html`<button class="chip" data-fk="${v}" aria-pressed="${f.k === v}">${t}</button>`)}</div></div>
      <div class="lfrow"><span class="lflab">Only</span><div class="chips wrap">${ONLY.map(([v, t]) => html`<button class="chip" data-fo="${v}" aria-pressed="${f.o.includes(v)}">${t}</button>`)}</div></div></div></section>`; };

  function draw() {
    for (const d of $$('details.plan-day[data-day]', el)) openDays.set(d.dataset.day, d.open);
    p = buildPlan(b, qs, bid, today);
    if (p.none) return mount(el, html`<h1>Study plan</h1><div class="note">The final exam date for this block is not announced yet, so there is nothing to plan towards. Use the <a href="#/checklist">lecture checklist</a> for now.</div>`);
    const head = html`<div class="spread"><div><h1>Study plan</h1><p class="muted">What to do each day until the final written exam on <b>${fmtDay(p.fw.date, { weekday: 'long', day: 'numeric', month: 'long' })}</b>. Change anything: drag a lecture to another day or tap its ⋯, change a day, or add your own tasks.</p></div></div>`;
    if (p.over) return mount(el, html`${head}<div class="note ok">The final written exam has passed. Well done for getting through it.</div>`);
    if (!p.days.length) return mount(el, html`${head}<div class="note ok"><b>Exam day.</b> No new material today: skim your missed questions and the high-yield files, eat, and arrive early. You’ve got this.</div>
      <div class="row" style="margin-top:14px"><a class="btn primary" href="#/practice">${icon('quiz')} Question bank</a><a class="btn" href="#/files">${icon('folder')} Files</a></div>`);
    if (sel) for (const id of [...sel]) if (!itemOf(id)) sel.delete(id);
    const un = p.unplaced;
    el.classList.toggle('pl-picking', !!sel);
    mount(el, html`${head}
      <div style="margin-top:16px">${contStrip(bid)}</div>
      <div class="grid stats section" style="margin-top:20px">
        <div class="card stat"><b>${p.d0}</b><span>${p.d0 === 1 ? 'day' : 'days'} to the final written</span></div>
        <div class="card stat"><b>${p.todo}</b><span>lectures still to study (of ${p.total}${scopeOn(p.cfg.scope) ? ' in this plan' : ''})</span></div>
        <div class="card stat"><b>${p.pace}</b><span>${p.todo ? `to study each day, for ${plural(p.studyDays, 'day')}` : 'all studied: revision only'}</span></div>
        <div class="card stat"><b>${p.revised}/${p.total}</b><span>revised</span></div>
      </div>
      <div class="row pl-tools" role="toolbar" aria-label="Plan tools"><button class="btn sm" data-panel="set" aria-expanded="${panel === 'set'}">${icon('gear')} Change the plan</button><button class="btn sm" id="filtbtn" data-panel="filt" aria-expanded="${panel === 'filt'}">${icon('search')} Filters</button><button class="btn sm" data-selmode aria-pressed="${!!sel}">${icon('check')} Select</button><button class="btn sm" data-undo ${past.list.length ? '' : 'disabled'}>${icon('redo')} Undo</button><button class="btn sm" id="share">${icon('share')} Share</button></div>
      ${panel === 'set' ? setPanel() : panel === 'filt' ? filtPanel() : ''}
      ${scopeOn(p.cfg.scope) ? html`<p class="pl-now">This plan covers only <b>${scopeText(p.cfg.scope)}</b>. <button class="linkbtn" data-scopeoff>Plan the whole block</button></p>` : ''}
      <div class="pl-now" id="fnow" hidden></div>
      ${strip()}
      ${un.length ? html`<div class="card pl-un"><b>${plural(un.length, 'lecture')} ${un.length === 1 ? 'does' : 'do'} not fit</b><p class="small muted">${!p.studyDays ? 'No study day is left in this plan.' : 'The days hold fewer lectures than you have left.'} ${un.map((l) => l.code).join(', ')}</p>
        <div class="row">${p.cfg.per ? html`<button class="btn sm primary" data-fit>Share them out evenly</button>` : ''}<button class="btn sm" data-selun>Place ${un.length === 1 ? 'it' : 'them'} on a day</button></div></div>` : ''}
      ${p.days.map(dayCard)}
      <div class="card plan-day" style="border-style:dashed"><b>${fmtDay(p.fw.date, { weekday: 'long', day: 'numeric', month: 'short' })}</b> <span class="pill bad">Final written exam</span></div>
      ${sel ? html`<div class="qbar pl-bulk"><b>${sel.size} selected</b><button class="btn sm primary" data-bmove ${sel.size ? '' : 'disabled'}>Move to…</button><button class="btn sm" data-btick ${sel.size ? '' : 'disabled'}>Tick done</button><button class="btn sm" data-bout ${sel.size ? '' : 'disabled'}>Leave out</button><button class="btn sm ghost" data-selmode>Close</button></div>` : ''}`);
    if (panel === 'filt') lfMount($('#lfbar', el), b, [...new Set(p.days.flatMap((d) => d.items).filter((x) => x.l).map((x) => x.l.code))], () => applyFilt(true));
    applyFilt();
  }

  // ----- dialogs
  const dayChips = (cur, attr = 'date') => p.days.map((d) => html`<button type="button" class="chip pl-dc k-${d.kind}" data-${attr}="${d.date}" aria-pressed="${d.date === cur}">${short(d.date)}<small> · ${d.kind === 'off' && !count(d) ? 'off' : count(d)}</small></button>`);
  const title = (t, sub) => html`<div class="spread pl-title"><h2 style="margin:0">${t}</h2><button class="btn ghost icon-btn" data-x aria-label="Close">${icon('x')}</button></div>${sub ? html`<p class="small muted" style="margin:0">${sub}</p>` : ''}`;
  const pop = (body, fn) => { const d = dialog(body, { className: 'mdlg' }); on(d, 'click', '[data-x]', () => d.close()); fn?.(d); return d; };
  function pickDay(head, fn) { pop(html`${title(head)}<div class="chips wrap">${dayChips(null)}</div>`, (d) => on(d, 'click', '[data-date]', (e, t) => { d.close(); fn(t.dataset.date); })); }
  function itemMenu(id) {
    const x = itemOf(id); const d0 = dayOf(id); if (!x) return;
    if (x.k === 't') return taskDialog(d0.date, x);
    const l = x.l; const at = (k) => dayOf(`${k}:${l.code}`)?.date; const ck = l.c; const i = d0.items.indexOf(x);
    const part = (k, t) => html`<details class="pl-part" ${k === x.k ? 'open' : ''}><summary><b>${t}</b>${at(k) ? html` <span class="small muted">now ${at(k) === today ? '' : 'on '}${said(at(k))}</span>` : ''}</summary><div class="chips wrap" style="margin-top:8px"><button type="button" class="chip" data-auto="${k}" aria-pressed="${!p.cfg.pin[`${k}:${l.code}`]}">Automatic</button>${dayChips(p.cfg.pin[`${k}:${l.code}`] ? at(k) : null, k)}</div></details>`;
    pop(html`${title(lname(l), l.date ? `${l.date > today ? 'Given' : 'Was given'} ${fmtDay(l.date)}${l.who ? ` · ${l.who}` : ''}` : '')}
      ${ck.s ? '' : part('s', 'Study it on')}${ck.r ? '' : part('r', 'Revise it on')}
      <div class="row"><button class="btn sm" data-up ${i > 0 ? '' : 'disabled'}>Move up</button><button class="btn sm" data-down ${i < d0.items.length - 1 ? '' : 'disabled'}>Move down</button><button class="btn sm danger" data-out>Leave out of the plan</button></div>`, (d) => {
      const go = (k) => (e, t) => { d.close(); const pid = `${k}:${l.code}`; const date = t.dataset[k]; edit((c) => place(c, [pid], date), `${k === 's' ? 'Study' : 'Revise'} ${date === today ? '' : 'on '}${said(date)}.${early([pid], date)}`); };
      on(d, 'click', '[data-s]', go('s')); on(d, 'click', '[data-r]', go('r'));
      on(d, 'click', '[data-auto]', (e, t) => { d.close(); edit((c) => { delete c.pin[`${t.dataset.auto}:${l.code}`]; }, 'The plan places it again'); });
      const shift = (n) => () => { d.close(); edit((c) => { const ids = d0.items.map((y) => y.id); ids.splice(i, 1); ids.splice(i + n, 0, id); c.seq[d0.date] = ids; c.pin[id] = d0.date; }); };
      on(d, 'click', '[data-up]', shift(-1)); on(d, 'click', '[data-down]', shift(1));
      on(d, 'click', '[data-out]', () => { d.close(); leaveOut([id]); });
    });
  }
  function dayMenu(date) {
    const x = p.days.find((d) => d.date === date); if (!x) return; const open = x.items.filter((y) => !y.done);
    pop(html`${title(`${dayName(date)} ${fmtDay(date, { day: 'numeric', month: 'short' })}`, `Now: ${KIND[x.kind][0].toLowerCase()}, ${plural(count(x), 'item')}`)}
      <div><b>This day is for</b><div class="chips wrap" style="margin-top:8px">${[['', 'Automatic'], ['study', 'Study'], ['rev', 'Revision'], ['off', 'Day off']].map(([v, t]) => html`<button type="button" class="chip" data-kind="${v}" aria-pressed="${(x.set || '') === v}">${t}</button>`)}</div></div>
      ${x.kind === 'study' || x.kind === 'rev' ? html`<label class="field" style="max-width:260px">Lectures on this day<select data-n>${opt('', 'Even share', x.n ?? '')}${Array.from({ length: 21 }, (_, n) => opt(n, n ? plural(n, 'lecture') : 'None', x.n ?? ''))}</select></label>` : ''}
      <div class="row"><button class="btn sm" data-dadd>${icon('plus')} Add</button>${open.length ? html`<button class="btn sm" data-all>Move everything to…</button><button class="btn sm" data-lock>${icon('lock')} Keep this day as it is</button>` : ''}<button class="btn sm" data-clear>${icon('refresh')} Back to automatic</button></div>`, (d) => {
      const wipe = (c) => { for (const [k, v] of Object.entries(c.pin)) if (v === date) delete c.pin[k]; delete c.seq[date]; };
      on(d, 'click', '[data-kind]', (e, t) => { d.close(); const k = t.dataset.kind; edit((c) => { const o = { ...(c.day[date] || {}) }; if (k) o.k = k; else delete o.k; if (k === 'off') { delete o.n; wipe(c); } if (Object.keys(o).length) c.day[date] = o; else delete c.day[date]; }, k === 'off' ? `${short(date)} is a day off. Its lectures moved to other days.` : `${short(date)} changed`); });
      d.querySelector('[data-n]')?.addEventListener('change', (e) => { d.close(); const v = e.target.value; edit((c) => { const o = { ...(c.day[date] || {}) }; if (v === '') delete o.n; else { o.n = +v; if (!o.k) o.k = x.kind; } if (Object.keys(o).length) c.day[date] = o; else delete c.day[date]; }, `${short(date)} changed`); });
      on(d, 'click', '[data-dadd]', () => { d.close(); addDialog(date); });
      on(d, 'click', '[data-all]', () => { d.close(); pickDay('Move everything to', (to) => move(open.map((y) => y.id), to)); });
      on(d, 'click', '[data-lock]', () => { d.close(); edit((c) => { for (const y of open) if (y.k !== 't') c.pin[y.id] = date; }, 'These lectures stay on this day'); });
      on(d, 'click', '[data-clear]', () => { d.close(); edit((c) => { wipe(c); delete c.day[date]; }, `${short(date)} is automatic again`); });
    });
  }
  const newId = () => store.uid();
  function addDialog(date) {
    let q = '';
    const where = (l) => { const s = dayOf('s:' + l.code)?.date; const r = dayOf('r:' + l.code)?.date; return l.out ? 'left out' : l.c.r ? 'studied and revised' : l.c.s ? (r ? `studied · revise ${short(r)}` : 'studied') : s ? `study ${short(s)}` : l.inPlan ? 'no day yet' : 'not in this plan'; };
    const listHTML = () => { const ls = p.all.filter((l) => !q || `${l.code} ${l.title} ${l.who || ''}`.toLowerCase().includes(q));
      return ls.length ? html`${ls.map((l) => { const here = dayOf('s:' + l.code)?.date === date || dayOf('r:' + l.code)?.date === date; return html`<button type="button" class="row-btn" data-lec="${l.code}" ${here ? 'disabled' : ''}><span class="sres-t"><b>${lname(l)}</b><small class="muted">${here ? 'on this day' : where(l)}</small></span>${icon(here ? 'check' : 'plus')}</button>`; })}` : html`<p class="muted small">No lecture matches.</p>`; };
    pop(html`${title(`Add to ${said(date)}`)}
      <form class="stack" data-tf><b>Your own task</b><div class="row" style="flex-wrap:nowrap"><input type="text" name="t" maxlength="120" placeholder="e.g. Redo the knee OSCE" aria-label="Your own task" style="flex:1"><button class="btn primary">Add</button></div>
        <label class="small pl-every"><input type="checkbox" name="every"> On every day until the exam, except days off</label></form>
      <div class="chips wrap">${IDEAS.map(([t, h]) => html`<button type="button" class="chip" data-idea="${h}">${t}</button>`)}</div>
      <div class="stack"><b>A lecture</b><input type="search" data-q placeholder="Find a lecture" aria-label="Find a lecture" autocomplete="off"><div class="pl-pick">${listHTML()}</div></div>`, (d) => {
      const list = d.querySelector('.pl-pick'); const every = d.querySelector('[name=every]');
      const addTask = (t, h) => { const ds = every.checked ? p.days.filter((x) => x.date >= date && x.kind !== 'off').map((x) => x.date) : [date];
        edit((c) => { for (const day of ds) { const id = newId(); c.tasks[id] = { d: day, t, ...(h ? { h } : {}), ...(ds.length > 1 ? { e: 1 } : {}) }; } }, ds.length > 1 ? `“${t}” added to ${ds.length} days` : `“${t}” added to ${said(date)}`); };
      d.querySelector('[data-tf]').addEventListener('submit', (e) => { e.preventDefault(); const i = e.target.elements.t; const t = i.value.trim(); if (!t) return i.focus(); addTask(t); i.value = ''; });
      on(d, 'click', '[data-idea]', (e, t) => addTask(t.textContent, t.dataset.idea));
      d.querySelector('[data-q]').addEventListener('input', (e) => { q = e.target.value.trim().toLowerCase(); mount(list, listHTML()); });
      on(d, 'click', '[data-lec]', (e, t) => { const l = p.all.find((x) => x.code === t.dataset.lec); if (!l) return;
        if (l.c.s && l.c.r) addTask(`Go over ${lname(l)}`, lhref(l));
        else { const id = `${l.c.s ? 'r' : 's'}:${l.code}`; edit((c) => place(c, [id], date), `${isCase(l.code) ? l.code : l.code + ' ' + l.title} added to ${said(date)}.${early([id], date)}`); }
        const y = list.scrollTop; mount(list, listHTML()); list.scrollTop = y; });
    });
  }
  function taskDialog(date, x) {
    pop(html`${title('Your task')}<form class="stack" data-tf><label class="field">Task<input type="text" name="t" maxlength="120" value="${x.t.t}" required></label></form>
      <div><b>Do it on</b><div class="chips wrap" style="margin-top:8px">${dayChips(date)}</div></div>
      <div class="row"><button class="btn sm primary" data-save>Save</button><button class="btn sm danger" data-del>${icon('trash')} Delete</button></div>`, (d) => {
      let to = date; const f = d.querySelector('[data-tf]');
      on(d, 'click', '[data-date]', (e, t) => { to = t.dataset.date; for (const c of d.querySelectorAll('[data-date]')) c.setAttribute('aria-pressed', String(c === t)); });
      const save = () => { const t = f.elements.t.value.trim(); if (!t) return f.elements.t.focus(); d.close(); if (t !== x.t.t || to !== date) edit((c) => { const y = c.tasks[x.tid]; if (y) { y.t = t; y.d = to; } }, 'Task saved'); };
      f.addEventListener('submit', (e) => { e.preventDefault(); save(); }); on(d, 'click', '[data-save]', save);
      on(d, 'click', '[data-del]', () => { d.close(); leaveOut([x.id]); });
    });
  }

  // ----- dragging a row by its grip (mouse, pen or finger): onto a day, between two rows, or onto the strip of days
  let drag = null;
  function dropAt(x, y) {
    const t = document.elementFromPoint(x, y); if (!t || !el.contains(t)) return null;
    const j = t.closest('[data-jump]'); if (j) return { date: j.dataset.jump, mark: j };
    const day = t.closest('[data-day]'); if (!day) return null;
    const r = t.closest('[data-row]');
    if (!r) return { date: day.dataset.day, mark: day };
    const box = r.getBoundingClientRect(); if (y < box.top + box.height / 2) return { date: day.dataset.day, before: r.dataset.row, mark: r, cls: 'drop-b' };
    let n = r.nextElementSibling; while (n && n.classList.contains('lf-off')) n = n.nextElementSibling;
    return { date: day.dataset.day, before: n?.dataset.row || null, mark: r, cls: 'drop-a', last: !n };
  }
  const unmark = () => { for (const m of $$('.drop-on, .drop-a, .drop-b', el)) m.classList.remove('drop-on', 'drop-a', 'drop-b'); };
  const stopDrag = () => { if (!drag) return; cancelAnimationFrame(drag.raf); drag.ghost?.remove(); drag.row.classList.remove('dragging'); unmark(); document.body.classList.remove('pl-dragging'); drag = null; };
  const over = () => { if (!drag?.ghost) return; unmark(); drag.to = dropAt(drag.x, drag.y); drag.to?.mark.classList.add(drag.to.cls || 'drop-on'); };
  const roll = () => { if (!drag) return; const h = window.innerHeight; const dy = drag.y < 90 ? (drag.y - 90) / 6 : drag.y > h - 90 ? (drag.y - h + 90) / 6 : 0; if (dy && drag.ghost) { window.scrollBy(0, dy); over(); } drag.raf = requestAnimationFrame(roll); };
  el.addEventListener('pointerdown', (e) => {
    const g = e.target.closest('[data-drag]'); if (!g || e.button) return; e.preventDefault(); stopDrag();
    drag = { id: g.dataset.drag, row: g.closest('[data-row]'), x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, pid: e.pointerId }; drag.raf = requestAnimationFrame(roll);
  });
  const onMove = (e) => {
    if (!drag || e.pointerId !== drag.pid) return; drag.x = e.clientX; drag.y = e.clientY;
    if (!drag.ghost) { if (Math.hypot(drag.x - drag.x0, drag.y - drag.y0) < 5) return;
      drag.ghost = document.createElement('div'); drag.ghost.className = 'pl-ghost'; drag.ghost.textContent = $('.ttl', drag.row).textContent; document.body.append(drag.ghost); drag.row.classList.add('dragging'); document.body.classList.add('pl-dragging'); }
    drag.ghost.style.transform = `translate(${drag.x + 12}px, ${drag.y + 8}px)`; over();
  };
  const onUp = (e) => {
    if (!drag || e.pointerId !== drag.pid) return; const { id, to, ghost } = drag; const ok = ghost && to && to.before !== id; stopDrag(); if (!ok) return;
    const from = dayOf(id)?.date; if (from === to.date && to.last && dayOf(id).items.at(-1).id === id) return;
    edit((c) => { place(c, [id], to.date, to.before || null); if (to.last && !c.seq[to.date]) { const d = p.days.find((x) => x.date === to.date); c.seq[to.date] = [...d.items.map((x) => x.id).filter((x) => x !== id), id]; } }, from === to.date ? '' : `Moved to ${said(to.date)}.${early([id], to.date)}`);
  };
  const onKey = (e) => { if (e.key === 'Escape') stopDrag(); };
  document.addEventListener('pointermove', onMove); document.addEventListener('pointerup', onUp); document.addEventListener('pointercancel', stopDrag); document.addEventListener('keydown', onKey);

  // ----- clicks
  draw();
  const act = (s, fn) => on(el, 'click', s, fn);
  const panelTo = (v) => { panel = panel === v ? '' : v; redraw(); };
  act('#share', () => { if (p.days?.length) shareOrCopy({ title: 'My study plan', text: `B15 Study · ${b.block.short} plan\n${p.d0} days to the final written, ${p.todo} lectures left (${p.pace} a day)\n` + p.days.slice(0, 7).map((d) => `${dayName(d.date)}: ${d.items.map((x) => (x.k === 't' ? x.t.t : x.l.code + (x.k === 'r' && d.kind !== 'rev' ? ' (revise)' : ''))).join(', ') || (d.kind === 'off' ? 'day off' : 'questions and rest')}${d.kind === 'rev' ? ' (revision)' : ''}`).join('\n') }); });
  act('[data-tick]', (e, t) => { tick(t.dataset.tick); redraw(); });
  act('[data-panel]', (e, t) => panelTo(t.dataset.panel));
  act('[data-item]', (e, t) => itemMenu(t.dataset.item));
  act('[data-daymenu]', (e, t) => { e.preventDefault(); dayMenu(t.dataset.daymenu); });
  act('[data-add]', (e, t) => addDialog(t.dataset.add));
  act('[data-jump]', (e, t) => { const d = $(`[data-day="${t.dataset.jump}"]`, el); if (!d) return; d.classList.remove('lf-off'); d.open = true; d.scrollIntoView({ block: 'start', behavior: 'smooth' }); });
  act('[data-undo]', () => { const v = past.list.pop(); if (v == null) return; store.set(`plan:${bid}`, JSON.parse(v)); redraw(); toast('Undone'); });
  // settings
  on(el, 'change', '[data-set]', (e, t) => edit((c) => { c[t.dataset.set] = t.dataset.set === 'end' ? t.value : +t.value; }));
  act('[data-ord]', (e, t) => edit((c) => { c.order = t.dataset.ord; }));
  act('[data-wd]', (e, t) => edit((c) => { const n = +t.dataset.wd; c.wd = c.wd.includes(n) ? c.wd.filter((x) => x !== n) : [...c.wd, n]; }));
  act('[data-pbl]', () => edit((c) => { c.pbl = !c.pbl; }));
  act('[data-back]', (e, t) => edit((c) => { if (t.dataset.back === '*') c.out = {}; else delete c.out[t.dataset.back]; }, 'Back in the plan'));
  act('[data-keep]', () => edit((c) => { for (const d of p.days) for (const x of d.items) if (x.k !== 't' && !x.done) c.pin[x.id] = d.date; }, 'Every lecture now stays on its day'));
  act('[data-fit]', () => edit((c) => { c.per = 0; }, 'Shared out evenly'));
  act('[data-reset]', async () => { if (await confirmBox('Back to the automatic plan?', 'Your moves, days off, left-out lectures and choices are cleared. Your ticks and your own tasks stay. You can undo this.', { ok: 'Clear them' })) edit((c) => { Object.assign(c, { rev: 2, order: 'hot', per: 0, end: '', wd: [], pbl: false, scope: { d: [], x: '', w: [] }, out: {}, pin: {}, day: {}, seq: {} }); }, 'The plan is automatic again'); });
  // what the plan covers
  act('[data-scopeoff]', () => { if (scopeOn(p.cfg.scope)) edit((c) => { c.scope = { d: [], x: '', w: [] }; }, 'The plan covers the whole block'); });
  act('[data-tofilt]', () => { panel = 'filt'; redraw(); toast('Pick subjects, an exam or weeks, then tap “Plan only these”'); });
  act('[data-scope]', () => { const s = lfGet(); const f = filt(); edit((c) => { c.scope = { d: s.d.length ? s.d : c.scope.d, x: s.x || c.scope.x, w: f.w.length ? f.w : c.scope.w }; }, 'The plan now covers only these'); lfSet({ d: [], x: '' }); setFilt({ ...f, w: [] }); redraw(); });
  // filters
  const refilt = () => { setFilt(f0); for (const c of $$('[data-fw]', el)) c.setAttribute('aria-pressed', String(c.dataset.fw === '' ? !f0.w.length : f0.w.includes(+c.dataset.fw))); for (const c of $$('[data-fk]', el)) c.setAttribute('aria-pressed', String(c.dataset.fk === f0.k)); for (const c of $$('[data-fo]', el)) c.setAttribute('aria-pressed', String(f0.o.includes(c.dataset.fo))); applyFilt(true); };
  let f0 = filt(); const flip = (a, v) => (a.includes(v) ? a.filter((x) => x !== v) : [...a, v]);
  act('[data-fw]', (e, t) => { f0 = filt(); f0.w = t.dataset.fw === '' ? [] : flip(f0.w, +t.dataset.fw); refilt(); });
  act('[data-fk]', (e, t) => { f0 = filt(); f0.k = t.dataset.fk; refilt(); });
  act('[data-fo]', (e, t) => { f0 = filt(); f0.o = flip(f0.o, t.dataset.fo); refilt(); });
  act('[data-fclear]', () => { lfSet({ d: [], x: '' }); setFilt({ k: '', o: [], w: [] }); find = ''; redraw(); });
  on(el, 'input', '#pfind', debounce((e, t) => { find = t.value.trim().toLowerCase(); applyFilt(true); }, 150));
  // several at once
  act('[data-selmode]', () => { sel = sel ? null : new Set(); redraw(); });
  act('[data-selshown]', () => { sel = new Set(movable(p.days.flatMap((d) => d.items).filter(match).map((x) => x.id))); redraw(); });
  act('[data-selun]', () => pickDay('Place on', (to) => { const here = p.days.find((d) => d.date === to).items.filter((x) => !x.done && x.k !== 't').map((x) => x.id); edit((c) => place(c, [...here, ...p.unplaced.map((l) => 's:' + l.code)], to), `Placed on ${said(to)}`); }));
  on(el, 'change', '[data-sel]', (e, t) => { if (t.checked) sel.add(t.dataset.sel); else sel.delete(t.dataset.sel); const bar = $('.pl-bulk', el); $('b', bar).textContent = `${sel.size} selected`; for (const x of $$('[data-bmove],[data-btick],[data-bout]', bar)) x.disabled = !sel.size; });
  act('[data-bmove]', () => { const ids = [...sel]; pickDay(`Move ${plural(ids.length, 'item')} to`, (to) => { sel = null; move(ids, to); }); });
  act('[data-bout]', () => { const ids = [...sel]; sel = null; leaveOut(ids); });
  act('[data-btick]', () => { const ids = [...sel]; sel = null; for (const id of ids) if (!itemOf(id)?.done) tick(id); redraw(); toast(`${plural(ids.length, 'item')} ticked`); });
  return () => { stopDrag(); document.removeEventListener('pointermove', onMove); document.removeEventListener('pointerup', onUp); document.removeEventListener('pointercancel', stopDrag); document.removeEventListener('keydown', onKey); };
}
