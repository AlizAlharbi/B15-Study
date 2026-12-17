// My progress: results history, accuracy per lecture (from every answer saved on this device), weak spots, sharing.
import * as store from '../store.js';
import { html, mount, icon, on, $, pct, fmtTime, shareOrCopy, confirmBox, toast } from '../ui.js';
import { block, questions, topics, emptyState } from './common.js';
import * as D from '../data.js';

export async function render(el) {
  const [qs, tps, b] = await Promise.all([questions(), topics(), block()]);
  const bid = D.currentBlockId();
  const lecs = new Map(b.lectures.map((l) => [l.code, l]));
  // Which subject a bank topic belongs to. Older papers outside this year's schedule are left out of the estimate.
  const subjectOf = (code) => code === 'APP' ? null : lecs.get(code)?.subject || lecs.get(code.split(' + ')[0])?.subject
    || (code.startsWith('Case') ? 'PBL cases' : (lecs.get(code)?.title || code).split(' — ').pop().replace(/ questions$/, ''));
  const fin = b.block.grading?.groups.flatMap((g) => g.items).find((i) => i.id === 'final' && i.kind === 'mcq');

  /**
   * Readiness for the final written exam, from this device's answers.
   * Each lecture counts as much as past finals asked it (every question weighs the number of papers it came in).
   * A question's score is the share of your tries that were right, so a lucky second try does not count as known.
   * Lectures with fewer than 3 answered questions are "not measured": the low end assumes guessing there (1 in 4),
   * the high end assumes you do as well there as on what you have answered.
   */
  const readiness = (qst) => {
    const per = new Map();
    for (const q of qs) {
      const sj = subjectOf(q.lec); if (!sj) continue;
      const r = per.get(q.lec) || { code: q.lec, title: q.lecture, sj, w: 0, n: 0, seen: 0, aw: 0, sc: 0 };
      r.w += q.n; r.n++;
      const s = qst[q.id];
      if (s?.a) { r.seen++; r.aw += q.n; r.sc += q.n * Math.min(1, (s.c || 0) / s.a); }
      per.set(q.lec, r);
    }
    const all = [...per.values()]; const W = all.reduce((a, r) => a + r.w, 0) || 1;
    const meas = all.filter((r) => r.seen >= 3);
    const cov = meas.reduce((a, r) => a + r.w, 0) / W;
    const known = meas.reduce((a, r) => a + (r.w / W) * (r.sc / r.aw), 0);
    const answered = all.reduce((a, r) => a + r.seen, 0);
    const mine = cov ? known / cov : 0; const guess = 0.25;
    const subjects = new Map();
    for (const r of all) {
      const s = subjects.get(r.sj) || { name: r.sj, w: 0, n: 0, seen: 0, aw: 0, sc: 0, worst: null };
      s.w += r.w; s.n += r.n; s.seen += r.seen; s.aw += r.aw; s.sc += r.sc;
      if (r.seen >= 3 && (!s.worst || r.sc / r.aw < s.worst.sc / s.worst.aw)) s.worst = r;
      subjects.set(r.sj, s);
    }
    return { ok: answered >= 30 && cov >= 0.1, answered, cov, low: known + (1 - cov) * guess, high: known + (1 - cov) * Math.max(mine, guess), mine,
      subjects: [...subjects.values()].map((s) => ({ ...s, share: s.w / W, score: s.seen >= 3 ? s.sc / s.aw : null })).sort((x, y) => y.w - x.w) };
  };
  const tone = (p) => (p >= 70 ? 'ok' : p >= 50 ? 'warn' : 'bad');
  const span = (a, z, f = (x) => x) => (f(a) === f(z) ? `${f(a)}` : `${f(a)}–${f(z)}`);
  const draw = () => {
    const qst = store.qstat(bid); const res = store.results(bid);
    const byLec = new Map(tps.map((t) => [t.code, { ...t, seen: 0, right: 0, wrongLast: 0, star: 0 }]));
    for (const q of qs) {
      const s = qst[q.id]; if (!s) continue; const t = byLec.get(q.lec); if (!t) continue;
      if (s.a) { t.seen++; if (!s.wrongLast) t.right++; else t.wrongLast++; }
      if (s.star) t.star++;
    }
    const L = [...byLec.values()];
    const seen = L.reduce((a, t) => a + t.seen, 0); const right = L.reduce((a, t) => a + t.right, 0);
    const weak = L.filter((t) => t.seen >= 3).sort((a, b) => a.right / a.seen - b.right / b.seen).slice(0, 5);
    const untouched = L.filter((t) => !t.seen).sort((a, b) => b.occ - a.occ).slice(0, 5);
    const streak = (() => { const days = new Set(res.map((r) => new Date(r.at).toDateString())); let n = 0; const d = new Date(); while (days.has(d.toDateString())) { n++; d.setDate(d.getDate() - 1); } return n; })();
    const last7 = res.filter((r) => Date.now() - r.at < 7 * 864e5);
    const R = readiness(qst); const lo = Math.round(R.low * 100); const hi = Math.round(R.high * 100);
    const ready = html`<section class="card section ready" id="ready"><div class="spread" style="align-items:flex-start"><h2 style="margin:0">Am I ready for the final written?</h2><a class="btn primary" href="#/practice/weak">${icon('quiz')} ${R.subjects.some((s) => s.worst) ? 'Practise my weakest' : 'Start with the most examined'}</a></div>
      ${R.ok ? html`<div class="ready-top">
          <div class="ready-num"><b>${span(lo, hi)}%</b><span>estimated score if the exam were today</span></div>
          <div><p style="margin:0 0 8px">${fin ? html`That is about <b>${span(R.low, R.high, (x) => Math.round(x * fin.n))} of ${fin.n}</b> questions, worth <b>${span(R.low, R.high, (x) => (Math.round(x * fin.weight * 10) / 10))} of the ${fin.weight} points</b> the final written carries in the block grade. <a href="#/grades">Try it in the grade calculator</a>.` : ''}</p>
            <p class="small muted" style="margin:0">From your ${R.answered} answered questions, which cover ${Math.round(R.cov * 100)}% of what past finals asked. The low end assumes you guess the lectures you have not practised; the high end assumes you do as well there as on the rest. An estimate from past papers, not a promise: the real paper has new questions too.</p></div></div>
          <div class="ready-cov"><div class="spread small"><span>Past-final material you have practised</span><b>${Math.round(R.cov * 100)}%</b></div><div class="bar"><i style="width:${Math.round(R.cov * 100)}%"></i></div></div>`
        : html`<p style="margin:12px 0 8px">Answer at least <b>30 bank questions</b> across a few lectures and this card shows your estimated final written score, with the subjects that need work.</p>
          <div class="ready-cov"><div class="spread small"><span>${R.answered >= 30 ? `${R.answered} answered, but from too few lectures: answer 3 or more in a few other lectures` : `${R.answered} of 30 answered`}</span><b>${Math.min(100, Math.round(R.answered / 30 * 100))}%</b></div><div class="bar"><i style="width:${Math.min(100, Math.round(R.answered / 30 * 100))}%"></i></div></div>`}
      <h3 style="margin-bottom:4px">By subject</h3><p class="muted small" style="margin:0 0 6px">Biggest share of past finals first.</p>
      <div class="ready-subj">${R.subjects.map((s) => { const p = s.score == null ? null : Math.round(s.score * 100);
        return html`<div class="rs"><div class="rs-h"><b>${s.name}</b><span class="muted small">${Math.round(s.share * 100)}% of past finals</span></div>
          <div class="bar ${p == null ? '' : tone(p)}"><i style="width:${p ?? 0}%"></i></div>
          <div class="rs-f small"><span>${p == null ? html`<span class="muted">${s.seen ? `${s.seen} answered, 3 needed` : 'Not started'}</span>` : html`<b>${p}%</b> <span class="muted">· ${s.seen}/${s.n} answered</span>`}</span>${s.worst ? html`<a href="#/practice/${encodeURIComponent(s.worst.code)}">Weakest: ${s.worst.code.startsWith('Case') ? s.worst.code : s.worst.code + ' ' + s.worst.title}</a>` : ''}</div></div>`; })}</div>
    </section>`;
    mount(el, html`
      <div class="spread"><div><h1>My progress</h1><p class="muted">Saved only on this device. Back it up or move it in <a href="#/settings">Settings</a>.</p></div>
        <button class="btn sm" id="share">${icon('share')} Share summary</button></div>
      <div class="grid stats section">
        <div class="card stat"><b>${seen}/${qs.length}</b><span>bank questions answered</span></div>
        <div class="card stat"><b>${pct(right, seen)}%</b><span>right on the latest try</span></div>
        <div class="card stat"><b>${res.length}</b><span>sessions saved · ${last7.length} this week</span></div>
        <div class="card stat"><b>${streak}</b><span>day streak</span></div>
      </div>
      ${ready}
      <div class="grid wide section" style="align-items:start">
        <section class="card"><h2>Work on these next</h2>
          ${weak.length ? weak.map((t) => html`<div style="margin:10px 0"><div class="spread small"><span><b>${t.code}</b> ${t.title}</span><a class="btn sm" href="#/practice/${encodeURIComponent(t.code)}">Practise</a></div><div class="bar ${pct(t.right, t.seen) >= 70 ? 'ok' : pct(t.right, t.seen) >= 50 ? 'warn' : 'bad'}"><i style="width:${pct(t.right, t.seen)}%"></i></div><div class="muted small">${t.right}/${t.seen} right</div></div>`) : html`<p class="muted">Answer at least 3 questions from a lecture to see your weak spots.</p>`}
          ${untouched.length ? html`<h3>Not started, most examined first</h3><div class="stack" style="gap:8px;margin-top:10px">${untouched.map((t) => html`<a class="lp" style="text-decoration:none" href="#/practice/${encodeURIComponent(t.code)}"><span class="lpc">${t.code}</span><span class="lpt">${t.title && t.title !== t.code ? t.title : 'Practise this topic'}</span><span class="lpn">asked ${t.occ}×</span></a>`)}</div>` : ''}
        </section>
        <section class="card"><div class="spread"><h2>History</h2>${res.length ? html`<button class="btn ghost sm" id="clear">${icon('trash')} Clear</button>` : ''}</div>
          ${res.length ? html`<div class="scroll" style="max-height:440px">${res.map((r) => html`<div class="ev"><div class="t"><b>${pct(r.right, r.n)}%</b><br><span class="muted small">${new Date(r.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span></div><div><b>${r.title}</b><div class="muted small">${r.right}/${r.n} · ${fmtTime(r.secs)}${r.weight ? ` · ≈ ${Math.round(r.right * r.weight * 100) / 100}% of block` : ''}</div></div><button class="btn ghost sm icon-btn" data-sh="${r.id}" aria-label="Share this result">${icon('share')}</button></div>`)}</div>` : emptyState('No sessions yet', 'Finish a practice set, exam, OSPE or OSCE station and it shows up here.')}
        </section>
      </div>
      <section class="section"><h2>Every lecture</h2><div class="card scroll"><table><thead><tr><th style="text-align:left">Lecture</th><th>Answered</th><th>Right</th><th>Starred</th><th></th></tr></thead><tbody>
        ${L.map((t) => html`<tr><td><b>${t.code}</b> ${t.title}</td><td style="text-align:center">${t.seen}/${t.n}</td><td style="text-align:center">${t.seen ? pct(t.right, t.seen) + '%' : '—'}</td><td style="text-align:center">${t.star || ''}</td><td style="text-align:right"><a class="small" href="#/practice/${encodeURIComponent(t.code)}">Practise</a></td></tr>`)}
      </tbody></table></div></section>`);
    $('#share', el).addEventListener('click', () => shareOrCopy({ title: 'My progress', text: `B15 Study · ${D.blockMeta().short} progress\n${seen}/${qs.length} bank questions answered, ${pct(right, seen)}% right\n${res.length} sessions, ${streak}-day streak${weak.length ? `\nWorking on: ${weak.slice(0, 3).map((t) => t.title).join(', ')}` : ''}` }));
    $('#clear', el)?.addEventListener('click', async () => { if (await confirmBox('Clear history?', 'Your saved session results will be deleted from this device. Question progress stays.', { ok: 'Clear', danger: true })) { store.set(`results:${bid}`, []); toast('History cleared'); draw(); } });
  };
  draw();
  on(el, 'click', '[data-sh]', (e, t) => { const r = store.results(bid).find((x) => x.id === t.dataset.sh); if (r) shareOrCopy({ title: r.title, text: `B15 Study · ${r.title}\n${r.right}/${r.n} (${pct(r.right, r.n)}%) in ${fmtTime(r.secs)}` }); });
}
