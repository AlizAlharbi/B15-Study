// Weekly report card: the last 7 days (or any earlier week) in numbers, from what this account saved. Printable as a
// PDF, which is also "Export my progress" (the whole-block summary is printed under the week).
import * as store from '../store.js';
import { html, mount, icon, on, localISO, fmtDay, parseDay, pct, fmtTime } from '../ui.js';
import { block, questions } from './common.js';

const addDays = (iso, n) => { const d = parseDay(iso); d.setDate(d.getDate() + n); return localISO(d); };
export function weekStats(bid, end = localISO()) {
  const start = addDays(end, -6); const inW = (iso) => iso >= start && iso <= end; const tsIn = (t) => inW(localISO(new Date(t)));
  const day = store.dayLog(bid); let q = 0, f = 0, active = 0; for (const [d, x] of Object.entries(day)) if (inW(d)) { q += x.q || 0; f += x.f || 0; if ((x.q || 0) + (x.f || 0)) active++; }
  const log = Object.values(store.answerLog(bid)).filter((e) => tsIn(e.at));
  const secs = log.reduce((a, e) => a + (e.secs || 0), 0);
  const ck = store.get(`check:${bid}`, {}); const studied = Object.values(ck).filter((c) => c?.s && c.sAt && inW(c.sAt)).length; const revised = Object.values(ck).filter((c) => c?.r && c.rAt && inW(c.rAt)).length;
  const exams = store.results(bid).filter((r) => tsIn(r.at));
  const byLec = {}; for (const e of log) { if (!e.lec) continue; const x = byLec[e.lec] || (byLec[e.lec] = { n: 0, r: 0 }); x.n++; if (e.ok) x.r++; }
  const weak = Object.entries(byLec).filter(([, x]) => x.n >= 3).sort((a, c) => a[1].r / a[1].n - c[1].r / c[1].n).slice(0, 3);
  return { start, end, q, f, active, acc: log.length ? pct(log.filter((e) => e.ok).length, log.length) : null, logged: log.length, secs, studied, revised, exams, weak };
}
export async function render(el, rest) {
  const [b, qs] = await Promise.all([block(), questions()]); const bid = b.block.id;
  let end = /^\d{4}-\d{2}-\d{2}$/.test(rest?.[0] || '') ? rest[0] : localISO();
  const draw = () => {
    const w = weekStats(bid, end); const prev = weekStats(bid, addDays(end, -7));
    const qst = store.qstat(bid); const seen = Object.values(qst).filter((x) => x.a).length; const right = Object.values(qst).filter((x) => x.a && !x.wrongLast).length;
    const ck = store.get(`check:${bid}`, {}); const lecs = b.lectures.filter((l) => l.date);
    const arrow = (a, c) => (c == null || a == null ? '' : a > c ? html` <span class="pill ok">▲ ${a - c}</span>` : a < c ? html` <span class="pill warn">▼ ${c - a}</span>` : '');
    const name = store.settings().name;
    mount(el, html`<div class="phead spread"><div><h1>Weekly report</h1><p class="muted">${fmtDay(w.start, { day: 'numeric', month: 'short' })} – ${fmtDay(w.end, { day: 'numeric', month: 'short', year: 'numeric' })}${name ? ` · ${name}` : ''}</p></div>
      <div class="row noprint"><button class="btn sm" data-wk="-7">${icon('left')} Week before</button>${end < localISO() ? html`<button class="btn sm" data-wk="7">Next week ${icon('right')}</button>` : ''}<button class="btn sm primary" data-print>${icon('dl')} Save as PDF</button></div></div>
      <div class="grid stats section">
        <div class="card stat"><b>${w.q}</b><span>questions answered${arrow(w.q, prev.q)}</span></div>
        <div class="card stat"><b>${w.acc == null ? '–' : w.acc + '%'}</b><span>right this week${arrow(w.acc, prev.acc)}</span></div>
        <div class="card stat"><b>${w.f}</b><span>flashcards reviewed</span></div>
        <div class="card stat"><b>${w.active}/7</b><span>days you studied</span></div>
        <div class="card stat"><b>${fmtTime(w.secs)}</b><span>time on questions</span></div>
        <div class="card stat"><b>${w.studied} · ${w.revised}</b><span>lectures studied · revised</span></div></div>
      ${w.exams.length ? html`<section class="section"><h2>Exams this week</h2><div class="card">${w.exams.map((r) => html`<div class="spread small" style="margin:6px 0"><span>${fmtDay(localISO(new Date(r.at)))} · ${r.title}</span><b>${r.est != null ? `est. ${r.est}%` : `${r.right}/${r.n} (${pct(r.right, r.n)}%)`}</b></div>`)}</div></section>` : ''}
      ${w.weak.length ? html`<section class="section"><h2>Look at these next week</h2><div class="stack">${w.weak.map(([l, x]) => html`<a class="card spread" href="#/practice/${encodeURIComponent(l)}"><span><b>${l}</b> ${(qs.find((q) => q.lec === l) || {}).lecture || ''}</span><span class="pill bad">${x.r}/${x.n} right</span></a>`)}</div></section>` : ''}
      <section class="section"><h2>The whole block so far</h2><div class="card"><p style="margin:0">${seen} of ${qs.length} bank questions answered at least once (${pct(right, seen)}% right at the last try) · ${lecs.filter((l) => ck[l.code]?.s).length}/${lecs.length} lectures studied · ${lecs.filter((l) => ck[l.code]?.r).length} revised · ${store.results(bid).length} exams and tests taken.</p>
        <p class="small muted" style="margin:8px 0 0">Saved in your account. “Time on questions” counts only time spent on a question in the question bank and exams.</p></div></section>`);
  };
  draw();
  on(el, 'click', '[data-wk]', (e, t) => { end = addDays(end, +t.dataset.wk); if (end > localISO()) end = localISO(); draw(); });
  on(el, 'click', '[data-print]', () => window.print());
}
