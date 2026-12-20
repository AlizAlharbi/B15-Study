// Daily study plan up to the final written exam. Nothing is stored except two choices (revision days, order):
// the plan is rebuilt from the lecture checklist every time, so it always matches what is really left.
import * as store from '../store.js';
import { html, mount, icon, on, $, pct, fmtDay, localISO, parseDay, daysBetween, shareOrCopy } from '../ui.js';
import { block, questions, aiQuestions } from './common.js';
import { contStrip } from './continue.js';
import { codesMatch } from './lectures.js';
import { dueCount } from './flashcards.js';

const addDays = (iso, n) => { const d = parseDay(iso); d.setDate(d.getDate() + n); return localISO(d); };
const isObj = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
export const planCfg = (bid) => { const c = store.get(`plan:${bid}`, {}); return { rev: 2, order: 'hot', ...(isObj(c) ? c : {}) }; };

/** Spreads what is left over the days before the exam. */
export function buildPlan(b, qs, bid, today = localISO()) {
  const fw = b.block.exams.find((e) => e.id === 'final' && e.date);
  if (!fw) return { none: true };
  const d0 = daysBetween(today, fw.date);
  const cfg = planCfg(bid); const ckAll = store.get(`check:${bid}`, {}); const ck = isObj(ckAll) ? ckAll : {}; const qst = store.qstat(bid);
  const lecs = b.lectures.filter((l) => l.date).map((l, i) => {
    const mine = qs.filter((q) => codesMatch(q.lec, l.code)); const seen = mine.filter((q) => qst[q.id]?.a);
    return { ...l, i, occ: mine.reduce((a, q) => a + q.n, 0), nq: mine.length, seen: seen.length, right: seen.filter((q) => !qst[q.id].wrongLast).length, c: ck[l.code] || {} };
  });
  const base = { fw, d0, cfg, total: lecs.length, studied: lecs.filter((l) => l.c.s).length, revised: lecs.filter((l) => l.c.r).length };
  if (d0 < 0) return { ...base, over: true, days: [] };
  const days = []; for (let k = 0; k < d0; k++) days.push(addDays(today, k)); // today … the day before the exam
  const todo = lecs.filter((l) => !l.c.s);
  todo.sort(cfg.order === 'sched' ? (a, b2) => a.i - b2.i : (a, b2) => b2.occ - a.occ || a.i - b2.i);
  const revN = todo.length ? Math.min(Math.max(0, +cfg.rev || 0), Math.max(0, days.length - 1)) : days.length;
  const studyDays = days.slice(0, days.length - revN); const revDays = days.slice(days.length - revN);
  const plan = [];
  // 1) finish studying: an even share each day; a lecture is never placed before the day it is given
  let rest = [...todo];
  studyDays.forEach((d, k) => {
    const done = d === today ? lecs.filter((l) => l.c.s && l.c.sAt === today) : [];
    const quota = Math.ceil((rest.length + done.length) / (studyDays.length - k)) - done.length;
    const pick = rest.filter((l) => l.date <= d).slice(0, Math.max(0, quota));
    rest = rest.filter((l) => !pick.includes(l));
    plan.push({ date: d, kind: 'study', lecs: pick, done });
  });
  if (rest.length && plan.length) plan[plan.length - 1].lecs.push(...rest);
  // 2) revise: weakest first (from your answers), then the most examined
  const weak = (l) => (l.seen >= 3 ? l.right / l.seen : 0.6);
  let rv = lecs.filter((l) => !l.c.r).sort((a, b2) => weak(a) - weak(b2) || b2.occ - a.occ);
  revDays.forEach((d, k) => {
    const done = d === today ? lecs.filter((l) => l.c.r && l.c.rAt === today) : [];
    const quota = Math.ceil((rv.length + done.length) / (revDays.length - k)) - done.length;
    const pick = rv.slice(0, Math.max(0, quota)); rv = rv.slice(pick.length);
    plan.push({ date: d, kind: 'rev', lecs: pick, done });
  });
  return { ...base, days: plan, todo: todo.length, studyDays: studyDays.length, revDays: revDays.length, pace: studyDays.length ? Math.ceil(todo.length / studyDays.length) : 0 };
}

