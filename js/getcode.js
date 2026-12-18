// The self-serve code page (get-code.html). First the entry code the owner gave out (set on the owner page), then
// name + badge number: the page makes a one-time code for that student, the same kind the owner page makes, and
// shows it. One code per badge number. The database rules check the entry code (through a proof made from it) and
// the one-per-badge limit; the page cannot get past them.
import * as X from './access.js';
import { html, mount, icon, $, toast } from './ui.js';

const app = document.getElementById('app');
let db = null; let gate = null; let open = null; // open = { dek, p } once the entry code is right
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem('b15:gc:' + k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem('b15:gc:' + k, JSON.stringify(v)); } catch { /* private mode */ } } };
function waitMsg() { const w = store.get('wait', 0); return Date.now() < w ? `Too many tries. Wait ${Math.ceil((w - Date.now()) / 1000)} s.` : ''; }
function missed() { const f = store.get('fails', 0) + 1; store.set('fails', f); if (f >= 5) store.set('wait', Date.now() + Math.min(300, 15 * 2 ** (f - 5)) * 1000); }

const card = (body, msg = '', bad = false) => mount(app, html`<main class="lock" id="main">
  <form class="card fade-in" id="gcf" novalidate>
    <img class="logo img" src="icons/logo-512.webp" alt="B15/11 College of Medicine emblem" width="120" height="120">
    <h1 style="font-size:1.6rem">Get your code</h1>
    <p class="muted">B15 Study, for KSAU-HS College of Medicine Batch 15 students.</p>
    ${body}
    <p id="gcmsg" class="small ${bad ? 'err' : 'muted'}" style="margin-top:12px" role="alert">${msg}</p>
  </form></main>`);
const say = (m, bad = true) => { const p = $('#gcmsg'); if (p) { p.textContent = m; p.className = 'small ' + (bad ? 'err' : 'muted'); } };

function stepEntry(msg = '', bad = false) {
  open = null;
  card(html`<label class="field" for="ent">Entry code<input id="ent" autocapitalize="characters" autocomplete="off" spellcheck="false" required></label>
    <button class="btn primary" style="width:100%;margin-top:6px" id="go">${icon('right')} Continue</button>`, msg || 'Type the entry code you were given.', bad);
  $('#ent').focus();
}
function stepDetails(msg = '', bad = false) {
  card(html`<p class="muted" style="margin-bottom:4px"><b>Entry code accepted.</b> Write your name and badge number to get your personal code.</p>
    <label class="field" for="nm">Your name<input id="nm" autocomplete="name" maxlength="40" required></label>
    <label class="field" for="bd">Badge number<input id="bd" inputmode="numeric" autocomplete="off" placeholder="e.g. 961999" maxlength="14" required></label>
    <button class="btn primary" style="width:100%;margin-top:6px" id="go">${icon('check')} Get my code</button>`, msg || 'One code per badge number. Write your own badge number: you will log in with it.', bad);
  $('#nm').focus();
}
function stepDone(code, name, badge) {
  const pretty = X.prettyCode(code);
  card(html`<p class="muted" style="margin-bottom:4px">${name}, this is your code:</p>
    <p style="font-size:1.5rem;font-weight:700;letter-spacing:.06em;margin:8px 0;user-select:all"><code id="thecode">${pretty}</code></p>
    <button type="button" class="btn" style="width:100%" id="cp">${icon('copy')} Copy the code</button>
    <button type="button" class="btn primary" style="width:100%;margin-top:8px" id="redeem">${icon('right')} Redeem my code</button>`,
  'Press Redeem to make your account now (you choose a password). The code works once: after that you log in on any device with your badge number and password. Keep the code until your account is made.');
  app.onsubmit = (e) => e.preventDefault();
  app.onclick = async (e) => {
    // the student site checks the code at once and opens "make your account" with the name and badge number filled in
    if (e.target.closest('#redeem')) { try { sessionStorage.setItem('b15:gc:pre', JSON.stringify({ code, name, badge })); } catch { /* typed by hand then */ } location.href = './'; return; }
    if (e.target.closest('#cp')) { try { await navigator.clipboard.writeText(pretty); toast('Code copied'); } catch { toast('Select the code and copy it by hand.', 4000); } } };
}

async function loadGate() { const d = await db.get('cfg/gate'); gate = d ? X.fromDoc(d) : null; return gate; }

async function submit(e) {
  e.preventDefault();
  const btn = $('#go'); if (!btn || btn.disabled) return;
  const w = waitMsg(); if (w) return say(w);
  const label = btn.innerHTML; const busy = (t) => { btn.disabled = true; btn.textContent = t; }; const idle = () => { btn.disabled = false; btn.innerHTML = label; };
  try {
    if (!open) {
      const entry = $('#ent').value; if (!X.normCode(entry)) return;
      busy('Checking…');
      if (!(await loadGate())?.on) { idle(); return say('This page is closed right now. Ask the site owner for a code.'); }
      const k = await X.gateKeys(entry);
      let dek; try { dek = await X.unwrap(k.key, gate.w, 'gate'); } catch { missed(); idle(); return say('That entry code is not right.'); }
      store.set('fails', 0); open = { dek, p: k.p }; return stepDetails();
    }
    const name = $('#nm').value.replace(/\s+/g, ' ').trim(); const badge = X.digits($('#bd').value);
    if (name.length < 2) return say('Write your name.');
    if (badge.length < 4 || badge.length > 12) return say('The badge number is 4 to 12 digits.');
    busy('Making your code…');
    const code = X.normCode(X.newCode()); const cid = await X.codeId(code); const bh = await X.reqId(badge);
    const z = X.hex(crypto.getRandomValues(new Uint8Array(16))); const t = Date.now();
    try {
      await db.commit([
        { path: `codes/${cid}`, set: { w: await X.wrap(await X.codeKey(code), open.dek, cid), z, u: false, a: '', ut: 0, x: false, t, v: 1, kv: gate.kv || '', r: bh }, pre: { exists: false } },
        { path: `adm/${cid}`, set: { code, z, n: `${name} · ${badge}`, t, self: true, r: bh }, pre: { exists: false } },
        { path: `req/${bh}`, set: { c: cid, n: name, b: badge, p: open.p, t }, pre: { exists: false } },
      ]);
    } catch (ex) {
      if (ex.code !== 'denied' && ex.code !== 'conflict') throw ex;
      // refused: either the page was closed meanwhile, or this badge number already has its code
      const g = await loadGate();
      idle();
      if (!g?.on) return stepEntry('This page was closed. Ask the site owner for a code.', true);
      if (g.h !== await X.sha256Hex(open.p)) return stepEntry('The entry code was changed. Type the new one.', true);
      return say('A code was already given for this badge number. If it is lost, ask the site owner.');
    }
    stepDone(code, name, badge);
  } catch (ex) {
    idle(); say(ex.code === 'offline' ? 'No connection. Check the internet and try again.' : ex.code === 'busy' ? 'Too busy right now. Try again in a minute.' : 'That did not work: ' + (ex.code || ex.message));
  }
}

(async function init() {
  let fb = null;
  try { const r = await fetch('content/key.json', { cache: 'no-cache' }); fb = (await r.json()).fb; } catch { /* handled below */ }
  if (!fb?.project || !globalThis.crypto?.subtle) return card(html``, 'This copy of the site cannot make codes.', true);
  db = X.database(fb);
  app.onsubmit = (e) => { if (e.target.id === 'gcf') submit(e); };
  stepEntry();
})();
