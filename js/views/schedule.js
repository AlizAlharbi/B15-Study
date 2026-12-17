import * as store from '../store.js';
import { html, mount, icon, on, localISO, fmtDay, parseDay, download, dialog, toast, $ } from '../ui.js';
import { block, typeColor, TYPE_COLOR } from './common.js';

const addDays = (iso, n) => { const d = parseDay(iso); d.setDate(d.getDate() + n); return localISO(d); };
const sunday = (iso) => { const d = parseDay(iso); d.setDate(d.getDate() - d.getDay()); return localISO(d); };

export async function render(el) {
  const b = await block(); const bid = b.block.id;
  const today = localISO();
  let mode = store.get('sched:mode', 'week');
  let cursor = today < b.block.start ? b.block.start : today > b.block.end ? b.block.end : today;
  let sel = cursor; let filter = new Set();
  const okEv = (e) => e && typeof e.title === 'string' && /^\d{4}-\d\d-\d\d$/.test(e.date) && /^\d\d:\d\d$/.test(e.start) && /^\d\d:\d\d$/.test(e.end);
  const mine = () => { const a = store.get(`events:${bid}`, []); return Array.isArray(a) ? a.filter(okEv) : []; };
  const fin = b.block.exams.find((x) => x.window && !x.done)?.window; // finals week, from the block data
  const all = () => [...b.events, ...mine().map((e) => ({ ...e, type: 'Mine' }))].sort((x, y) => (x.date + x.start).localeCompare(y.date + y.start));
  const vis = (e) => !filter.size || filter.has(e.type);
  const types = [...new Set(b.events.map((e) => e.type)), 'Mine'];

  function evRow(e) {
    return html`<div class="ev"><div class="t">${e.start}<br><span class="muted small">${e.end}</span></div><div><span class="ty" style="background:${typeColor(e.type)}"></span><b>${e.type === 'Mine' ? 'My event' : e.type}</b> · ${e.title}
      ${e.code ? html` <a class="small" href="#/lecture/${encodeURIComponent(e.code)}">open lecture</a>` : ''}
      <div class="muted small">${[e.who, e.room].filter(Boolean).join(' · ')}</div>
      ${e.type === 'Mine' ? html`<button class="btn ghost sm danger" data-del="${e.id}">${icon('trash')} Remove</button>` : ''}</div></div>`;
  }
  function weekView() {
    const s = sunday(cursor); const days = [0, 1, 2, 3, 4].map((i) => addDays(s, i));
    const wk = b.block.weeks.filter((w) => w.start <= s).pop();
    return html`<div class="spread" style="margin-bottom:12px"><div class="row"><button class="btn icon-btn" data-nav="-7" aria-label="Previous week">${icon('left')}</button><button class="btn icon-btn" data-nav="7" aria-label="Next week">${icon('right')}</button><button class="btn sm" data-today>Today</button></div><b>${wk && days[4] <= addDays(wk.start, 6) ? `Week ${wk.n} · ` : ''}${fmtDay(days[0], { day: 'numeric', month: 'short' })} – ${fmtDay(days[4], { day: 'numeric', month: 'short', year: 'numeric' })}</b></div>
    <div class="week">${days.map((d) => {
      const es = all().filter((e) => e.date === d && vis(e));
      return html`<div class="day ${d === today ? 'today' : ''}"><b>${fmtDay(d, { weekday: 'long' })}</b> <span class="muted small">${fmtDay(d, { day: 'numeric', month: 'short' })}</span>
        ${es.length ? es.map((e) => html`<div class="slot" style="border-color:${typeColor(e.type)}"><b>${e.start}–${e.end}</b> · ${e.type === 'Mine' ? 'Mine' : e.type}<br>${e.code ? html`<a href="#/lecture/${encodeURIComponent(e.code)}">${e.title}</a>` : e.title}${e.who ? html`<br><span class="muted">${e.who}</span>` : ''}</div>`) : html`<p class="muted small" style="margin-top:8px">${fin && d >= fin[0] && d <= fin[1] ? 'Finals week — to be announced' : 'Nothing scheduled'}</p>`}</div>`;
    })}</div>`;
  }
  function monthView() {
    const c = parseDay(cursor); const first = new Date(c.getFullYear(), c.getMonth(), 1);
    const startD = new Date(first); startD.setDate(1 - first.getDay());
    const cells = []; for (let i = 0; i < 42; i++) { const d = new Date(startD); d.setDate(startD.getDate() + i); cells.push(localISO(d)); }
    const byDay = new Map(); for (const e of all()) if (vis(e)) (byDay.get(e.date) || byDay.set(e.date, []).get(e.date)).push(e);
    return html`<div class="spread" style="margin-bottom:12px"><div class="row"><button class="btn icon-btn" data-mnav="-1" aria-label="Previous month">${icon('left')}</button><button class="btn icon-btn" data-mnav="1" aria-label="Next month">${icon('right')}</button><button class="btn sm" data-today>Today</button></div><b>${first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</b></div>
    <div class="grid wide" style="align-items:start"><div><div class="cal">${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => html`<div class="dow">${d}</div>`)}
      ${cells.map((d) => { const es = byDay.get(d) || []; return html`<button data-day="${d}" class="${parseDay(d).getMonth() !== c.getMonth() ? 'out' : ''} ${d === today ? 'today' : ''} ${d === sel ? 'sel' : ''}" aria-label="${fmtDay(d, { weekday: 'long', day: 'numeric', month: 'long' })}, ${es.length} sessions"><span>${parseDay(d).getDate()}</span><span class="dots">${es.slice(0, 6).map((e) => html`<i style="background:${typeColor(e.type)}"></i>`)}</span></button>`; })}</div></div>
      <div class="card"><h3>${fmtDay(sel, { weekday: 'long', day: 'numeric', month: 'long' })}</h3>${(byDay.get(sel) || []).length ? (byDay.get(sel)).map(evRow) : html`<p class="muted">Nothing scheduled.</p>`}</div></div>`;
  }
  function listView() {
    const es = all().filter((e) => e.date >= today && vis(e));
    let last = '';
    return es.length ? html`<div class="card">${es.map((e) => { const head = e.date !== last ? html`<h3 style="margin-top:14px">${e.date === today ? 'Today' : fmtDay(e.date, { weekday: 'long', day: 'numeric', month: 'long' })}</h3>` : ''; last = e.date; return html`${head}${evRow(e)}`; })}</div>` : html`<div class="note">No more scheduled sessions.${fin ? ` Finals week (${fmtDay(fin[0], { day: 'numeric', month: 'short' })} – ${fmtDay(fin[1], { day: 'numeric', month: 'short', year: 'numeric' })}) is “to be announced” in the schedule.` : ''}</div>`;
  }
  function draw() {
    mount(el, html`<div class="spread"><h1>Schedule</h1><div class="row"><button class="btn" id="add">${icon('plus')} My event</button><button class="btn" id="ics">${icon('dl')} Add to calendar (.ics)</button></div></div>
      <p class="muted">${b.block.code} · Batch 15 male side · from the official weekly schedule v2. Lecture titles link to their notes and questions.</p>
      <div class="spread" style="margin:14px 0"><div class="seg" role="group" aria-label="View">${['week', 'month', 'list'].map((m) => html`<button data-mode="${m}" aria-pressed="${mode === m}">${m === 'list' ? 'Upcoming' : m[0].toUpperCase() + m.slice(1)}</button>`)}</div></div>
      <div class="chips" role="group" aria-label="Filter by type">${types.map((t) => html`<button class="chip" data-type="${t}" aria-pressed="${filter.has(t)}"><span class="ty" style="display:inline-block;width:9px;height:9px;border-radius:3px;background:${typeColor(t)};margin-inline-end:6px"></span>${t === 'Mine' ? 'My events' : t}</button>`)}</div>
      <div style="margin-top:14px">${mode === 'week' ? weekView() : mode === 'month' ? monthView() : listView()}</div>`);
  }
  draw();
  on(el, 'click', '[data-mode]', (e, t) => { mode = t.dataset.mode; store.set('sched:mode', mode); draw(); });
  on(el, 'click', '[data-type]', (e, t) => { const k = t.dataset.type; filter.has(k) ? filter.delete(k) : filter.add(k); draw(); });
  on(el, 'click', '[data-nav]', (e, t) => { cursor = addDays(cursor, +t.dataset.nav); draw(); });
  on(el, 'click', '[data-mnav]', (e, t) => { const d = parseDay(cursor); d.setDate(1); d.setMonth(d.getMonth() + +t.dataset.mnav); cursor = localISO(d); draw(); });
  on(el, 'click', '[data-today]', () => { cursor = sel = today; draw(); });
  on(el, 'click', '[data-day]', (e, t) => { sel = t.dataset.day; draw(); });
  on(el, 'click', '[data-del]', (e, t) => { store.update(`events:${bid}`, [], (a) => (Array.isArray(a) ? a.filter((x) => x?.id !== t.dataset.del) : [])); draw(); });
  on(el, 'click', '#add', () => {
    const d = dialog(html`<h2>Add my event</h2><form id="ef" class="stack">
      <label class="field">Title<input name="title" required maxlength="120" placeholder="e.g. Group study — OSPE upper limb"></label>
      <div class="grid tight"><label class="field">Date<input type="date" name="date" required value="${sel}"></label><label class="field">From<input type="time" name="start" value="18:00" required></label><label class="field">To<input type="time" name="end" value="19:00" required></label></div>
      <div class="row end"><button type="button" class="btn" value="x">Cancel</button><button class="btn primary">Save</button></div></form>`);
    d.querySelector('[value=x]').addEventListener('click', () => d.close());
    d.querySelector('#ef').addEventListener('submit', (ev) => {
      ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target));
      if (!f.title.trim()) return toast('Give the event a title');
      if (f.end <= f.start) return toast('The end time must be after the start time');
      store.update(`events:${bid}`, [], (a) => { if (!Array.isArray(a)) a = []; a.push({ id: store.uid(), title: f.title.trim(), date: f.date, start: f.start, end: f.end }); return a; });
      d.close(); toast('Saved on this device'); draw();
    });
  });
  on(el, 'click', '#ics', () => {
    const z = (s) => s.replace(/[-:]/g, '');
    const escI = (s) => String(s || '').replace(/[\\;,]/g, (c) => '\\' + c).replace(/\n/g, '\\n');
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//B15 Study//EN', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:B15 ' + b.block.short,
      'BEGIN:VTIMEZONE', 'TZID:Asia/Riyadh', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0300', 'TZOFFSETTO:+0300', 'TZNAME:AST', 'END:STANDARD', 'END:VTIMEZONE'];
    const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
    all().filter(vis).forEach((e, i) => lines.push('BEGIN:VEVENT', `UID:${bid}-${z(e.date)}-${z(e.start)}-${i}@b15study`, 'DTSTAMP:' + stamp,
      `DTSTART;TZID=Asia/Riyadh:${z(e.date)}T${z(e.start)}00`, `DTEND;TZID=Asia/Riyadh:${z(e.date)}T${z(e.end)}00`,
      'SUMMARY:' + escI(`${e.type === 'Mine' ? '' : e.type + ' · '}${e.title}`), 'LOCATION:' + escI(e.room), 'DESCRIPTION:' + escI(e.who), 'END:VEVENT'));
    lines.push('END:VCALENDAR');
    download(lines.join('\r\n'), `B15-${b.block.short}-schedule.ics`, 'text/calendar');
    toast('Calendar file downloaded — open it to add the sessions');
  });
}
export { TYPE_COLOR };
