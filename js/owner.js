// The owner page (owner.html): make one-time codes for students, see which are used and by whom, cancel a student,
// re-open a code when a password is forgotten. Only the owner's sign-in can read or change any of this: the
// database rules check it, not this page. Nothing here is linked from the student site.
import * as X from './access.js';
import { html, mount, icon, on, $, toast, confirmBox, download, debounce } from './ui.js';

const app = document.getElementById('app');
const HOME = 'https://b15study.com';
let fb = null; let sess = null; let db = null;
let rows = []; let dek = null; let kv = ''; let gate = null; let gateCode = ''; let filter = 'all'; let q = ''; let fresh = []; let page = sessionStorage.getItem('b15:otab') || 'codes';

// ----- sign-in (Firebase email + password, over plain HTTPS)
const authURL = (svc, path) => `${fb.authHost ? `${fb.authHost}/${svc}` : `https://${svc}`}/v1/${path}?key=${encodeURIComponent(fb.apiKey || 'none')}`;
async function post(url, body, form) {
  let r;
  try { r = await fetch(url, { method: 'POST', headers: { 'Content-Type': form ? 'application/x-www-form-urlencoded' : 'application/json' }, body: form ? new URLSearchParams(body) : JSON.stringify(body), referrerPolicy: 'no-referrer' }); }
  catch { throw new Error('No connection. Check the internet and try again.'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const m = j?.error?.message || ''; throw new Error(/INVALID|EMAIL_NOT_FOUND|MISSING_PASSWORD/.test(m) ? 'The email or the password is not right.' : /TOO_MANY/.test(m) ? 'Too many tries. Wait a few minutes.' : 'Sign-in did not work (' + (m || r.status) + ').'); }
  return j;
}
function keep(s) { sess = s; try { if (s) sessionStorage.setItem('b15:owner', JSON.stringify(s)); else sessionStorage.removeItem('b15:owner'); } catch { /* this tab only */ } }
async function signIn(email, password) {
  const j = await post(authURL('identitytoolkit.googleapis.com', 'accounts:signInWithPassword'), { email, password, returnSecureToken: true });
  keep({ id: j.idToken, refresh: j.refreshToken, exp: Date.now() + (Number(j.expiresIn) - 120) * 1000, uid: j.localId, email: j.email });
}
async function token() {
  if (!sess) return null;
  if (Date.now() > sess.exp) {
    const j = await post(authURL('securetoken.googleapis.com', 'token'), { grant_type: 'refresh_token', refresh_token: sess.refresh }, true);
    keep({ ...sess, id: j.id_token, refresh: j.refresh_token, exp: Date.now() + (Number(j.expires_in) - 120) * 1000 });
  }
  return sess.id;
}

// ----- data
const kvOf = async (dekB64) => (await X.sha256Hex('kv:' + dekB64)).slice(0, 8);
async function load() {
  const [adm, codes, accts, keys, g, gp] = await Promise.all([db.list('adm'), db.list('codes', ['u', 'x', 'ut', 't', 'kv']), db.list('acct', ['c', 'n', 'b', 't', 'moved', 'dv']), db.get('cfg/keys'), db.get('cfg/gate'), db.get('cfg/gatep')]);
  const k = X.fromDoc(keys); dek = k.dek ? X.unb64(k.dek) : null; kv = k.dek ? await kvOf(k.dek) : '';
  gate = g ? X.fromDoc(g) : null; gateCode = gp ? X.fromDoc(gp).g || '' : '';
  // the content was locked with a new key: the self-serve page gets it too, so its new codes carry the new key
  if (gate && dek && gateCode && gate.kv !== kv) await saveGate(gateCode, gate.on);
  const cm = new Map(codes.map((c) => [c.id, c])); const am = new Map();
  for (const a of accts) if (!a.moved) am.set(a.c, a);
  const all = new Map(); for (const a of accts) (all.get(a.c) || all.set(a.c, []).get(a.c)).push(a.id);
  rows = adm.map((m) => { const c = cm.get(m.id) || {}; const a = am.get(m.id);
    return { cid: m.id, code: m.code, z: m.z, label: m.n || '', self: !!m.self, req: m.r || '', made: m.t || 0, price: m.price || '', via: m.via || '', missing: !cm.has(m.id), used: !!c.u, cancelled: !!c.x, usedAt: c.ut || 0, kv: c.kv || '',
      acct: a ? { name: a.n, badge: a.b, last: a.t, devices: Object.values(a.dv || {}).filter((t) => t > Date.now() - 30 * 86400000).length } : null, acctIds: all.get(m.id) || [] }; })
    .sort((x, y) => y.made - x.made || x.label.localeCompare(y.label));
}
const stateOf = (r) => (r.cancelled ? 'cancelled' : r.used ? 'used' : 'unused');
const message = (r) => `Your B15 Study code: ${X.prettyCode(r.code)}\nOpen ${HOME} and choose "I have a code", then make your account (name, badge number, password).\nThe code works once. After that you log in on any device with your badge number and password.`;
async function copy(text, said = 'Copied') { try { await navigator.clipboard.writeText(text); toast(said); } catch { toast('Could not copy. Select the text and copy it by hand.', 5000); } }

async function makeCodes(labels) {
  if (!dek) throw new Error('The content key is not in the database yet. Tell Claude: the key was not pushed.');
  const made = [];
  for (let i = 0; i < labels.length; i += 100) {
    const writes = [];
    for (const label of labels.slice(i, i + 100)) {
      const code = X.newCode(); const cid = await X.codeId(code); const z = X.hex(crypto.getRandomValues(new Uint8Array(16))); const t = Date.now();
      writes.push({ path: `codes/${cid}`, set: { w: await X.wrap(await X.codeKey(code), dek, cid), z, u: false, a: '', ut: 0, x: false, t, v: 1, kv }, pre: { exists: false } });
      writes.push({ path: `adm/${cid}`, set: { code, z, n: label, t }, pre: { exists: false } });
      made.push({ code, label });
    }
    await db.commit(writes);
  }
  return made;
}
// cancelling also removes the student's batch membership (polls, live quiz, batch stats); it is made again on return
async function setCancelled(r, x) {
  const { memOf } = await import('./owner2.js');
  const mems = x ? await Promise.all(r.acctIds.map(memOf)) : [];
  await db.commit([{ path: `codes/${r.cid}`, set: { x }, only: ['x'] }, ...mems.map((h) => ({ path: `mem/${h}`, del: true }))]);
}
// a forgotten password: the code is opened again and its account removed; the student redeems the same code again
async function reopen(r) {
  await db.commit([{ path: `codes/${r.cid}`, set: { u: false, a: '', ut: 0, z: r.z, w: await X.wrap(await X.codeKey(r.code), dek, r.cid), kv }, only: ['u', 'a', 'ut', 'z', 'w', 'kv'] }, ...r.acctIds.map((id) => ({ path: `acct/${id}`, del: true }))]);
}
// deleting a self-serve code also frees its badge number, so that student can ask the page again
const removeCode = (r) => db.commit([{ path: `codes/${r.cid}`, del: true }, { path: `adm/${r.cid}`, del: true }, ...(r.req ? [{ path: `req/${r.req}`, del: true }] : []), ...r.acctIds.map((id) => ({ path: `acct/${id}`, del: true }))]);
// the self-serve page (get-code.html): its entry code opens a copy of the content key kept in cfg/gate
async function saveGate(code, on) {
  const k = await X.gateKeys(code);
  await db.commit([
    { path: 'cfg/gate', set: { w: await X.wrap(k.key, dek, 'gate'), h: await X.sha256Hex(k.p), on: !!on, kv, t: Date.now() } },
    { path: 'cfg/gatep', set: { g: X.normCode(code) } },
  ]);
  gate = { on: !!on, kv }; gateCode = X.normCode(code);
}
const gateURL = () => new URL('get-code.html', location.href).href;
// after the content was locked with a new key: every code's record gets the new key, wrapped the way it was
async function rekey(list, onStep) {
  let n = 0;
  for (const r of list) {
    const key = r.used ? await X.heldKey(r.code, r.z) : await X.codeKey(r.code);
    await db.patch(`codes/${r.cid}`, { w: await X.wrap(key, dek, r.cid), kv }, { only: ['w', 'kv'] }); onStep(++n);
  }
}

// ----- page
const when = (t) => (t ? new Date(t).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '');
function showSignIn(msg) {
  mount(app, html`<main class="lock" id="main"><form class="card" id="of" novalidate>
    <img class="logo img" src="icons/logo-512.webp" alt="" width="120" height="120"><h1 style="font-size:1.5rem">Owner sign-in</h1>
    <p class="muted">B15 Study codes and students.</p>
    <label class="field" for="em">Email<input id="em" type="email" autocomplete="username" required></label>
    <label class="field" for="pw">Password<input id="pw" type="password" autocomplete="current-password" required></label>
    <button class="btn primary" style="width:100%;margin-top:6px" id="go">${icon('lock')} Sign in</button>
    <p class="small ${msg ? 'err' : 'muted'}" id="omsg" role="alert" style="margin-top:12px">${msg || ''}</p></form></main>`);
  $('#of').addEventListener('submit', async (e) => {
    e.preventDefault(); const b = $('#go'); b.disabled = true; b.textContent = 'Signing in…';
    try { await signIn($('#em').value.trim(), $('#pw').value); await open(); }
    catch (ex) { showSignIn(ex.message); }
  });
}
async function open() {
  mount(app, html`<main class="lock"><div class="card" style="text-align:center"><p class="muted">Loading the codes…</p></div></main>`);
  try { await load(); } catch (ex) {
    if (ex.code === 'denied') { const uid = sess?.uid; keep(null); return showSignIn(`This sign-in is not the owner of B15 Study${uid ? ` (id ${uid})` : ''}.`); }
    return showSignIn(ex.code === 'offline' ? 'No connection. Check the internet and try again.' : 'Could not load: ' + (ex.code || ex.message));
  }
  draw();
}
function draw() {
  const n = { all: rows.length, unused: 0, used: 0, cancelled: 0 }; for (const r of rows) n[stateOf(r)]++;
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = rows.filter((r) => (filter === 'all' || stateOf(r) === filter) && words.every((w) => `${r.label} ${r.code} ${r.acct?.name || ''} ${r.acct?.badge || ''}`.toLowerCase().includes(w)));
  const stale = rows.filter((r) => !r.missing && r.kv !== kv);
  mount(app, html`<div class="ownerpage">
    <div class="seg" role="group" style="margin-bottom:12px"><button data-page="codes" aria-pressed="${page === 'codes'}">Codes and students</button><button data-page="batch" aria-pressed="${page === 'batch'}">Batch</button><button data-page="files" aria-pressed="${page === 'files'}">Publish files</button></div>
    ${page === 'batch' ? html`<div id="batchbox"></div>` : page === 'files' ? html`<div id="filesbox"></div>` : html`
    <header class="spread"><div><h1 style="margin:0">Codes and students</h1><p class="muted small" style="margin:4px 0 0">Signed in as ${sess.email || 'owner'}</p></div><div class="row"><button class="btn" id="reload">${icon('refresh')} Refresh</button><button class="btn" id="csv">${icon('dl')} Export list</button><button class="btn ghost" id="bye">Sign out</button></div></header>
    ${!dek ? html`<div class="note bad section">The content key is not in the database yet, so codes cannot be made.</div>` : ''}
    ${stale.length && dek ? html`<div class="note warn section"><b>The content was locked with a new key.</b> ${stale.length} code${stale.length > 1 ? 's' : ''} still carry the old one, so those students cannot open the site until you press this. <button class="btn sm primary" id="rekey" style="margin-left:8px">Give everyone the new key</button> <span id="rkmsg" class="small"></span></div>` : ''}
    <section class="card section"><h2 style="margin-top:0">${icon('plus')} New codes</h2>
      <p class="muted small" style="margin-top:0">One line per student: the name, or anything that tells you who the code is for. Each line gets its own one-time code.</p>
      <textarea id="names" rows="5" placeholder="Ahmed Saleh&#10;Sara 961999&#10;…" style="width:100%"></textarea>
      <div class="row" style="margin-top:10px"><button class="btn primary" id="make" ${dek ? '' : 'disabled'}>${icon('plus')} Make codes</button><span class="small muted">or</span><label class="row small" style="gap:6px"><input id="blank" type="number" min="1" max="300" value="10" style="width:80px"> <button class="btn" id="makeblank" ${dek ? '' : 'disabled'}>Make that many without names</button></label></div>
      ${fresh.length ? html`<div class="note ok section"><b>${fresh.length} new code${fresh.length > 1 ? 's' : ''}.</b> <button class="btn sm" id="copynew">${icon('copy')} Copy them all</button>
        <ul class="newcodes">${fresh.map((f) => html`<li><code>${X.prettyCode(f.code)}</code> ${f.label}</li>`)}</ul></div>` : ''}
    </section>
    <section class="card section"><h2 style="margin-top:0">${icon('users')} Self-serve code page</h2>
      <p class="muted small" style="margin-top:0">Students open <a href="${gateURL()}" target="_blank" rel="noopener">${gateURL()}</a>, type the entry code, then their name and badge number, and get their own one-time code at once (one per badge number). Anyone who has the entry code can get a code, so give it only to students who should have access. They show here with the label “self-serve”.</p>
      <div class="row"><label class="row small" style="gap:6px">Entry code <input id="gcode" value="${gateCode || 'B1511MSK'}" autocapitalize="characters" spellcheck="false" style="width:160px"></label>
        <span class="pill ${gate?.on ? 'ok' : ''}">${gate?.on ? 'Open' : gate ? 'Closed' : 'Not set up'}</span>
        <button class="btn sm primary" id="gsave" ${dek ? '' : 'disabled'}>${gate?.on ? 'Save the entry code' : 'Open the page'}</button>
        ${gate?.on ? html`<button class="btn sm" id="gclose">Close the page</button>` : ''}
        <button class="btn sm ghost" id="gcopy">${icon('copy')} Copy the link</button></div>
      <p class="small muted" style="margin-bottom:0">${rows.filter((r) => r.self).length} code${rows.filter((r) => r.self).length === 1 ? '' : 's'} made by the page so far. Deleting one lets that badge number ask again.</p>
    </section>
    <section class="section">
      <div class="toolbar"><label class="search">${icon('search')}<input type="search" id="oq" placeholder="Search name, badge number or code" value="${q}" aria-label="Search"></label></div>
      <div class="chips" style="margin-top:12px">${[['all', 'All'], ['unused', 'Not used yet'], ['used', 'Used'], ['cancelled', 'Cancelled']].map(([k, t]) => html`<button class="chip" data-f="${k}" aria-pressed="${filter === k}">${t} <span class="muted small">${n[k]}</span></button>`)}</div>
      <div class="codes" id="codes">${list.length ? list.map((r) => { const s = stateOf(r); return html`<article class="card coderow" data-cid="${r.cid}">
        <div class="cr-main"><b>${r.label || 'No name'}</b>${r.self ? html` <span class="pill">self-serve</span>` : ''}<code>${X.prettyCode(r.code)}</code>
          <span class="pill ${s === 'used' ? 'ok' : s === 'cancelled' ? 'bad' : ''}">${s === 'used' ? 'Used' : s === 'cancelled' ? 'Cancelled' : 'Not used yet'}</span></div>
        <div class="cr-sub small muted">${r.acct ? html`Account: <b>${r.acct.name}</b> · badge ${r.acct.badge} · ${r.acct.devices} device${r.acct.devices === 1 ? '' : 's'} in 30 days · last sync ${when(r.acct.last)}` : r.used ? 'Used, but it has no account now.' : `Made ${when(r.made)}`}${r.acct && r.acct.devices > 3 ? html` <span class="pill bad">many devices</span>` : ''}</div>
        <div class="row cr-acts">${s === 'unused' ? html`<button class="btn sm" data-a="msg">${icon('copy')} Copy message</button><button class="btn sm" data-a="code">Copy code</button><button class="btn sm ghost" data-a="del">Delete</button>` : ''}
          ${s === 'used' ? html`<button class="btn sm" data-a="reopen">Reset password</button><button class="btn sm danger" data-a="cancel">Cancel access</button>` : ''}
          ${s === 'cancelled' ? html`<button class="btn sm" data-a="restore">Give access back</button><button class="btn sm ghost" data-a="del">Delete</button>` : ''}</div>
      </article>`; }) : html`<p class="muted" style="margin-top:20px">${rows.length ? 'Nothing matches.' : 'No codes yet. Make the first ones above.'}</p>`}</div>
    </section>
    <p class="small muted section">Students open ${HOME}. A code makes one account; the student's work is locked with their own password and cannot be read here. “Reset password” opens the code again: the student types the same code and makes a new password.</p>`}
  </div>`);
  if (page === 'files') import('./owner3.js').then((m) => m.render($('#filesbox'), { dek }));
  if (page === 'batch') import('./owner2.js').then((m) => m.render($('#batchbox'), db, rows, { siteURL: './', saveSale: (cid, o) => db.patch(`adm/${cid}`, o, { only: Object.keys(o) }).then(() => { const r = rows.find((x) => x.cid === cid); if (r) Object.assign(r, o); }) }));
}
const lines = (list) => list.map((f) => `${f.label ? f.label + ': ' : ''}${X.prettyCode(f.code)}`).join('\n');
async function act(fn, done) { try { await fn(); await load(); draw(); if (done) toast(done); } catch (ex) { toast(ex.code === 'denied' ? 'Not allowed. Sign in again.' : 'That did not work: ' + (ex.code || ex.message), 5000); } }
on(app, 'click', '[data-page]', (e, t) => { page = t.dataset.page; sessionStorage.setItem('b15:otab', page); draw(); });
on(app, 'click', '#reload', () => act(async () => {}, 'Up to date'));
on(app, 'click', '#bye', () => { keep(null); showSignIn(''); });
on(app, 'click', '[data-f]', (e, t) => { filter = t.dataset.f; draw(); });
on(app, 'input', '#oq', debounce((e) => { q = e.target.value; draw(); const i = $('#oq'); i.focus(); i.setSelectionRange(q.length, q.length); }, 200));
on(app, 'click', '#make', async (e, t) => {
  const labels = $('#names').value.split('\n').map((s) => s.trim().slice(0, 60)).filter(Boolean);
  if (!labels.length) return toast('Type at least one name, one per line');
  if (labels.length > 300) return toast('300 at a time at most');
  t.disabled = true; t.textContent = 'Making…';
  await act(async () => { fresh = await makeCodes(labels); filter = 'unused'; }, `${labels.length} code${labels.length > 1 ? 's' : ''} made`);
});
on(app, 'click', '#makeblank', async (e, t) => {
  const k = Math.max(1, Math.min(300, Math.round(Number($('#blank').value) || 0)));
  t.disabled = true; t.textContent = 'Making…';
  await act(async () => { fresh = await makeCodes(Array(k).fill('')); filter = 'unused'; }, `${k} code${k > 1 ? 's' : ''} made`);
});
on(app, 'click', '#gsave', (e, t) => {
  const g = X.normCode($('#gcode').value); if (g.length < 6) return toast('The entry code needs at least 6 letters or digits', 4000);
  t.disabled = true; t.textContent = 'Saving…';
  act(() => saveGate(g, true), 'The page is open with entry code ' + g);
});
on(app, 'click', '#gclose', () => act(() => db.patch('cfg/gate', { on: false }, { only: ['on'] }), 'The page is closed'));
on(app, 'click', '#gcopy', () => copy(gateURL(), 'Link copied'));
on(app, 'click', '#copynew', () => copy(lines(fresh), 'All new codes copied'));
on(app, 'click', '#csv', () => download('\ufeff' + [['For', 'Code', 'State', 'Account name', 'Badge', 'Devices (30 days)', 'Last sync', 'Made'], ...rows.map((r) => [r.label, X.prettyCode(r.code), stateOf(r), r.acct?.name || '', r.acct?.badge || '', r.acct?.devices ?? '', when(r.acct?.last), when(r.made)])].map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n'), `b15-codes-${new Date().toISOString().slice(0, 10)}.csv`, 'text/csv'));
on(app, 'click', '#rekey', async (e, t) => {
  t.disabled = true; const stale = rows.filter((r) => !r.missing && r.kv !== kv);
  await act(() => rekey(stale, (i) => { const m = $('#rkmsg'); if (m) m.textContent = `${i} of ${stale.length}`; }), 'Everyone has the new key');
});
on(app, 'click', '[data-a]', async (e, t) => {
  const r = rows.find((x) => x.cid === t.closest('[data-cid]').dataset.cid); if (!r) return; const a = t.dataset.a; const who = r.acct?.name || r.label || 'this student';
  if (a === 'msg') return copy(message(r), 'Message copied. Paste it to the student.');
  if (a === 'code') return copy(X.prettyCode(r.code), 'Code copied');
  if (a === 'cancel') { if (await confirmBox(`Cancel access for ${who}?`, 'Their devices are locked the next time they open the site with internet. Their saved work is kept, and you can give access back.', { ok: 'Cancel access', danger: true })) await act(() => setCancelled(r, true), 'Access cancelled'); return; }
  if (a === 'restore') return act(() => setCancelled(r, false), 'Access is back');
  if (a === 'reopen') { if (await confirmBox(`Reset the password of ${who}?`, 'Their account is removed and the code works again: they type the same code and make a new password. Work saved on their own device is kept; work that was only in the account is lost.', { ok: 'Reset', danger: true })) await act(() => reopen(r), 'The code is open again. Tell the student to use it.'); return; }
  if (a === 'del') { if (await confirmBox('Delete this code?', r.used ? 'The code and its account are removed for good.' : 'The code is removed and can never be used.', { ok: 'Delete', danger: true })) await act(() => removeCode(r), 'Deleted'); }
});

(async function init() {
  try { const r = await fetch('content/key.json', { cache: 'no-cache' }); fb = (await r.json()).fb; } catch { /* handled below */ }
  if (!fb?.project) return mount(app, html`<main class="lock"><div class="card"><h1>Not set up yet</h1><p class="muted">This copy of the site has no database.</p></div></main>`);
  db = X.database(fb, token);
  try { sess = JSON.parse(sessionStorage.getItem('b15:owner') || 'null'); } catch { sess = null; }
  if (sess?.refresh) return open();
  showSignIn('');
})();
