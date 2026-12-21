// The study plan's engine: spreads what is left over the days before the final written exam, around whatever the
// student has changed by hand. No page code here; js/views/plan.js draws it, Home, Continue and the To do card read it.
//
// Everything a student changes is one synced record, plan:<block>:
//   rev      days kept for revision before the exam            order  'hot' | 'sched' | 'weak' | 'new'
//   per      most lectures on a study day (0 = even share)     end    last day the plan may use ('' = the day before)
//   wd       weekdays off, 0 = Sunday                          pbl    PBL cases are planned too
//   scope    { d: subjects, x: exam, w: weeks } the plan is limited to (empty = the whole block)
//   out      { code: 1 } lectures left out                     day    { date: { k: 'study'|'rev'|'off', n: lectures } }
//   pin      { 's:<code>' | 'r:<code>': date } placed by hand: s = study it, r = revise it
//   seq      { date: [item ids] } the order of a day, once the student has changed it
//   tasks    { id: { d: date, t: text, h: link, ok: day ticked, e: 1 when it is on every day } } the student's own tasks
// Whatever is not placed by hand is worked out again each time from the lecture checklist, so it matches what is left.
import * as store from './store.js';
import { localISO, parseDay, daysBetween } from './ui.js';
import { lfMatch } from './lecfilter.js';

const isObj = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const obj = (v) => (isObj(v) ? v : {});
const list = (v) => (Array.isArray(v) ? v : []);
const int = (v, d, max) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n >= 0 ? Math.min(n, max) : d; };
const codesMatch = (bankCode, code) => bankCode.split(' + ').includes(code);
export const addDays = (iso, n) => { const d = parseDay(iso); d.setDate(d.getDate() + n); return localISO(d); };
export const isCase = (code) => /^Case \d+$/.test(code);

export function planCfg(bid) {
  const c = obj(store.get(`plan:${bid}`, {})); const s = obj(c.scope);
  return { rev: int(c.rev, 2, 30), order: ['sched', 'weak', 'new'].includes(c.order) ? c.order : 'hot', per: int(c.per, 0, 30), end: typeof c.end === 'string' ? c.end : '',
    wd: list(c.wd).filter((x) => x >= 0 && x <= 6), pbl: !!c.pbl, scope: { d: list(s.d), x: typeof s.x === 'string' ? s.x : '', w: list(s.w) },
    out: obj(c.out), pin: obj(c.pin), day: obj(c.day), seq: obj(c.seq), tasks: obj(c.tasks) };
}
/** Change the plan: fn edits the settings in place. What belongs to past days and is finished with is dropped. */
export function savePlan(bid, fn, today = localISO()) {
  const c = planCfg(bid); fn(c);
  for (const m of [c.day, c.seq]) for (const d of Object.keys(m)) if (d < today) delete m[d];
  for (const [id, t] of Object.entries(c.tasks)) if (!isObj(t) || (t.ok && t.ok < today) || (t.e && !t.ok && t.d < today)) delete c.tasks[id];
  const ck = obj(store.get(`check:${bid}`, {}));
  for (const [id, d] of Object.entries(c.pin)) if (typeof d !== 'string' || (d < today && obj(ck[id.slice(2)])[id[0]])) delete c.pin[id];
  store.set(`plan:${bid}`, c); return c;
}
export const scopeOn = (s) => !!(s.d.length || s.x || s.w.length);
const inScope = (b, l, s) => (!s.w.length || s.w.includes(l.week)) && lfMatch(b, l.code, s);

/**
 * The plan: { fw: the exam, d0: days to it, days: [day …], all: every lecture, unplaced, … }, or { none } without a date.
 * A day is { date, kind: 'study'|'rev'|'off'|'free', items, lecs, done, tasks }. An item is { id, k: 's'|'r'|'t', done, … }:
 * a lecture item holds its lecture as `l`, a task its record as `t`.
 */
