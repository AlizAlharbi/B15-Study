// My account: who is logged in on this device, the state of sync, a new password, logging out.
import * as sync from '../sync.js';
import { html, mount, icon, on, $, toast, dialog } from '../ui.js';

const ago = (t) => {
  if (!t) return 'not yet';
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return 'just now'; if (s < 3600) return `${Math.round(s / 60)} min ago`;
  return new Date(t).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
};
const hideBadge = (b) => (b ? '•'.repeat(Math.max(0, String(b).length - 2)) + String(b).slice(-2) : '');
const PRIVACY = html`<section class="card section"><h2 style="margin-top:0">${icon('shield')} How it is kept private</h2>
  <ul class="tips">
    <li>Your work is <b>encrypted on this device</b> before it is sent. The key is made from your badge number and password, so the server keeps one unreadable record for you. Nobody can browse the records.</li>
    <li>The site owner can see the <b>name and badge number</b> on your account, when it last synced and on how many devices it is used. Your answers, notes and grades cannot be read by anyone but you.</li>
    <li>The record is kept in a Google Cloud database in Saudi Arabia (Dammam).</li>
    <li><b>Your password cannot be shown or sent to you.</b> If you forget it, ask the site owner to reset your account: you then make a new password with your code, and the work saved on your own device is kept.</li>
    <li>What is synced: question progress, the mistakes notebook, flashcards, lecture checklist and study plan, doctor's notes, grades, practical and exam results, your own calendar entries. Theme and text size stay on each device.</li>
  </ul></section>`;

export async function render(el) {
  const draw = () => {
    const a = sync.account(); const st = sync.status();
    if (!a) return mount(el, html`<h1>My account</h1><div class="note">You are not logged in on this device.</div>`);
    const bad = st.state && st.state !== 'ok';
    mount(el, html`<h1>My account</h1>
      <section class="card section syncbox"><h2 style="margin-top:0">${icon('users')} ${a.name || 'Your account'}</h2>
        <p style="margin:0 0 6px">Badge number ${hideBadge(a.badge)}</p>
        <p class="offstate ${bad ? 'warn' : 'ok'}" role="status" id="syncstate">${icon(bad ? 'wifi' : 'check')} <span>${bad ? st.msg || 'Waiting to sync.' : `Last synced ${ago(st.at)}.`}</span></p>
        <div class="row"><button class="btn primary" id="now">${icon('refresh')} Sync now</button></div>
        <h3>On your other devices</h3>
        <ol class="steps"><li>Open B15 Study there.</li><li>Choose <b>Log in</b> and enter your badge number and password. You do not need your code again.</li></ol>
        <p class="small muted">Each device sends what you do a little after you do it, and picks up the rest whenever you open the site. If you study with no internet, it catches up when you are back online.</p>
        <p class="small muted">Your account is for you only. Sharing your password gives away your own saved work, and an account used on many devices can be cancelled.</p>
      </section>
      <section class="card section"><h2 style="margin-top:0">Manage</h2>
        <div class="row"><button class="btn" id="pass">${icon('lock')} Change password</button><button class="btn" id="out">Log out of this device</button></div>
        <p class="small muted" style="margin-top:8px">After a new password your other devices ask you to log in again.</p>
      </section>${PRIVACY}`);
  };
  draw();
  const redraw = () => { if (el.isConnected && !document.querySelector('dialog[open]')) draw(); };
  window.addEventListener('b15:sync', redraw);
  on(el, 'click', '#now', async (e, t) => {
    t.disabled = true; const s = $('#syncstate span', el); if (s) s.textContent = 'Syncing…';
    const r = await sync.syncNow({ force: true });
    if (!el.isConnected) return;
    draw();
    if (r?.error) toast(r.msg); else if (!r?.off) toast(r?.pulled ? 'Synced. This device got the latest from your other device.' : 'Synced. Everything is up to date.');
  });
  on(el, 'click', '#out', () => document.dispatchEvent(new CustomEvent('b15:logout')));
  on(el, 'click', '#pass', () => {
    const d = dialog(html`<h2>Change password</h2><p class="muted">Your other devices will ask for the new password the next time they sync.</p>
      <form id="pf" novalidate>
      <label class="field">Current password<input name="current" type="password" autocomplete="current-password" maxlength="64" required></label>
      <label class="field">New password <small>8 characters or more, with at least one letter</small><input name="password" type="password" autocomplete="new-password" maxlength="64" required></label>
      <label class="field">New password again<input name="again" type="password" autocomplete="new-password" maxlength="64" required></label>
      <p class="small err" id="pmsg" role="alert"></p>
      <div class="row end"><button type="button" class="btn" id="pcancel">Cancel</button><button class="btn primary" id="pok">Change password</button></div></form>`);
    $('#pcancel', d).addEventListener('click', () => d.close());
    $('#pf', d).addEventListener('submit', async (e) => {
      e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); const msg = $('#pmsg', d);
      const b = $('#pok', d); b.disabled = true; b.textContent = 'Working…';
      try { await sync.changePassword(f); d.close(); toast('Password changed'); if (el.isConnected) draw(); }
      catch (ex) { msg.textContent = ex.message || 'Could not change the password. Try again.'; b.disabled = false; b.textContent = 'Change password'; }
    });
  });
  return () => window.removeEventListener('b15:sync', redraw);
}
