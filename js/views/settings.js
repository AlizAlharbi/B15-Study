// Settings: look & accessibility, study defaults, this device's data (backup, move, wipe), lock.
import * as store from '../store.js';
import { lockNow } from '../crypto.js';
import * as D from '../data.js';
import { html, raw, mount, icon, on, $, $$, download, toast, confirmBox, localISO, fmtSize } from '../ui.js';
import * as offline from '../offline.js';
import * as updater from '../updater.js';
import * as sync from '../sync.js';

const SEGS = [
  ['theme', 'Theme', [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark'], ['night', 'Night (warm, for late study)']]],
  ['font', 'Font', [['default', 'Standard'], ['readable', 'Easy-read (dyslexia friendly)']]],
  ['size', 'Text size', [['m', 'Normal'], ['l', 'Large'], ['xl', 'Extra large']]],
  ['contrast', 'Contrast', [['normal', 'Normal'], ['high', 'High']]],
  ['motion', 'Animations', [['auto', 'Follow device'], ['reduce', 'Reduce']]],
  ['spacing', 'Line spacing', [['normal', 'Normal'], ['wide', 'Wide (easier to read)']]],
  ['links', 'Links', [['plain', 'Normal'], ['under', 'Always underlined']]],
  ['targets', 'Buttons', [['normal', 'Normal'], ['big', 'Bigger (easier to tap)']]],
];

const UA = navigator.userAgent;
const DEVICE = /iPad|iPhone|iPod/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1) ? 'ios' : /Android/.test(UA) ? 'android' : 'pc';
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const HOME_STEPS = [
  ['ios', 'iPad and iPhone', ['Open this site in <b>Safari</b> (the Home Screen option is not in every other browser).', 'Tap the <b>Share</b> button (the square with an arrow pointing up).', 'Choose <b>Add to Home Screen</b>, then tap <b>Add</b>.', 'Open B15 Study from its new icon, log in there, and tap <b>Save for offline use</b> on this page.'],
    'The Home Screen app keeps its own data, apart from Safari. To bring your progress across, make a backup in Safari (below) and restore it inside the app.'],
  ['android', 'Android', ['Open this site in <b>Chrome</b>.', 'Tap the <b>⋮</b> menu at the top right.', 'Choose <b>Add to Home screen</b> (or <b>Install app</b>), then confirm.', 'Open B15 Study from its icon and tap <b>Save for offline use</b> on this page.'], ''],
  ['pc', 'Computer', ['Open this site in <b>Chrome</b> or <b>Edge</b>.', 'Click the <b>install</b> icon at the right end of the address bar, or open the browser menu and choose <b>Install B15 Study</b>.', 'On a Mac with Safari: <b>File › Add to Dock</b>.', 'Open B15 Study from its icon and click <b>Save for offline use</b> on this page.'], ''],
];

export async function render(el, params, ctx) {
  let saving = null; // AbortController while a download runs
  const offState = () => {
    const s = offline.saved(); const mb = Math.max(1, Math.round((D.manifest()?.offline || 0) / 1048576));
    if (!offline.canSave()) return { text: 'This browser cannot keep the site for offline use. Try Safari, Chrome or Edge, outside private browsing.', can: false };
    if (!s) return { text: `Not saved on this device yet. The download is about ${mb} MB, so use Wi-Fi.`, can: true, label: 'Save for offline use' };
    const at = new Date(s.at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
    if (!offline.isCurrent()) return { text: `Saved on ${at}, but newer content has been published since. Save again to have the latest offline.`, can: true, label: 'Update the offline copy', warn: true };
    return { text: `Saved on ${at} and up to date. You can open the site with no internet.`, can: true, label: 'Save again', ok: true };
  };
  const draw = () => {
    const off = offState();
    const s = store.settings();
    let bytes = 0; for (const k of store.keys()) bytes += (localStorage.getItem('b15:' + k) || '').length * 2;
    mount(el, html`
      <h1>Settings</h1>
      <section class="card section"><h2 style="margin-top:0">Look & accessibility</h2>
        ${SEGS.map(([k, label, opts]) => html`<div style="margin:12px 0"><div class="small" style="font-weight:650;margin-bottom:6px" id="lb-${k}">${label}</div><div class="seg" role="group" aria-labelledby="lb-${k}">${opts.map(([v, t]) => html`<button data-set="${k}" data-v="${v}" aria-pressed="${String(s[k] === v)}">${t}</button>`)}</div></div>`)}
        <label class="check" style="margin:14px 0 4px"><input type="checkbox" id="praytog" ${s.prayer !== false ? 'checked' : ''}> Show prayer times at the top (Jeddah, Umm al-Qura calendar)</label>
        <label class="field" style="margin:14px 0 4px;max-width:360px">Exam countdown on Home<select id="timertog">${[['full', 'Days, hours, minutes and seconds'], ['days', 'Days only'], ['off', 'Hide it']].map(([v, t]) => html`<option value="${v}" ${(s.timer || 'full') === v ? 'selected' : ''}>${t}</option>`)}</select></label>
        <label class="field" style="margin:14px 0 4px;max-width:360px">"Ask B15 AI" button<select id="aifabtog"><option value="0" ${!store.get('ui:aiMini', false) ? 'selected' : ''}>Show the full button</option><option value="1" ${store.get('ui:aiMini', false) ? 'selected' : ''}>Small tab at the edge</option></select></label>
        <label class="check" style="margin:8px 0 4px"><input type="checkbox" id="notitog" ${s.notify ? 'checked' : ''}> Notify me of new announcements (while the site or the installed app is open)</label>
        <label class="check" style="margin:8px 0 4px"><input type="checkbox" id="bstog" ${s.batchShare !== false ? 'checked' : ''}> Add my first answers to the batch's “% right” (anonymous)</label>
        <p class="small muted">Everything on the site works with a keyboard, VoiceOver and Switch Control, and in landscape or portrait on iPad.</p>
      </section>
      <section class="card section"><h2 style="margin-top:0">You</h2>
        <label class="field" style="max-width:360px">Your name (only shown to you)<input id="nm" value="${s.name}" maxlength="40" autocomplete="given-name"></label>
        <h3 id="goal">Daily goal</h3>
        <p class="muted small" style="margin:0 0 8px">Shown as a ring on Home. A day counts for your streak when both numbers are reached. Put 0 to switch one off.</p>
        <div class="row"><label class="field" style="max-width:170px">Questions a day<input type="number" inputmode="numeric" min="0" max="500" step="5" id="goalq" value="${Number(s.goalQ) || 0}"></label>
          <label class="field" style="max-width:170px">Flashcards a day<input type="number" inputmode="numeric" min="0" max="500" step="5" id="goalf" value="${Number(s.goalF) || 0}"></label></div>
      </section>
      <section class="card section" id="offline"><h2 style="margin-top:0">Use without internet</h2>
        <p class="muted small" style="max-width:70ch">Saves every page, the question bank, study notes, flashcards, PBL cases and all photos of ${D.blockMeta().short} on this device. The big PDF files are not included: any file you have opened once while online (up to 8 MB) is kept as well. What is saved stays encrypted and opens only while you are logged in on this device.</p>
        <p class="offstate ${off.ok ? 'ok' : off.warn ? 'warn' : ''}" id="offtext" role="status">${off.ok ? icon('check') : icon('wifi')} <span>${off.text}</span></p>
        ${off.can ? html`<div class="row"><button class="btn primary" id="offgo">${icon('dl')} ${off.label}</button><button class="btn" id="offstop" hidden>Stop</button></div>
        <div class="offprog" id="offprog" hidden><div class="bar"><i style="width:0%"></i></div><span class="small muted" id="offn"></span></div>` : ''}
        <h3>Put it on your Home Screen</h3>
        ${standalone() ? html`<p class="small muted">You are using the installed app already.</p>` : html`<p class="muted small" style="max-width:70ch">It then opens full screen from its own icon, like an app.${DEVICE === 'ios' ? ' On iPad and iPhone this also matters for offline use: Safari may clear the saved data of a site you have not opened for a week, and Home Screen apps are not affected.' : ''}</p>
        <div class="row" id="instrow" ${window.b15Install ? '' : 'hidden'}><button class="btn" id="inst">${icon('dl')} Install B15 Study now</button></div>`}
        <div class="stack" style="gap:8px;margin-top:10px">${HOME_STEPS.map(([k, name, steps, extra]) => html`<details class="howto" ${k === DEVICE && !standalone() ? 'open' : ''}><summary><b>${name}</b></summary><ol>${steps.map((s) => html`<li>${raw(s)}</li>`)}</ol>${extra ? html`<p class="small muted">${extra}</p>` : ''}</details>`)}</div>
      </section>
      ${sync.enabled() ? html`<section class="card section" id="sync"><h2 style="margin-top:0">My account</h2>
        <p class="offstate ok">${icon('check')} <span>Logged in${sync.account().name ? ' as ' + sync.account().name : ''}. Your progress, notes and results follow you to your other devices: log in there with your badge number and password.</span></p>
        <a class="btn" href="#/sync">${icon('users')} Account, password and sync</a>
      </section>` : ''}
      ${sync.enabled() ? html`<section class="card section" id="ai"><h2 style="margin-top:0">B15 AI</h2>
        <p class="small muted" style="margin-top:0">Optional: connect your own free OpenRouter account, or use your own key for Google Gemini, ChatGPT or Claude. B15 AI then asks that service from this device. The key stays on this device.</p>
        <a class="btn" href="#/ai/key">${icon('spark')} Use my own AI account</a>
      </section>` : ''}
      <section class="card section" id="updates"><h2 style="margin-top:0">Updates</h2>
        <p class="muted small" style="max-width:70ch">When new files, questions or fixes are published, this device gets them by itself: the site checks each time you open or come back to it, and loads the new version when you change page, so nothing you are doing is interrupted. Your progress and notes are never touched${offline.saved() ? ', and your offline copy is refreshed with only what changed' : ''}.</p>
        <label class="check"><input type="checkbox" id="autoupd" ${s.autoUpdate !== false ? 'checked' : ''}> Update automatically</label>
        <div class="row" style="margin-top:12px"><button class="btn" id="updnow">${icon('refresh')} Check for updates now</button><span class="small muted" id="updmsg" role="status"></span></div>
        <p class="small muted" style="margin-top:10px">Content version: ${new Date(D.built()).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}${updater.state().version?.appV ? ` · site version ${updater.state().version.appV}` : ''}</p>
      </section>
      <section class="card section"><h2 style="margin-top:0">Your data on this device</h2>
        <p class="muted small">Progress, notes, flashcards, grades and results use about ${fmtSize(bytes)} in this browser. An encrypted copy is kept in your account for your other devices.</p>
        <div class="row">
          <button class="btn" id="exp">${icon('dl')} Back up (file)</button>
          <label class="btn" tabindex="0">${icon('up')} Restore from file<input type="file" id="imp" accept=".json,application/json" hidden></label>
          <button class="btn danger" id="wipe">${icon('trash')} Delete everything</button>
        </div>
        <p class="small muted" style="margin-top:8px">A backup file is an extra copy you keep yourself. Restoring merges your notes and replaces other saved items.</p>
      </section>
      <section class="card section"><h2 style="margin-top:0">Log out</h2>
        <p class="muted small">Logging out removes your account from this device. To come back you need your badge number and password.</p>
        <button class="btn" id="lock">${icon('lock')} Log out</button>
      </section>`);
  };
  draw();
  if (['offline', 'goal', 'updates', 'sync'].includes(params?.[0])) requestAnimationFrame(() => $('#' + params[0], el)?.scrollIntoView({ block: 'start' }));
  on(el, 'click', '#offgo', async () => {
    if (saving) return;
    saving = new AbortController();
    const go = $('#offgo', el); const stop = $('#offstop', el); const prog = $('#offprog', el); const bar = $('#offprog i', el); const n = $('#offn', el);
    go.disabled = true; stop.hidden = false; prog.hidden = false; n.textContent = 'Starting…';
    try {
      const r = await offline.saveOffline({ loadAllViews: ctx?.loadAllViews, signal: saving.signal, onProgress: (d, t) => { bar.style.width = `${Math.round(d / t * 100)}%`; n.textContent = `${d} of ${t} items`; } });
      if (r.stopped) toast('Stopped. What was downloaded so far is kept.');
      else if (r.failed > r.n * 0.02) toast(`${r.failed} items could not be downloaded. Check your connection and try again.`);
      else toast('Saved. The site now opens without internet on this device.');
    } catch (ex) { toast(ex.message || 'Could not save for offline use.'); }
    saving = null; if (el.isConnected) draw();
  });
  on(el, 'click', '#offstop', () => saving?.abort());
  on(el, 'change', '#autoupd', (e, t) => { store.saveSettings({ autoUpdate: t.checked }); toast(t.checked ? 'Updates will install by themselves' : 'You will be asked before each update'); });
  on(el, 'click', '#updnow', async (e, t) => {
    const msg = $('#updmsg', el); t.disabled = true; msg.textContent = 'Checking…';
    const r = await updater.check({ force: true }).catch(() => 'offline');
    if (!el.isConnected) return;
    t.disabled = false;
    if (r === 'new') { msg.textContent = 'New version found. Installing…'; setTimeout(() => updater.install(), 600); }
    else msg.textContent = r === 'offline' ? 'Could not reach the site. Check your internet connection.' : `You have the latest version (checked ${new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}).`;
  });
  on(el, 'click', '#inst', async () => { const p = window.b15Install; if (!p) return; p.prompt(); try { await p.userChoice; } catch { /* dismissed */ } window.b15Install = null; $('#instrow', el).hidden = true; });
  on(el, 'click', '[data-set]', (e, t) => {
    store.saveSettings({ [t.dataset.set]: t.dataset.v });
    $$(`[data-set="${t.dataset.set}"]`, el).forEach((b) => b.setAttribute('aria-pressed', String(b === t)));
  });
  on(el, 'change', '#goalq, #goalf', (e, t) => { const v = Math.max(0, Math.min(500, Math.round(Number(t.value) || 0))); t.value = v; store.saveSettings({ [t.id === 'goalq' ? 'goalQ' : 'goalF']: v }); toast('Goal saved'); });
  on(el, 'change', '#notitog', async (e, t) => {
    if (t.checked && 'Notification' in window && Notification.permission !== 'granted') { const p = await Notification.requestPermission().catch(() => 'denied'); if (p !== 'granted') { t.checked = false; toast('Notifications are blocked for this site in the browser settings.'); return; } }
    if (t.checked && !('Notification' in window)) { t.checked = false; toast('This browser cannot show notifications. On iPhone, add the site to the Home Screen first.'); return; }
    store.saveSettings({ notify: t.checked }); toast(t.checked ? 'You will be notified of new announcements' : 'Notifications off');
  });
  on(el, 'change', '#bstog', (e, t) => store.saveSettings({ batchShare: t.checked }));
  on(el, 'change', '#timertog', (e, t) => { store.saveSettings({ timer: t.value }); });
  on(el, 'change', '#aifabtog', (e, t) => { store.set('ui:aiMini', t.value === '1'); const w = document.querySelector('#aifabw'); const m = document.querySelector('#aifabmini'); if (w && m) { const show = !w.hidden || !m.hidden; w.hidden = !show || t.value === '1'; m.hidden = !show || t.value !== '1'; } });
  on(el, 'change', '#praytog', (e, t) => { store.saveSettings({ prayer: t.checked }); window.dispatchEvent(new Event('b15:settings')); });
  on(el, 'change', '#nm', (e, t) => { store.saveSettings({ name: t.value.trim().slice(0, 40) }); toast('Saved'); });
  on(el, 'click', '#exp', () => { download(store.exportAll(), `b15-study-backup-${localISO()}.json`, 'application/json'); toast('Backup downloaded'); });
  on(el, 'keydown', 'label.btn', (e, t) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); t.querySelector('input').click(); } });
  on(el, 'change', '#imp', async (e, t) => {
    const f = t.files[0]; if (!f) return;
    if (f.size > 20 * 1048576) return toast('That file is too big to be a backup.');
    try { const n = store.importAll(await f.text(), { merge: true }); store.saveSettings({}); toast(`Restored ${n} items`); draw(); }
    catch (ex) { toast(ex.message.includes('B15') ? ex.message : 'That file could not be read as a backup.'); }
  });
  on(el, 'click', '#wipe', async () => {
    if (!(await confirmBox('Delete everything?', 'All progress, notes, flashcards, grades and settings on this device will be deleted. You are logged out of this device first, so the copy in your account and on your other devices is kept. To erase it there too, delete your work there before you log out.', { ok: 'Delete everything', danger: true }))) return;
    await sync.logout({ send: false }); store.wipeAll(); lockNow(); location.hash = ''; location.reload();
  });
  on(el, 'click', '#lock', () => document.dispatchEvent(new CustomEvent('b15:logout')));
  return () => saving?.abort();
}