export async function render(el) {
  const [b, qs, ai] = await Promise.all([block(), questions(), aiQuestions()]);
  const bid = b.block.id; const today = localISO();
  // each lecture's questions as the question bank and AI practice count them (done = answered anywhere on the site),
  // and how far Teach me got: the links carry on where you stopped
  const aiOf = (code) => ai.filter((q) => q.lec === code || codesMatch(q.lec, code));
  const teachAt = () => { const t = store.get(`teach:${bid}`, {}); return t && typeof t === 'object' ? t : {}; };
  const due = await dueCount(bid).catch(() => 0);
  const lecRow = (l, kind, done) => {
    const acc = l.seen >= 3 ? pct(l.right, l.seen) : null;
    return html`<div class="ck-row ${done ? 'all' : ''}"><div><a class="ttl" href="#/lecture/${encodeURIComponent(l.code)}">${l.code} · ${l.title}</a>
      <div class="small muted">${l.occ ? html`<span class="pill ${l.occ >= 25 ? 'bad' : l.occ >= 12 ? 'warn' : ''}">${l.occ}× in past exams</span> ` : ''}${acc != null ? html`<span class="pill ${acc >= 70 ? 'ok' : acc >= 50 ? 'warn' : 'bad'}">you: ${acc}% right</span> ` : ''}${l.date > today ? html`<span class="pill">given ${fmtDay(l.date, { weekday: 'short', day: 'numeric', month: 'short' })}</span> ` : ''}${qLinks(l)}</div></div>
      <div class="row" style="gap:8px;flex-wrap:nowrap"><button class="tick ${kind === 'rev' ? 'rev' : ''}" data-tick="${kind === 'rev' ? 'r' : 's'}" data-c="${l.code}" aria-pressed="${String(!!done)}" aria-label="${kind === 'rev' ? 'Revised' : 'Studied'} ${l.title}">${icon('check')} ${kind === 'rev' ? 'Revised' : 'Studied'}</button></div></div>`;
  };
  const qLinks = (l) => {
    const qst = store.qstat(bid); const a = aiOf(l.code); const aDone = a.filter((q) => qst[q.id]?.a).length; const tp = teachAt()[l.code];
    const go = (done, n) => (done >= n ? 'Again' : done ? 'Continue' : 'Start');
    return html`<span class="plan-qs">${l.nq ? html`<a href="#/practice/${encodeURIComponent(l.code)}" title="Opens at the first question you have not done">Past papers ${l.seen}/${l.nq} done · ${go(l.seen, l.nq)}</a>` : ''}${a.length ? html`<a href="#/aiq/${encodeURIComponent(a[0].lec)}" title="Opens at the first question you have not done">AI questions ${aDone}/${a.length} · ${go(aDone, a.length)}</a>` : ''}<a href="#/teach/${encodeURIComponent(l.code)}">Teach me${tp?.done ? ' · done' : tp?.i ? ' · carry on' : ''}</a></span>`;
  };
  const dayName = (d) => (d === today ? 'Today' : daysBetween(today, d) === 1 ? 'Tomorrow' : fmtDay(d, { weekday: 'long' }));
  function draw() {
    const p = buildPlan(b, qs, bid, today);
    if (p.none) return mount(el, html`<h1>Study plan</h1><div class="note">The final exam date for this block is not announced yet, so there is nothing to plan towards. Use the <a href="#/checklist">lecture checklist</a> for now.</div>`);
    const head = html`<div class="spread"><div><h1>Study plan</h1><p class="muted">What to do each day until the final written exam on <b>${fmtDay(p.fw.date, { weekday: 'long', day: 'numeric', month: 'long' })}</b>. It is rebuilt from your <a href="#/checklist">lecture checklist</a>, so it always shows what is really left.</p></div>
      <div class="row"><button class="btn sm" id="share">${icon('share')} Share</button></div></div>`;
    if (p.over) return mount(el, html`${head}<div class="note ok">The final written exam has passed. Well done for getting through it.</div>`);
    if (!p.days.length) return mount(el, html`${head}<div class="note ok"><b>Exam day.</b> No new material today: skim your missed questions and the high-yield files, eat, and arrive early. You’ve got this.</div>
      <div class="row" style="margin-top:14px"><a class="btn primary" href="#/practice">${icon('quiz')} Question bank</a><a class="btn" href="#/files">${icon('folder')} Files</a></div>`);
    const t = p.days[0]; const tDone = t.done.length; const tAll = t.lecs.length + tDone;
    mount(el, html`${head}
      <div style="margin-top:16px">${contStrip(bid)}</div>
      <div class="grid stats section" style="margin-top:20px">
        <div class="card stat"><b>${p.d0}</b><span>${p.d0 === 1 ? 'day' : 'days'} to the final written</span></div>
        <div class="card stat"><b>${p.todo}</b><span>lectures still to study (of ${p.total})</span></div>
        <div class="card stat"><b>${p.pace}</b><span>${p.todo ? `a day finishes them in ${p.studyDays} ${p.studyDays === 1 ? 'day' : 'days'}` : 'all studied: revision only'}</span></div>
        <div class="card stat"><b>${p.revised}/${p.total}</b><span>revised</span></div>
      </div>
      <section class="card section plan-set"><div class="row" style="align-items:end;gap:18px">
        <label class="field" style="max-width:250px">Days kept for revision before the exam<select id="prev">${[0, 1, 2, 3, 4, 5].map((n) => html`<option value="${n}" ${+p.cfg.rev === n ? 'selected' : ''}>${n === 0 ? 'None' : n + (n === 1 ? ' day' : ' days')}</option>`)}</select></label>
        <div><div class="small" style="font-weight:650;margin-bottom:6px" id="lb-ord">Study order</div><div class="seg" role="group" aria-labelledby="lb-ord"><button data-ord="hot" aria-pressed="${p.cfg.order !== 'sched'}">Most examined first</button><button data-ord="sched" aria-pressed="${p.cfg.order === 'sched'}">Lecture order</button></div></div></div>
        <p class="small muted" style="margin:10px 0 0">“Most examined first” puts the lectures with the most past-exam questions early, so if time runs short the high-yield ones are already done. Revision days start with the lectures you answer worst.</p></section>
      ${p.days.map((d, k) => { const n = d.lecs.length + d.done.length; return html`<details class="card plan-day ${k === 0 ? 'now' : ''}" ${k < 2 ? 'open' : ''} style="margin-top:14px"><summary><span class="spread"><span><b>${dayName(d.date)}</b> <span class="muted small">${fmtDay(d.date, { day: 'numeric', month: 'short' })}</span></span><span class="row" style="gap:8px"><span class="pill ${d.kind === 'rev' ? 'info' : 'block'}">${d.kind === 'rev' ? 'Revision' : 'Study'}</span><span class="pill ${k === 0 && n && !d.lecs.length ? 'ok' : ''}">${k === 0 && d.done.length ? `${d.done.length}/${n} done` : `${n} ${n === 1 ? 'lecture' : 'lectures'}`}</span></span></span></summary>
        ${n ? html`<div style="margin-top:6px">${d.done.map((l) => lecRow(l, d.kind, true))}${d.lecs.map((l) => lecRow(l, d.kind, false))}</div>` : html`<p class="muted small" style="margin:10px 0 0">Nothing left for this day. Use it for questions or rest.</p>`}
        ${k === 0 ? html`<div class="row" style="margin-top:12px">${tAll && !t.lecs.length ? html`<span class="pill ok">Today’s lectures are done</span>` : ''}<a class="btn sm" href="#/flashcards">${icon('cards')} Flashcards${due ? ` · ${due} due` : ''}</a><a class="btn sm" href="#/exam">${icon('clock')} Timed exam</a></div>` : ''}</details>`; })}
      <div class="card plan-day" style="margin-top:14px;border-style:dashed"><b>${fmtDay(p.fw.date, { weekday: 'long', day: 'numeric', month: 'short' })}</b> <span class="pill bad">Final written exam</span></div>`);
    $('#share', el)?.addEventListener('click', () => shareOrCopy({ title: 'My study plan', text: `B15 Study · ${b.block.short} plan\n${p.d0} days to the final written, ${p.todo} lectures left (${p.pace} a day)\n` + p.days.slice(0, 4).map((d) => `${dayName(d.date)}: ${[...d.done, ...d.lecs].map((l) => l.code).join(', ') || 'questions and rest'}${d.kind === 'rev' ? ' (revision)' : ''}`).join('\n') }));
  }
  draw();
  const redraw = () => { const open = [...el.querySelectorAll('details.plan-day')].map((d) => d.open); const y = window.scrollY; el.classList.add('noanim'); draw(); el.querySelectorAll('details.plan-day').forEach((d, k) => { if (open[k] != null) d.open = open[k]; }); window.scrollTo({ top: y }); };
  on(el, 'click', '[data-tick]', (e, t) => { store.tickLecture(bid, t.dataset.c, t.dataset.tick); redraw(); });
  on(el, 'click', '[data-ord]', (e, t) => { store.set(`plan:${bid}`, { ...planCfg(bid), order: t.dataset.ord }); redraw(); });
  on(el, 'change', '#prev', (e, t) => { store.set(`plan:${bid}`, { ...planCfg(bid), rev: +t.value }); redraw(); });
}
