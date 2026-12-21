// Lecture checklist: tick each lecture as Studied, then Revised. Saved on this device.
import * as store from '../store.js';
import { html, mount, icon, on, $, $$, pct, fmtDay, localISO, daysBetween, shareOrCopy, confirmBox } from '../ui.js';
import { block, questions } from './common.js';
import { codesMatch } from './lectures.js';
import { lfMount, lfApply } from '../lecfilter.js';
import { foldSections, currentWeek } from '../fold.js';

export async function render(el) {
  const [b, qs] = await Promise.all([block(), questions()]);
  const bid = b.block.id; const key = `check:${bid}`; const today = localISO();
  const lecs = b.lectures.filter((l) => l.date);
  const occ = new Map(lecs.map((l) => [l.code, qs.filter((q) => codesMatch(q.lec, l.code)).reduce((a, q) => a + q.n, 0)]));
  const weeks = [...new Set(lecs.map((l) => l.week))];
  let filter = store.get('check:filter', 'all');
  const fw = b.block.exams.find((e) => e.id === 'final' && e.date);

  const draw = () => {
    const ck = store.get(key, {});
    const s = lecs.filter((l) => ck[l.code]?.s).length, r = lecs.filter((l) => ck[l.code]?.r).length;
    const left = lecs.length - s; const d0 = fw ? daysBetween(today, fw.date) : -1; const days = d0 >= 0 ? Math.max(1, d0) : null; // nothing to count down to once the exam has passed
    const show = (l) => filter === 'all' || (filter === 'todo' && !ck[l.code]?.s) || (filter === 'rev' && ck[l.code]?.s && !ck[l.code]?.r);
    mount(el, html`
      <div class="spread"><div><h1>Lecture checklist</h1><p class="muted">Tick a lecture when you have studied it, and again when you have revised it. Lectures with more past questions are marked so you can do them first.</p></div>
        <div class="row"><button class="btn sm" id="share">${icon('share')} Share</button><button class="btn sm ghost" id="reset">${icon('refresh')} Reset</button></div></div>
      <div class="grid stats section" style="margin-top:20px">
        <div class="card stat"><b>${s}/${lecs.length}</b><span>studied</span><div class="bar ok" style="margin-top:8px"><i style="width:${pct(s, lecs.length)}%"></i></div></div>
        <div class="card stat"><b>${r}/${lecs.length}</b><span>revised</span><div class="bar" style="margin-top:8px"><i style="width:${pct(r, lecs.length)}%;background:var(--test)"></i></div></div>
        ${days ? html`<div class="card stat"><b>${d0 === 0 ? 'Today' : days}</b><span>${d0 === 0 ? 'is the final written' : d0 === 1 ? 'day to the final written' : 'days to the final written'}</span></div><div class="card stat"><b>${left ? Math.ceil((left / days) * 10) / 10 : 0}</b><span>lectures a day to finish studying in time</span></div>` : ''}
      </div>
      <div class="seg section" role="group" aria-label="Show" style="margin-top:28px">
        ${[['all', 'All'], ['todo', 'Not studied'], ['rev', 'Studied, not revised']].map(([v, t]) => html`<button data-f="${v}" aria-pressed="${String(filter === v)}">${t}</button>`)}
      </div><div id="lfbar"></div><p class="muted section" data-lfempty hidden>No lecture matches this filter.</p>
      ${weeks.map((w) => {
        const ls = lecs.filter((l) => l.week === w); const f = ls.filter(show); if (!f.length) return '';
        const ws = ls.filter((l) => ck[l.code]?.s).length;
        return html`<section class="section" data-lfsec data-fold="${w}"><div class="spread"><h2 style="margin:0">Week ${w}</h2><span class="pill ${ws === ls.length ? 'ok' : ''}">${ws}/${ls.length} studied</span></div>
          <div class="card" style="margin-top:12px;padding-block:4px">${f.map((l) => {
            const c = ck[l.code] || {}; const o = occ.get(l.code) || 0;
            return html`<div class="ck-row ${c.s && c.r ? 'all' : ''}" data-lf="${l.code}"><div><a class="ttl" href="#/lecture/${encodeURIComponent(l.code)}">${l.code} · ${l.title}</a>
              <div class="small muted">${fmtDay(l.date)}${l.who ? ` · ${l.who}` : ''}${o ? html` · <span class="pill ${o >= 25 ? 'bad' : o >= 12 ? 'warn' : ''}" title="Times its questions came in past exams">${o}× in past exams</span>` : ''}${l.date > today ? html` · <span class="pill">Upcoming</span>` : ''}</div></div>
              <div class="row" style="gap:8px;flex-wrap:nowrap"><button class="tick" data-t="s" data-c="${l.code}" aria-pressed="${String(!!c.s)}" aria-label="Studied ${l.title}">${icon('check')} Studied</button><button class="tick rev" data-t="r" data-c="${l.code}" aria-pressed="${String(!!c.r)}" aria-label="Revised ${l.title}">${icon('check')} Revised</button></div></div>`;
          })}</div></section>`;
      })}`);
    lfMount($('#lfbar', el), b, lecs.map((l) => l.code), () => lfApply(el, b)); foldSections(el, { key: 'checklist', open: currentWeek(b) }); lfApply(el, b);
    $('#share', el).addEventListener('click', () => shareOrCopy({ title: 'My checklist', text: `B15 Study · ${b.block.short} checklist\nStudied ${s}/${lecs.length} lectures, revised ${r}/${lecs.length}${days ? `\n${d0} day${d0 === 1 ? '' : 's'} to the final written` : ''}` }));
    $('#reset', el).addEventListener('click', async () => { if (await confirmBox('Reset the checklist?', 'All ticks for this block will be cleared on this device.', { ok: 'Reset', danger: true })) { store.del(key); draw(); } });
  };
  on(el, 'click', '[data-t]', (e, t) => {
    store.tickLecture(bid, t.dataset.c, t.dataset.t);
    const y = window.scrollY; el.classList.add('noanim'); draw(); window.scrollTo({ top: y });
  });
  on(el, 'click', '[data-f]', (e, t) => { filter = t.dataset.f; store.set('check:filter', filter); el.classList.add('noanim'); draw(); });
  draw();
}