export function buildPlan(b, qs, bid, today = localISO()) {
  const fw = b.block.exams.find((e) => e.id === 'final' && e.date);
  if (!fw) return { none: true };
  const d0 = daysBetween(today, fw.date); const cfg = planCfg(bid);
  const ck = obj(store.get(`check:${bid}`, {})); const qst = store.qstat(bid);
  const all = b.lectures.filter((l) => l.date || isCase(l.code)).map((l, i) => {
    const mine = qs.filter((q) => codesMatch(q.lec, l.code)); const seen = mine.filter((q) => qst[q.id]?.a);
    const x = { ...l, i, occ: mine.reduce((a, q) => a + q.n, 0), nq: mine.length, seen: seen.length, right: seen.filter((q) => !qst[q.id].wrongLast).length, c: obj(ck[l.code]) };
    const placed = cfg.pin['s:' + l.code] || cfg.pin['r:' + l.code]; // put on a day by hand: planned even outside the chosen part
    x.out = !!cfg.out[l.code]; x.inPlan = !x.out && !!(placed || ((!isCase(l.code) || cfg.pbl) && inScope(b, l, cfg.scope)));
    return x;
  });
  const lecs = all.filter((l) => l.inPlan);
  const base = { fw, d0, cfg, all, total: lecs.length, studied: lecs.filter((l) => l.c.s).length, revised: lecs.filter((l) => l.c.r).length, unplaced: [], days: [] };
  if (d0 < 0) return { ...base, over: true };

  // ----- the days: study, revision, off, or free (after the day the student wants to finish by)
  const days = []; for (let k = 0; k < d0; k++) days.push(addDays(today, k)); // today … the day before the exam
  const todo = lecs.filter((l) => !l.c.s);
  const plan = days.map((date) => {
    const o = obj(cfg.day[date]); const set = ['study', 'rev', 'off'].includes(o.k) ? o.k : null;
    const kind = set || (cfg.wd.includes(parseDay(date).getDay()) ? 'off' : cfg.end >= today && date > cfg.end ? 'free' : null);
    return { date, kind, set, n: o.n == null || kind === 'off' || kind === 'free' ? null : int(o.n, null, 30), lecs: [], done: [], tasks: [] };
  });
  const auto = plan.filter((d) => !d.kind);
  const revN = todo.length ? Math.max(0, Math.min(cfg.rev - plan.filter((d) => d.kind === 'rev').length, auto.length - (plan.some((d) => d.kind === 'study') ? 0 : 1))) : auto.length;
  auto.forEach((d, k) => { d.kind = k < auto.length - revN ? 'study' : 'rev'; });
  const byDate = new Map(plan.map((d) => [d.date, d]));

  // ----- what is already decided: ticked today, or placed by hand
  const t0 = plan[0]; const free = { s: [], r: [] };
  if (t0) for (const l of lecs) {
    if (l.c.r && l.c.rAt === today) t0.done.push({ ...l, k: 'r' });
    else if (l.c.s && l.c.sAt === today) t0.done.push({ ...l, k: 's' });
  }
  const settle = (l, k) => {
    const p = cfg.pin[`${k}:${l.code}`]; const d = byDate.get(p);
    if (d) { d.lecs.push({ ...l, k, pin: true }); return; }
    free[k].push({ ...l, k, late: p && p < today ? p : null }); // its day has passed: back in the queue, at the front
  };
  for (const l of todo) settle(l, 's');
  for (const l of lecs) if (!l.c.r) settle(l, 'r');

  // ----- the rest: an even share each day, around what is already there
  const weak = (l) => (l.seen >= 3 ? l.right / l.seen : 0.6); // too few answers to judge: in the middle
  const late = (x, y) => (y.late ? 1 : 0) - (x.late ? 1 : 0);
  const by = { sched: (x, y) => x.i - y.i, new: (x, y) => (y.date || '').localeCompare(x.date || '') || x.i - y.i, weak: (x, y) => weak(x) - weak(y) || y.occ - x.occ || x.i - y.i, hot: (x, y) => y.occ - x.occ || x.i - y.i }[cfg.order];
  const held = (d) => d.lecs.length + d.done.filter((l) => l.k === 'r' || d.kind === 'study').length; // studying today does not use up a revision day
  const spread = (slots, rest, cap, can) => {
    slots.forEach((d, k) => {
      // the lowest level that takes everything left, counting what the student already put on each day
      const left = slots.slice(k); const open = left.filter((x) => x.n == null);
      const need = rest.length - left.reduce((a, x) => a + (x.n == null ? 0 : Math.max(0, x.n - held(x))), 0);
      const share = () => { let n = 0; while (open.reduce((a, x) => a + Math.max(0, n - held(x)), 0) < need) n++; return n; };
      const want = d.n != null ? d.n : cap ? Math.min(cap, share()) : share();
      const pick = rest.filter((l) => can(l, d.date)).slice(0, Math.max(0, want - held(d)));
      d.lecs.push(...pick); rest = rest.filter((l) => !pick.includes(l));
    });
    return rest;
  };
  // 1) study: never before the day the lecture is given
  const studyDays = plan.filter((d) => d.kind === 'study');
  for (const l of spread(studyDays, free.s.sort((x, y) => late(x, y) || by(x, y)), cfg.per, (l, d) => !l.date || l.date <= d)) {
    // given after the last study day: on the first open day from then on; otherwise there is no room under the student's limits
    const d = studyDays.length && !studyDays.some((x) => !l.date || x.date >= l.date) && plan.find((x) => x.date >= l.date && (x.kind === 'study' || x.kind === 'rev') && x.n == null);
    if (d) d.lecs.push(l); else base.unplaced.push(l);
  }
  // 2) revise: only what is studied by then, weakest first (from the answers), then the most examined
  const when = new Map(); for (const d of plan) for (const l of d.lecs) if (l.k === 's') when.set(l.code, d.date);
  const revDays = plan.filter((d) => d.kind === 'rev');
  const noRev = spread(revDays, free.r.sort((x, y) => late(x, y) || weak(x) - weak(y) || y.occ - x.occ || x.i - y.i), 0, (l, d) => l.c.s || (when.get(l.code) || l.date || '') <= d);

  // ----- the student's own tasks (one not ticked on its day moves to today), then the order of each day
  for (const [id, t] of Object.entries(cfg.tasks)) {
    if (!isObj(t) || !t.t || (t.e && !t.ok && t.d < today)) continue; // a missed daily one does not pile up: today has its own
    const d = byDate.get(t.ok ? (t.ok === today || t.d >= today ? t.d < today ? today : t.d : '') : t.d < today ? today : t.d);
    if (d) d.tasks.push({ id: 't:' + id, k: 't', tid: id, t, done: !!t.ok, late: !t.ok && t.d < today ? t.d : null });
  }
  for (const d of plan) {
    const it = (l, done) => ({ id: `${l.k}:${l.code}`, k: l.k, l, done, pin: !!l.pin, late: l.late || null });
    d.items = [...d.done.map((l) => it(l, true)), ...d.lecs.map((l) => it(l, false)), ...d.tasks];
    const seq = list(cfg.seq[d.date]);
    if (seq.length) { const at = (x) => { const k = seq.indexOf(x.id); return k < 0 ? 1e6 : k; }; d.items.sort((x, y) => at(x) - at(y)); }
  }
  const usable = studyDays.length;
  return { ...base, days: plan, todo: todo.length, studyDays: usable, revDays: revDays.length, noRev: revDays.length ? noRev.length : 0,
    pace: usable ? Math.ceil((todo.length - base.unplaced.length) / usable) : 0 };
}
