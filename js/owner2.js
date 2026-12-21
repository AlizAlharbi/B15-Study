// Owner page, "Batch" tab: how many students use the site, the sales log, students' suggested questions,
// polls, the batch calendar and instant announcements. Everything here is owner-only by the database rules,
// except what the owner publishes (polls, calendar, announcements, approved questions).
import * as X from './access.js';
import { html, raw, mount, icon, on, $, toast, confirmBox, download } from './ui.js';

const day = (d) => d.toISOString().slice(0, 10);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const when = (t) => (t ? new Date(t).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '');

/** box: where to draw; db: owner database; rows: the codes (from owner.js) for the sales log; save(cid, patch): writes adm/<cid> */
export async function render(box, db, rows, { saveSale, siteURL }) {
  let tab = sessionStorage.getItem('b15:otab2') || 'usage';
  const TABS = [['usage', 'Usage'], ['sales', 'Sales log'], ['rep', 'Mistake reports'], ['sug', 'Student questions'], ['ann', 'Announcements'], ['poll', 'Polls'], ['cal', 'Calendar']];
  const draw = async () => {
    mount(box, html`<div class="chips" style="margin:6px 0 16px">${TABS.map(([k, t]) => html`<button class="chip" data-t2="${k}" aria-pressed="${tab === k}">${t}</button>`)}<a class="chip" href="${siteURL}#/health" target="_blank" rel="noopener">Content status ↗</a></div><div id="t2"><p class="muted">Loading…</p></div>`);
    const t2 = $('#t2', box);
    try { await PARTS[tab](t2); } catch (ex) { mount(t2, html`<div class="note bad">Could not load (${ex.code || ex.message}). ${ex.code === 'denied' ? 'The database rules for this part are not published yet.' : ''}</div>`); }
  };
  const PARTS = {
    async usage(el) {
      const days = Array.from({ length: 14 }, (_, i) => day(new Date(Date.now() - i * 86400000)));
      const counts = await Promise.all(days.map((d) => db.list(`use/${d}/u`, ['t']).then((l) => l.length).catch(() => 0)));
      const max = Math.max(1, ...counts); const accounts = rows.filter((r) => r.acct).length;
      mount(el, html`<div class="grid stats"><div class="card stat"><b>${counts[0]}</b><span>students today</span></div><div class="card stat"><b>${counts.slice(0, 7).reduce((a, b) => a + b, 0)}</b><span>student-days this week</span></div><div class="card stat"><b>${accounts}</b><span>accounts</span></div></div>
        <section class="card section"><h3 style="margin-top:0">Students who opened the site, per day</h3><div class="usebars">${days.slice().reverse().map((d, i) => { const c = counts[13 - i]; return html`<div title="${d}: ${c}"><i style="height:${Math.round((c / max) * 100)}%"></i><b>${c}</b><span>${d.slice(8)}</span></div>`; })}</div>
        <p class="small muted">Each student counts once a day. Only the number is shown here, not who.</p></section>`);
    },
    async sales(el) {
      const used = rows.filter((r) => r.used || r.cancelled);
      const total = rows.reduce((n, r) => n + (Number(r.price) || 0), 0);
      const byWeek = {}; for (const r of rows) if (r.usedAt) { const w = day(new Date(r.usedAt - ((new Date(r.usedAt).getDay()) * 86400000))); byWeek[w] = (byWeek[w] || 0) + 1; }
      mount(el, html`<div class="grid stats"><div class="card stat"><b>${rows.length}</b><span>codes made</span></div><div class="card stat"><b>${used.length}</b><span>used</span></div><div class="card stat"><b>${total.toLocaleString()}</b><span>SAR recorded</span></div></div>
        <p class="small muted section">Type what each student paid and how. It is saved with the code (only you can see it).</p>
        <div class="scroll"><table class="small"><thead><tr><th>For</th><th>State</th><th>Used</th><th>Paid (SAR)</th><th>How</th></tr></thead><tbody>${rows.map((r) => html`<tr data-cid="${r.cid}"><td>${r.label || r.acct?.name || '—'}</td><td>${r.cancelled ? 'Cancelled' : r.used ? 'Used' : 'Not used'}</td><td>${r.usedAt ? new Date(r.usedAt).toLocaleDateString('en-GB') : ''}</td><td><input class="sale" data-k="price" inputmode="decimal" style="width:90px" value="${r.price ?? ''}"></td><td><input class="sale" data-k="via" style="width:130px" value="${r.via || ''}" placeholder="cash, transfer…"></td></tr>`)}</tbody></table></div>
        <section class="section"><h3>Codes used per week</h3>${Object.keys(byWeek).length ? html`<ul>${Object.entries(byWeek).sort().reverse().map(([w, n]) => html`<li>Week of ${w}: <b>${n}</b></li>`)}</ul>` : html`<p class="muted">None used yet.</p>`}</section>
        <button class="btn" id="salecsv">${icon('dl')} Export the sales log</button>`);
    },
    // "Report a mistake" from any question: they arrive in the same place as suggested questions, marked with key R! (net.js)
    async rep(el) {
      const L = (await db.list('sug')).filter((s) => s.key === 'R!').sort((a, b) => (a.st === 'new' ? 0 : 1) - (b.st === 'new' ? 0 : 1) || b.t - a.t); const open = L.filter((s) => s.st === 'new');
      mount(el, L.length ? html`<div class="spread"><p class="small muted" style="margin:0"><b>${open.length}</b> to look at. Copy them all to have them fixed on the site.</p>${open.length ? html`<button class="btn sm" id="repcopy">${icon('copy')} Copy all open reports</button>` : ''}</div>
        <div class="stack section">${L.map((s) => html`<article class="card" data-sid="${s.id}" ${s.st === 'new' ? '' : raw('style="opacity:.6"')}><div class="spread"><span><span class="pill ${s.st === 'new' ? 'warn' : 'ok'}">${s.st === 'new' ? 'New' : 'Done'}</span> <b>${s.ch?.B || ''}</b> · ${s.lec}</span><span class="small muted">${when(s.t)}</span></div>
        <p class="small muted" style="margin:8px 0 4px">${s.stem}</p><p style="margin:0"><b>${s.why}</b></p>${s.src ? html`<p class="small" style="margin:4px 0 0">Proof: ${s.src}</p>` : ''}
        <div class="row" style="margin-top:10px">${s.st === 'new' ? html`<button class="btn sm primary" data-sg="no">Mark as done</button>` : ''}<button class="btn sm ghost danger" data-sg="del">Delete</button></div></article>`)}</div>` : html`<p class="muted">No reports. They come from “Report a mistake” under any question.</p>`);
      $('#repcopy', el)?.addEventListener('click', async () => { const t = open.map((s) => `${s.ch?.B || ''} · ${s.lec}\n“${s.stem}”\n${s.why}${s.src ? `\nProof: ${s.src}` : ''}`).join('\n\n'); try { await navigator.clipboard.writeText(t); toast('Copied'); } catch { toast('Could not copy'); } });
    },
    async sug(el) {
      const L = (await db.list('sug')).filter((s) => s.key !== 'R!'); L.sort((a, b) => (a.st === 'new' ? -1 : 1) - (b.st === 'new' ? -1 : 1) || b.t - a.t);
      mount(el, L.length ? html`<div class="stack">${L.map((s) => html`<article class="card" data-sid="${s.id}"><div class="spread"><span class="pill ${s.st === 'ok' ? 'ok' : s.st === 'no' ? 'bad' : 'warn'}">${s.st === 'ok' ? 'Approved' : s.st === 'no' ? 'Rejected' : 'New'}</span><span class="small muted">${s.lec} · ${s.n || 'no name'} · ${when(s.t)}</span></div>
        <p style="margin:8px 0"><b>${s.stem}</b></p><ol type="A" class="small">${Object.entries(s.ch || {}).sort().map(([k, v]) => html`<li style="${k === s.key ? 'font-weight:700;color:var(--ok)' : ''}">${v}</li>`)}</ol>
        <p class="small">Answer ${s.key}. ${s.why || ''} ${s.src ? html`<span class="muted">(${s.src})</span>` : ''}</p>
        <div class="row">${s.st !== 'ok' ? html`<button class="btn sm primary" data-sg="ok">Approve</button>` : ''}${s.st !== 'no' ? html`<button class="btn sm" data-sg="no">Reject</button>` : ''}<button class="btn sm ghost danger" data-sg="del">Delete</button></div></article>`)}</div>` : html`<p class="muted">No questions from students yet.</p>`);
    },
    async ann(el) {
      const L = (await db.list('ann')).sort((a, b) => b.t - a.t);
      mount(el, html`<form class="card stack" id="annf"><h3 style="margin:0">New announcement</h3><p class="small muted" style="margin:0">Shows on every student's Home at once (no update needed), and as a notification for students who turned notifications on.</p>
        <label class="field">Title<input id="at" maxlength="80" required></label><label class="field">Text<textarea id="ax" maxlength="600" rows="3" required></textarea></label><label class="field">Show until (optional)<input id="au" type="date"></label>
        <div class="row end"><button class="btn primary">${icon('send')} Publish</button></div></form>
        <div class="stack section">${L.map((a) => html`<article class="card" data-aid="${a.id}"><div class="spread"><b>${a.title}</b><span class="small muted">${when(a.t)}${a.until ? ' · until ' + a.until : ''}</span></div><p style="margin:6px 0">${a.text}</p><button class="btn sm ghost danger" data-adel>Delete</button></article>`)}</div>`);
    },
    async poll(el) {
      const L = (await db.list('poll')).sort((a, b) => b.t - a.t);
      mount(el, html`<form class="card stack" id="pollf"><h3 style="margin:0">New poll</h3><label class="field">Question<input id="pq" maxlength="200" required></label><label class="field">Choices, one per line (2 to 6)<textarea id="po" rows="4" required></textarea></label><div class="row end"><button class="btn primary">${icon('plus')} Open the poll</button></div></form>
        <div class="stack section">${L.map((p) => { const tot = (p.opts || []).reduce((n, _, i) => n + (p['c' + i] || 0), 0); return html`<article class="card" data-pid="${p.id}"><div class="spread"><b>${p.q}</b><span class="pill ${p.open ? 'ok' : ''}">${p.open ? 'Open' : 'Closed'}</span></div>
          <ul class="small">${(p.opts || []).map((o, i) => html`<li>${o}: <b>${p['c' + i] || 0}</b> (${tot ? Math.round(((p['c' + i] || 0) / tot) * 100) : 0}%)</li>`)}</ul><div class="row"><button class="btn sm" data-pt>${p.open ? 'Close it' : 'Open again'}</button><button class="btn sm ghost danger" data-pdel>Delete</button></div></article>`; })}</div>`);
    },
    async cal(el) {
      const L = (await db.list('cal')).sort((a, b) => String(a.date).localeCompare(String(b.date)));
      mount(el, html`<form class="card stack" id="calf"><h3 style="margin:0">Add to the batch calendar</h3>
        <div class="row"><label class="field" style="margin:0">Date<input id="cd" type="date" required></label><label class="field" style="margin:0">Time (optional)<input id="ct" maxlength="20" placeholder="10:00–12:00"></label>
        <label class="field" style="margin:0">Kind<select id="ck"><option value="change">Changed</option><option value="cancel">Cancelled</option><option value="extra">Extra session</option><option value="exam">Exam</option><option value="deadline">Deadline</option><option value="event">Event</option></select></label></div>
        <label class="field">Title<input id="cti" maxlength="120" required></label><label class="field">Note (optional)<input id="cn" maxlength="300"></label><div class="row end"><button class="btn primary">${icon('plus')} Add</button></div></form>
        <div class="stack section">${L.map((c) => html`<article class="card spread" data-cid2="${c.id}"><span><b>${c.date}</b> ${c.time || ''} · ${c.title} <span class="small muted">${c.kind}${c.note ? ' · ' + c.note : ''}</span></span><button class="btn sm ghost danger" data-cdel>Delete</button></article>`)}</div>`);
    },
  };
  const redo = () => draw();
  on(box, 'click', '[data-t2]', (e, t) => { tab = t.dataset.t2; sessionStorage.setItem('b15:otab2', tab); draw(); });
  on(box, 'change', '.sale', async (e, t) => { const cid = t.closest('[data-cid]').dataset.cid; try { await saveSale(cid, { [t.dataset.k]: t.dataset.k === 'price' ? String(Number(t.value) || 0) : t.value.trim().slice(0, 60) }); toast('Saved'); } catch { toast('Not saved'); } });
  on(box, 'click', '#salecsv', () => download('\ufeff' + [['For', 'State', 'Used', 'Paid (SAR)', 'How'], ...rows.map((r) => [r.label || r.acct?.name || '', r.cancelled ? 'Cancelled' : r.used ? 'Used' : 'Not used', r.usedAt ? new Date(r.usedAt).toLocaleDateString('en-GB') : '', r.price || '', r.via || ''])].map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n'), `b15-sales-${day(new Date())}.csv`, 'text/csv'));
  on(box, 'click', '[data-sg]', async (e, t) => {
    const id = t.closest('[data-sid]').dataset.sid; const a = t.dataset.sg;
    try {
      if (a === 'del') { if (!(await confirmBox('Delete this?', 'It is removed for good.', { ok: 'Delete', danger: true }))) return; await db.del(`sug/${id}`); }
      else await db.patch(`sug/${id}`, { st: a, m: '' }, { only: ['st', 'm'] }); // the student's membership mark is dropped once it is decided
      toast('Done'); redo();
    } catch (ex) { toast('That did not work: ' + (ex.code || ex.message)); }
  });
  box.addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.target;
    try {
      if (f.id === 'annf') await db.patch(`ann/${uid()}`, { title: $('#at', f).value.trim(), text: $('#ax', f).value.trim(), until: $('#au', f).value || '', t: Date.now() });
      if (f.id === 'pollf') { const opts = $('#po', f).value.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 6); if (opts.length < 2) return toast('At least 2 choices'); await db.patch(`poll/${uid()}`, { q: $('#pq', f).value.trim(), opts, open: true, t: Date.now(), last: '', ...Object.fromEntries(opts.map((_, i) => ['c' + i, 0])) }); }
      if (f.id === 'calf') await db.patch(`cal/${uid()}`, { date: $('#cd', f).value, time: $('#ct', f).value.trim(), kind: $('#ck', f).value, title: $('#cti', f).value.trim(), note: $('#cn', f).value.trim(), t: Date.now() });
      toast('Published'); redo();
    } catch (ex) { toast('That did not work: ' + (ex.code || ex.message)); }
  });
  on(box, 'click', '[data-adel]', async (e, t) => { await db.del(`ann/${t.closest('[data-aid]').dataset.aid}`).catch(() => toast('Not deleted')); redo(); });
  on(box, 'click', '[data-cdel]', async (e, t) => { await db.del(`cal/${t.closest('[data-cid2]').dataset.cid2}`).catch(() => toast('Not deleted')); redo(); });
  on(box, 'click', '[data-pdel]', async (e, t) => { if (await confirmBox('Delete this poll?', 'Its results are removed too.', { ok: 'Delete', danger: true })) { await db.del(`poll/${t.closest('[data-pid]').dataset.pid}`).catch(() => toast('Not deleted')); redo(); } });
  on(box, 'click', '[data-pt]', async (e, t) => { const id = t.closest('[data-pid]').dataset.pid; const p = X.fromDoc(await db.get(`poll/${id}`)); await db.patch(`poll/${id}`, { open: !p.open }, { only: ['open'] }).catch(() => toast('Not changed')); redo(); });
  draw();
}
/** h for an account id: the membership record to remove when a student's access is cancelled */
export const memOf = (aid) => X.sha256Hex('b15mem:' + aid);
