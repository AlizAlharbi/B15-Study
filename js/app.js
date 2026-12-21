// B15 Study — app entry: unlock, shell, hash router.
import { unlockFree, useRawKey, useFreeKey, isUnlocked, lockNow, keyFile, mode } from './crypto.js';
import * as updater from './updater.js';
import * as sync from './sync.js';
import { mountPrayer } from './praybar.js';
import * as store from './store.js';
import * as D from './data.js';
import { DESC } from './views/tools.js';
import { html, raw, mount, icon, toast, dialog, $, esc } from './ui.js';

const app = document.getElementById('app');

// The side menu, in groups. Each group has its own colour (data-cat) and can be folded away; the top one has no title.
// The side menu shows the main pages of each group (no `more`); the others are one tap away in that group's
// "More" link, which opens All tools at the group. Every page is in All tools.
const NAV = [
  { sep: '', cat: 'start' },
  { r: 'home', t: 'Home', i: 'home', tab: 'Home' },
  { r: 'continue', t: 'Continue where I left off', i: 'play' },
  { r: 'tools', t: 'All tools', i: 'grid' },
  { r: 'files', t: 'Files', i: 'folder' },
  { r: 'search', t: 'Search', i: 'search' },
  { r: 'ai', t: 'B15 AI', i: 'spark', when: () => D.aiShown() },
  { r: 'news', t: 'News', i: 'bell' },
  { r: 'imgsearch', t: 'Picture search', i: 'image', more: 1 },
  { sep: 'Plan', cat: 'plan' },
  { r: 'plan', t: 'Study plan', i: 'flag' },
  { r: 'schedule', t: 'Schedule', i: 'cal', tab: 'Schedule' },
  { r: 'examday', t: 'Exam day', i: 'clock' },
  { r: 'checklist', t: 'Lecture checklist', i: 'check', more: 1 },
  { r: 'changes', t: 'Changes over the years', i: 'chart', more: 1 },
  { sep: 'Learn', cat: 'learn' },
  { r: 'lectures', t: 'Lectures & notes', i: 'book' },
  { r: 'teach', t: 'Teach me', i: 'play' },
  { r: 'highyield', t: 'High-yield', i: 'star' },
  { r: 'inotes', t: 'Important notes', i: 'pin' },
  { r: 'flashcards', t: 'Flashcards', i: 'cards', tab: 'Cards' },
  { r: 'pbl', t: 'PBL cases', i: 'users' },
  { r: 'mindmap', t: 'Mind maps', i: 'route', more: 1 },
  { r: 'listen', t: 'Listen', i: 'volume', more: 1 },
  { r: 'highlights', t: 'My highlights', i: 'pen', more: 1 },
  { r: 'compare', t: 'Tell them apart', i: 'table', more: 1 },
  { r: 'pathways', t: 'Pathways', i: 'layers', more: 1 },
  { r: 'labvalues', t: 'Lab values', i: 'flask', more: 1 },
  { sep: 'Anatomy tools', cat: 'anat' },
  { r: 'nerves', t: 'Nerve injuries', i: 'nerve' },
  { r: 'dermatomes', t: 'Dermatomes & myotomes', i: 'map' },
  { r: '3d', t: '3D models', i: 'cube' },
  { r: 'muscles', t: 'Muscle drill', i: 'muscle', more: 1 },
  { r: 'bones', t: 'Bone builder', i: 'bone', more: 1 },
  { sep: 'Test yourself', cat: 'test' },
  { r: 'practice', t: 'Question bank', i: 'quiz', tab: 'Questions' },
  { r: 'aiq', t: 'AI practice questions', i: 'spark' },
  { r: 'ppdq', t: 'Student PPD & CDT questions', i: 'users' },
  { r: 'exam', t: 'Exam simulator', i: 'clock' },
  { r: 'qotd', t: 'Question of the day', i: 'bolt', more: 1 },
  { r: 'adaptive', t: 'Adaptive test', i: 'target', more: 1 },
  { r: 'rapid', t: 'Rapid fire', i: 'bolt', more: 1 },
  { r: 'cloze', t: 'Fill in the blanks', i: 'pen', more: 1 },
  { r: 'odd', t: 'Odd one out', i: 'shuffle', more: 1 },
  { r: 'cases', t: 'Patient cases', i: 'case', more: 1 },
  { sep: 'Fix my mistakes', cat: 'review' },
  { r: 'mistakes', t: 'My mistakes', i: 'redo' },
  { r: 'flagged', t: 'Flagged questions', i: 'flag' },
  { r: 'patterns', t: 'Mistake patterns', i: 'chart', more: 1 },
  { sep: 'OSPE', cat: 'ospe' },
  { r: 'ospe', t: 'OSPE anatomy', i: 'bone' },
  { r: 'models', t: 'Lab models in 3D', i: 'cube' },
  { r: 'slides', t: 'OSPE slides gallery', i: 'image' },
  { r: 'ospeday', t: 'OSPE mock day', i: 'clock', more: 1 },
  { r: 'atlas', t: 'Lab model atlas', i: 'pin', more: 1 },
  { r: 'picards', t: 'Picture cards', i: 'layers', more: 1 },
  { r: 'xray', t: 'X-ray & imaging', i: 'xray', more: 1 },
  { sep: 'OSCE & CRE', cat: 'osce' },
  { r: 'osce', t: 'OSCE trainer', i: 'steth' },
  { r: 'osce/tests', t: 'OSCE special tests', i: 'target' },
  { r: 'cre', t: 'CRE past papers', i: 'note' },
  { r: 'cds', t: 'Clinical skills slides', i: 'present', more: 1 },
  { sep: 'The batch', cat: 'batch' },
  { r: 'challenge', t: 'Challenge a friend', i: 'bolt' },
  { r: 'live', t: 'Live quiz', i: 'trophy' },
  { r: 'my-notes', t: "Doctor's notes", i: 'note' },
  { r: 'polls', t: 'Polls', i: 'vote', more: 1 },
  { r: 'calendar', t: 'Batch calendar', i: 'cal', more: 1 },
  { r: 'suggest', t: 'Suggest a question', i: 'send', more: 1 },
  { sep: 'Me', cat: 'me' },
  { r: 'progress', t: 'My progress', i: 'chart' },
  { r: 'settings', t: 'Settings', i: 'gear' },
  { r: 'report', t: 'Weekly report', i: 'note', more: 1 },
  { r: 'badges', t: 'Badges', i: 'award', more: 1 },
  { r: 'grades', t: 'Grade calculator', i: 'calc', more: 1 },
  { r: 'booklet', t: 'Make a booklet', i: 'dl', more: 1 },
  { r: 'sync', t: 'My account', i: 'users', more: 1 },
  { r: 'privacy', t: 'Privacy & security', i: 'shield', more: 1 },
  { r: 'health', t: 'Content status', i: 'check', more: 1 },
  { r: 'about', t: 'About', i: 'info', more: 1 },
];
{ let c = 'start'; for (const n of NAV) { if ('sep' in n) c = n.cat; else n.cat = c; } }
const GROUPS = NAV.filter((n) => 'sep' in n).map((g) => ({ ...g, items: NAV.filter((n) => n.r && n.cat === g.cat) }));
export const CATS = { start: 'B15 Study', plan: 'Plan', learn: 'Learn', anat: 'Anatomy tools', test: 'Test yourself', review: 'Fix my mistakes', ospe: 'OSPE', osce: 'OSCE & CRE', me: 'Me', batch: 'The batch' };
export const NAV_LIST = () => NAV;
// Groups are folded by default so the menu stays short; the ones you open are remembered on this device.
// The group of the page you are on always shows, and while you type in "Find a tool" every match shows.
const navOpen = () => { const a = store.get('ui:navOpen', ['start']); return new Set(Array.isArray(a) ? a : []); };
// Favorites: tools you star, kept in your settings (so they follow your account to other devices).
export const favs = () => { const f = store.settings().fav; return Array.isArray(f) ? f.filter((r) => NAV.some((n) => n.r === r)) : []; };
export function toggleFav(r) {
  const f = favs(); const i = f.indexOf(r); i >= 0 ? f.splice(i, 1) : f.push(r);
  store.saveSettings({ fav: f }); document.dispatchEvent(new CustomEvent('b15:fav')); return i < 0;
}
const favBtn = (r, t) => { const on = favs().includes(r); return html`<button type="button" class="favbtn" data-fav="${r}" aria-pressed="${on}" aria-label="${on ? 'Remove ' + t + ' from favorites' : 'Add ' + t + ' to favorites'}" title="${on ? 'Remove from favorites' : 'Add to favorites'}">${icon('star')}</button>`; };
export { favBtn };
let navFind = '';
function paintNav() {
  const open = navOpen(); const f = navFind;
  for (const g of document.querySelectorAll('.navg[data-g]')) {
    let any = false;
    for (const row of g.querySelectorAll('.nrow')) { const hit = !f || row.dataset.k.includes(f); row.hidden = !hit || row.dataset.when === '0'; if (hit && row.dataset.when !== '0') any = true; }
    g.hidden = !!f && !any;
    const shut = !f && g.dataset.g !== 'fav' && !open.has(g.dataset.g) && !g.querySelector('a[aria-current="page"]');
    g.classList.toggle('shut', shut); g.querySelector('.sep')?.setAttribute('aria-expanded', String(!shut));
  }
  const none = document.querySelector('#navnone'); if (none) none.hidden = !f || [...document.querySelectorAll('.navg[data-g]')].some((g) => !g.hidden);
}
function paintFav() {
  const box = document.querySelector('#ng-fav'); if (!box) return; const f = favs();
  mount(box, f.length ? html`${f.map((r) => { const n = NAV.find((x) => x.r === r); return navRow(n); })}` : html`<p class="navhint">Tap the ${icon('star')} beside any tool to keep it here.</p>`);
  const v = (location.hash.replace(/^#\/?/, '').split('/')[0] || 'home');
  for (const a of box.querySelectorAll('a[data-r]')) if (a.dataset.r === v) a.setAttribute('aria-current', 'page');
  for (const b of document.querySelectorAll('[data-fav]')) { const on = f.includes(b.dataset.fav); b.setAttribute('aria-pressed', String(on)); }
  const c = document.querySelector('[data-g="fav"] .sep small'); if (c) c.textContent = f.length || '';
  paintNav();
}
document.addEventListener('b15:fav', () => paintFav());
const navRow = (n) => html`<div class="nrow" data-k="${(n.t + ' ' + (DESC[n.r] || '') + ' ' + n.r).toLowerCase()}" data-when="${n.when && !n.when() ? '0' : '1'}"><a href="#/${n.r}" data-r="${n.r}" data-cat="${n.cat}">${icon(n.i)}<span>${n.t}</span></a>${favBtn(n.r, n.t)}</div>`;
// a dot beside "News" in the side menu while something there is unseen
async function newsDot() { try { const n = await (await import('./views/news.js')).unseen(); for (const a of document.querySelectorAll('[data-r="news"]')) a.toggleAttribute('data-dot', n > 0); } catch { /* not unlocked yet */ } }
document.addEventListener('b15:news-seen', () => { for (const a of document.querySelectorAll('[data-r="news"]')) a.removeAttribute('data-dot'); });
const VIEWS = {
  home: () => import('./views/home.js'), continue: () => import('./views/continue.js'), teach: () => import('./views/teach.js'), polls: () => import('./views/batchnet.js'), calendar: () => import('./views/batchnet.js'), suggest: () => import('./views/batchnet.js'), challenge: () => import('./views/batchnet.js'), live: () => import('./views/batchnet.js'), health: () => import('./views/batchnet.js'), read: () => import('./views/reader.js'), highlights: () => import('./views/reading.js'), booklet: () => import('./views/reading.js'), listen: () => import('./views/reading.js'), changes: () => import('./views/reading.js'), xray: () => import('./views/practicals.js'), picards: () => import('./views/practicals.js'), bones: () => import('./views/practicals.js'), ospeday: () => import('./views/practicals.js'), cases: () => import('./views/practicals.js'), imgsearch: () => import('./views/practicals.js'), nerves: () => import('./views/learntools.js'), muscles: () => import('./views/learntools.js'), dermatomes: () => import('./views/learntools.js'), labvalues: () => import('./views/learntools.js'), pathways: () => import('./views/learntools.js'), compare: () => import('./views/compare.js'), mindmap: () => import('./views/learntools.js'), tools: () => import('./views/tools.js'), examday: () => import('./views/examday.js'), report: () => import('./views/report.js'), badges: () => import('./views/badges.js'), qotd: () => import('./views/qotd.js'), adaptive: () => import('./views/adaptive.js'), rapid: () => import('./views/games.js'), cloze: () => import('./views/games.js'), odd: () => import('./views/games.js'), patterns: () => import('./views/patterns.js'), search: () => import('./views/search.js'), ai: () => import('./views/ai.js'), news: () => import('./views/news.js'), pbl: () => import('./views/pbl.js'), mistakes: () => import('./views/mistakes.js'), flagged: () => import('./views/flagged.js'), highyield: () => import('./views/highyield.js'), inotes: () => import('./views/inotes.js'), plan: () => import('./views/plan.js'), schedule: () => import('./views/schedule.js'), lectures: () => import('./views/lectures.js'),
  lecture: () => import('./views/lectures.js'), checklist: () => import('./views/checklist.js'), practice: () => import('./views/practice.js'), aiq: () => import('./views/aiq.js'), ppdq: () => import('./views/ppdq.js'), exam: () => import('./views/exam.js'),
  flashcards: () => import('./views/flashcards.js'), ospe: () => import('./views/ospe.js'), atlas: () => import('./views/atlas.js'),
  slides: () => import('./views/slides.js'), osce: () => import('./views/osce.js'), cds: () => import('./views/cds.js'), cre: () => import('./views/cre.js'), '3d': () => import('./views/lab3d.js'), models: () => import('./views/models.js'),
  grades: () => import('./views/grades.js'), 'my-notes': () => import('./views/mynotes.js'), progress: () => import('./views/progress.js'),
  files: () => import('./views/files.js'), settings: () => import('./views/settings.js'), sync: () => import('./views/sync.js'), privacy: () => import('./views/privacy.js'), about: () => import('./views/about.js'),
};

// ---------------- the first screen: log in, or use a code
// Two ways in. "Log in": badge number + password (any device after the first). "I have a code": a personal code is
// used once and leads straight to making the account; the free code opens only the free files.
function throttled() { const wait = store.get('lockwait', 0); return Date.now() < wait ? `Too many tries. Wait ${Math.ceil((wait - Date.now()) / 1000)} s.` : ''; }
function missed() { const fails = store.get('fails', 0) + 1; store.set('fails', fails); if (fails >= 5) store.set('lockwait', Date.now() + Math.min(300, 15 * 2 ** (fails - 5)) * 1000); }
function showLock(note, tab = 'in') {
  // get-code.html's "Redeem my code" leaves { code, name, badge } in this tab: the code is checked at once and the
  // account form opens with the name and badge number filled in
  let pre = null; try { pre = JSON.parse(sessionStorage.getItem('b15:gc:pre') || 'null'); sessionStorage.removeItem('b15:gc:pre'); } catch { pre = null; }
  const sent = pre?.code || '';
  if (sent) tab = 'code';
  let step = null; // { code } once a personal code was accepted and the account is being made
  const draw = (msg, bad) => {
    const body = step ? html`
        <p class="muted" style="margin-bottom:4px"><b>Your code is right.</b> Now make your account. The code works once: after this you log in on any device with your badge number and password.</p>
        <label class="field" for="nm">Your name<input id="nm" autocomplete="name" maxlength="40" value="${pre?.name || ''}" required></label>
        <label class="field" for="bd">Badge number<input id="bd" inputmode="numeric" autocomplete="username" placeholder="e.g. 961999" maxlength="14" value="${pre?.badge || ''}" required></label>
        <label class="field" for="pw">Password <small>8 characters or more, with at least one letter</small><input id="pw" type="password" autocomplete="new-password" maxlength="64" required></label>
        <label class="field" for="pw2">Password again<input id="pw2" type="password" autocomplete="new-password" maxlength="64" required></label>
        <button class="btn primary" style="width:100%;margin-top:6px" id="go">${icon('check')} Create my account</button>
        <button type="button" class="btn ghost sm" id="back" style="margin-top:8px">Use a different code</button>`
      : tab === 'in' ? html`
        <label class="field" for="bd">Badge number<input id="bd" inputmode="numeric" autocomplete="username" placeholder="e.g. 961999" maxlength="14" required></label>
        <label class="field" for="pw">Password<input id="pw" type="password" autocomplete="current-password" maxlength="64" required></label>
        <button class="btn primary" style="width:100%;margin-top:6px" id="go">${icon('lock')} Log in</button>`
      : html`
        <label class="field" for="code">Your code<input id="code" inputmode="text" autocapitalize="characters" autocomplete="off" spellcheck="false" value="${sent}" required></label>
        <button class="btn primary" style="width:100%;margin-top:6px" id="go">${icon('right')} Continue</button>
        <a class="small" href="get-code.html" style="display:block;margin-top:10px">No code yet? Get one</a>`;
    mount(app, html`<main class="lock" id="main">
      <form class="card fade-in" id="lockf" novalidate>
        <img class="logo img" src="icons/logo-512.webp" alt="B15/11 College of Medicine emblem" width="120" height="120">
        <h1 style="font-size:1.6rem">B15 Study</h1>
        <p class="muted">For KSAU-HS College of Medicine Batch 15 students.</p>
        ${step ? '' : html`<div class="seg lockseg" role="tablist"><button type="button" role="tab" data-tab="in" aria-selected="${tab === 'in'}">Log in</button><button type="button" role="tab" data-tab="code" aria-selected="${tab === 'code'}">I have a code</button></div>`}
        ${body}
        <p id="lockmsg" class="small ${bad ? 'err' : 'muted'}" style="margin-top:12px" role="alert">${msg || (step ? 'Your password never leaves this device: it locks your saved work before it is sent.' : tab === 'in' ? 'First time here? Choose “I have a code”.' : 'Type the code exactly as you received it.')}</p>
      </form></main>`);
    (step && pre?.badge ? $('#pw') : $('#lockf input'))?.focus();
  };
  draw(note, !!note);
  if (sent) setTimeout(() => $('#lockf')?.requestSubmit(), 0);
  app.onclick = (e) => {
    const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; return draw(); }
    if (e.target.closest('#back')) { step = null; tab = 'code'; draw(); }
  };
  app.onsubmit = async (e) => {
    if (e.target.id !== 'lockf') return;
    e.preventDefault();
    const say = (m, bad = true) => { const p = $('#lockmsg'); p.textContent = m; p.className = 'small ' + (bad ? 'err' : 'muted'); };
    const w = throttled(); if (w) return say(w);
    const btn = $('#go'); const label = btn.innerHTML; const busy = (t) => { btn.disabled = true; btn.textContent = t; }; const idle = () => { btn.disabled = false; btn.innerHTML = label; };
    try {
      if (step) {
        busy('Creating your account…');
        const r = await sync.redeem({ code: step.code, name: $('#nm').value, badge: $('#bd').value, password: $('#pw').value, again: $('#pw2').value });
        store.set('fails', 0); return enter(r.key);
      }
      if (tab === 'in') {
        busy('Logging in…');
        const r = await sync.login({ badge: $('#bd').value, password: $('#pw').value });
        store.set('fails', 0); return enter(r.key);
      }
      const code = $('#code').value; if (!code.trim()) return;
      busy('Checking…');
      // the free code first (it is checked on this device), then the personal codes (in the database)
      try { const fk = await unlockFree(code); store.saveFreeKey(fk); store.set('fails', 0); app.onclick = app.onsubmit = null; return await start(); } catch (ex) { if (ex.message !== 'wrong-code') throw ex; }
      const c = await sync.lookupCode(code);
      if (c.state === 'ok') { step = { code }; store.set('fails', 0); return draw(); }
      if (c.state === 'used') { tab = 'in'; return draw('This code has already been used. Log in with your badge number and password.', true); }
      missed(); idle(); say(c.state === 'cancelled' ? 'This code was cancelled. Ask the site owner.' : 'That code is not right. Check it and type it again.');
    } catch (ex) {
      idle();
      if (ex.code === 'notfound' || ex.code === 'code') missed();
      if (ex.code === 'used') { step = null; tab = 'in'; return draw(ex.message, true); }
      say(ex.code ? ex.message : 'Could not do that: ' + ex.message);
    }
  };
}
async function enter(key) {
  app.onclick = app.onsubmit = null;
  store.forgetFreeKey(); store.saveKey(key, true);
  await useRawKey(key);
  await start();
}
/** The account can no longer be used on this device (cancelled, reset, or the password was changed elsewhere). */
async function signedOut(why) {
  endView(); await sync.logout({ send: false }); lockNow(); store.forgetKey(); location.hash = '';
  showLock(sync.WHY[why] || sync.WHY.cancelled, why === 'reset' || why === 'gone' ? 'code' : 'in');
}
function askLogout() {
  const d = dialog(html`<h2>Log out of this device?</h2>
    <p class="muted">Your work is saved in your account. To come back you need your badge number and password.</p>
    <label class="check small"><input type="checkbox" id="lowipe"> Also remove my saved work from this device (tick this on a shared device)</label>
    <div class="row end" style="margin-top:14px"><button class="btn" data-v="0">Cancel</button><button class="btn primary" data-v="1">Log out</button></div>`);
  d.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-v]'); if (!b) return;
    if (b.dataset.v !== '1') return d.close();
    b.disabled = true; b.textContent = 'Saving your work…';
    const wipe = d.querySelector('#lowipe').checked;
    const r = await sync.logout({ wipe });
    d.close(); endView(); lockNow(); store.forgetKey(); location.hash = '';
    showLock(wipe && !r.sent ? 'You are logged out. Your saved work was kept on this device because it could not be sent to your account just now.' : '');
  });
}
document.addEventListener('b15:logout', askLogout);

// A friend's live challenge: a banner with "Play now" on whatever page is open.
window.addEventListener('b15:duel', (e) => {
  const v = e.detail; document.querySelector('.duelping')?.remove();
  const n = document.createElement('div'); n.className = 'duelping'; n.setAttribute('role', 'alert');
  mount(n, html`<span>${icon('bolt')} <b>${v.n}</b> challenged you to a live quiz</span><a class="btn sm primary" href="#/challenge/duel/${v.r}">Play now</a><button class="btn ghost sm" aria-label="Dismiss">${icon('x')}</button>`);
  n.querySelector('button').onclick = () => n.remove(); n.querySelector('a').onclick = () => n.remove();
  document.body.append(n); setTimeout(() => n.remove(), 120000);
});

// ---------------- B15 AI from any page: a side panel with the same chat; on a lecture page it reads that lecture.
let aiCtx = null; let aiStop = null;
function aiFab(view, rest, free) {
  const fab = $('#aifabw'); const dr = $('#aidrawer'); if (!fab) return;
  const show = !free && D.aiShown() && view !== 'ai'; const mini = !!store.get('ui:aiMini', false);
  fab.hidden = !show || mini; $('#aifabmini').hidden = !show || !mini; if (!show && dr && !dr.hidden) closeAI();
  aiCtx = ['lecture', 'teach', 'highyield', 'mindmap'].includes(view) && rest[0] && /^\d/.test(rest[0]) ? rest[0] : null;
}
async function openAI() {
  const dr = $('#aidrawer'); const body = $('#aidbody'); dr.hidden = false; document.body.classList.add('aiopen');
  $('#aidctx').textContent = aiCtx ? `Reading lecture ${aiCtx}` : 'Reading the whole site';
  if (aiStop) { aiStop(); aiStop = null; }
  mount(body, html`<p class="muted small" style="padding:16px">Opening…</p>`);
  const r = await (await import('./views/ai.js')).render(body, aiCtx ? [aiCtx] : [], { compact: true });
  aiStop = typeof r === 'function' ? r : null; body.querySelector('#aiq')?.focus();
}
function closeAI() { const dr = $('#aidrawer'); if (dr) dr.hidden = true; document.body.classList.remove('aiopen'); if (aiStop) { aiStop(); aiStop = null; } const b = $('#aidbody'); if (b) b.replaceChildren(); }
// the AI button shrinks to its icon once the page is scrolled, so it covers less of what is under it
// (it shows its label only at the top of Home; elsewhere the label comes back on hover)
{ let fc = null; const upd = () => { const home = /^#?\/?(home)?$/.test(location.hash); const c = !home || scrollY > 160; if (c !== fc) { fc = c; document.body.classList.toggle('fabc', c); } }; addEventListener('scroll', upd, { passive: true }); addEventListener('hashchange', upd); upd(); }
const setMini = (m) => { store.set('ui:aiMini', m); const show = !$('#aifabw').hidden || !$('#aifabmini').hidden; $('#aifabw').hidden = !show || m; $('#aifabmini').hidden = !show || !m; };
document.addEventListener('click', (e) => { if (e.target.closest('#aifabx')) { setMini(true); toast('Hidden. Tap the small AI tab at the right edge to bring it back.'); } else if (e.target.closest('#aifabmini')) setMini(false); else if (e.target.closest('#aifab')) openAI(); else if (e.target.closest('#aidclose')) closeAI(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.body.classList.contains('aiopen')) closeAI(); });

// ---------------- "Continue" in the top bar: back to the question you were on (views/continue.js)
async function contBtn(view, free) {
  const a = $('#contbtn'); if (!a) return;
  a.hidden = free || view === 'continue';
  try { const c = (await import('./cont.js')).current(D.currentBlockId()); a.title = c ? `Continue: ${c.head} · ${c.title}` : 'Continue: the next question you have not done'; } catch { /* keep the default title */ }
}

// ---------------- shell
function shell() {
  const blocks = D.blocks(); const cur = D.currentBlockId();
  const favG = html`<div class="navg favg" data-cat="start" data-g="fav"><button type="button" class="sep" aria-expanded="true" aria-controls="ng-fav" tabindex="-1">${icon('star')}<span>Favorites</span><small></small></button><div class="navitems" id="ng-fav"></div></div>`;
  const navHTML = GROUPS.map((g) => html`<div class="navg" data-cat="${g.cat}" data-g="${g.cat}"><button type="button" class="sep" aria-expanded="true" aria-controls="ng-${g.cat}"><i></i><span>${g.sep || 'Start here'}</span><small>${g.items.length}</small>${icon('right')}</button><div class="navitems" id="ng-${g.cat}">${g.items.map((n) => navRow(n))}</div></div>`);
  mount(app, html`<div class="shell">
    <aside class="side" id="side" aria-label="Main menu">
      <a class="brand" href="#/home"><img class="logo img" src="icons/logo-192.webp" alt="" width="44" height="44"><span><b>B15 Study</b><small>KSAU-HS · Batch 15</small></span></a>
      <label class="blockpick"><span class="sr">Block</span><select id="blocksel" aria-label="Block">${blocks.map((b) => html`<option value="${b.id}" ${b.id === cur ? 'selected' : ''}>${b.short} · ${b.code}</option>`)}</select></label>
      <label class="navfind"><span class="sr">Find a tool</span>${icon('search')}<input id="navf" type="search" placeholder="Find a tool" autocomplete="off"></label>
      <nav class="nav" aria-label="Sections">${favG}${navHTML}<p class="navhint" id="navnone" hidden>No tool matches. <a href="#/search">Search the notes</a> instead.</p><a class="navall" href="#/tools">${icon('grid')}<span>All tools, with what each is for</span></a></nav>
      <div class="foot">Made with <span class="heart" aria-label="love">♥</span> by A A<br><button class="btn ghost sm" id="lockbtn" style="padding:0;margin-top:6px">${icon('lock')} Log out</button></div>
    </aside>
    <div class="main-wrap" style="min-width:0">
      <div class="main">
        <header class="top"><button class="btn ghost icon-btn side-btn" id="sidebtn" aria-controls="side" aria-pressed="false" title="Hide or show the side menu">${icon('sidebar')}<span class="sr">Hide side menu</span></button><button class="btn ghost icon-btn menu-btn" id="menubtn" aria-label="Open menu" aria-controls="side" aria-expanded="false">${icon('menu')}</button><div class="title"><small id="pcat"></small><span id="ptitle"></span></div><div class="pray" id="pray" dir="rtl" lang="ar" hidden></div><a class="btn sm contbtn" href="#/continue" id="contbtn" title="Continue: go back to the question you were on">${icon('play')}<span>Continue</span></a><a class="btn ghost icon-btn" href="#/search" id="searchbtn" aria-label="Search" title="Search everything (press /)">${icon('search')}</a><span class="pill block" id="bpill">${D.blockMeta().short}</span></header>
        <main id="main" tabindex="-1"></main>
        <footer class="site"><span>Made with <span class="heart" aria-label="love">♥</span> by A A · B15/11</span><span><a href="#/privacy">Privacy</a> · <a href="#/about">About</a> · <a href="#/settings">Settings</a></span></footer>
      </div>
    </div>
    <div class="aifabw" id="aifabw" hidden><button type="button" class="aifab" id="aifab" aria-label="Ask B15 AI" aria-controls="aidrawer">${icon('spark')}<span>Ask B15 AI</span></button><button type="button" class="aifabx" id="aifabx" aria-label="Hide the Ask B15 AI button" title="Hide (a small AI tab stays at the edge)">${icon('x')}</button></div>
    <button type="button" class="aifabmini" id="aifabmini" hidden aria-label="Show the Ask B15 AI button" title="Ask B15 AI">${icon('spark')}<span>AI</span></button>
    <aside class="aidrawer" id="aidrawer" aria-label="B15 AI" hidden><div class="aidhead"><b>${icon('spark')} B15 AI</b><span class="small muted" id="aidctx"></span><button type="button" class="btn ghost icon-btn" id="aidclose" aria-label="Close">${icon('x')}</button></div><div class="aidbody" id="aidbody"></div></aside>
    <nav class="tabbar" aria-label="Quick sections">${NAV.filter((n) => n.tab).map((n) => html`<a href="#/${n.r}" data-r="${n.r}" data-cat="${n.cat}">${icon(n.i)}<span>${n.tab}</span></a>`)}<button type="button" id="morebtn" aria-controls="side">${icon('menu')}<span>More</span></button></nav>
  </div>`);
  const side = $('#side'); const mb = $('#menubtn');
  const close = () => { side.classList.remove('open'); mb.setAttribute('aria-expanded', 'false'); document.querySelector('.scrim')?.remove(); };
  const open = () => {
    side.classList.add('open'); mb.setAttribute('aria-expanded', 'true');
    const s = document.createElement('div'); s.className = 'scrim'; s.addEventListener('click', close); document.body.append(s);
    side.querySelector('a')?.focus();
  };
  mb.addEventListener('click', open); $('#morebtn').addEventListener('click', open);
  // Wide screens: hide/show the sidebar to give the page the whole width (remembered on this device).
  const sb = $('#sidebtn');
  const setSide = (hidden) => { document.documentElement.classList.toggle('side-hidden', hidden); sb.setAttribute('aria-pressed', String(hidden)); sb.querySelector('.sr').textContent = hidden ? 'Show side menu' : 'Hide side menu'; sb.title = hidden ? 'Show the side menu' : 'Hide the side menu'; };
  setSide(!!store.get('ui:sideHidden', false));
  sb.addEventListener('click', () => { const h = !document.documentElement.classList.contains('side-hidden'); store.set('ui:sideHidden', h); setSide(h); });
  side.addEventListener('click', (e) => { if (e.target.closest('a')) close(); });
  side.addEventListener('click', (e) => {
    const fb = e.target.closest('[data-fav]'); if (fb) { e.preventDefault(); const n = NAV.find((x) => x.r === fb.dataset.fav); toast(toggleFav(fb.dataset.fav) ? `${n.t} added to Favorites` : `${n.t} removed from Favorites`); return; }
    const b = e.target.closest('button.sep'); if (!b || b.parentElement.dataset.g === 'fav') return;
    const id = b.parentElement.dataset.g; const c = navOpen(); const isOpen = b.getAttribute('aria-expanded') === 'true';
    // the group of the page you are on keeps showing, so its link is never hidden
    if (isOpen && b.parentElement.querySelector('a[aria-current="page"]')) return toast('This group stays open while you are on one of its pages');
    isOpen ? c.delete(id) : c.add(id); store.set('ui:navOpen', [...c]); paintNav();
  });
  const nf = $('#navf');
  nf.addEventListener('input', () => { navFind = nf.value.trim().toLowerCase(); paintNav(); });
  nf.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const a = side.querySelector('.navg:not([hidden]) .nrow:not([hidden]) a'); if (a) { a.click(); location.hash = a.getAttribute('href'); nf.value = ''; navFind = ''; paintNav(); } } else if (e.key === 'Escape') { nf.value = ''; navFind = ''; paintNav(); } });
  paintFav();
  paintNav();
  closeSide = close;
  $('#blocksel').addEventListener('change', (e) => { store.saveSettings({ block: e.target.value }); shell(); route(); });
  mountPrayer($('#pray'));
  // bars that stick under the top bar need its height (it changes with the screen and the text size)
  new ResizeObserver(([x]) => document.documentElement.style.setProperty('--toph', Math.round(x.target.offsetHeight) + 'px')).observe($('header.top'));
  $('#lockbtn').addEventListener('click', askLogout);
}
// The free code: one page (Files, with the free files), no menu.
function freeShell() {
  mount(app, html`<div class="shell free">
    <div class="main-wrap" style="min-width:0">
      <div class="main">
        <header class="top"><a class="brand" href="#/files"><img class="logo img" src="icons/logo-192.webp" alt="" width="40" height="40"></a><div class="title"><small id="pcat"></small><span id="ptitle"></span></div><button class="btn sm" id="tologin">${icon('lock')} Log in</button></header>
        <main id="main" tabindex="-1"></main>
        <footer class="site"><span>Made with <span class="heart" aria-label="love">♥</span> by A A · B15/11</span><span><button class="btn ghost sm" id="leave" style="padding:0">Leave</button></span></footer>
      </div>
    </div>
  </div>`);
  const out = () => { endView(); lockNow(); store.forgetFreeKey(); location.hash = ''; showLock(); };
  $('#tologin').addEventListener('click', out); $('#leave').addEventListener('click', out);
}
let closeSide = null;
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeSide?.();
  // "/" opens search from anywhere (unless you are typing, or a pop-up is open)
  if (e.key === '/' && mode() === 'paid' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.target.closest?.('input,textarea,select,[contenteditable]') && !document.querySelector('dialog[open], .viewer')) {
    e.preventDefault(); if (location.hash.startsWith('#/search')) document.getElementById('sq')?.focus(); else go('search');
  }
});

// ---------------- router
let cleanup = null; let seq = 0; let curView = '';
// Pages that only show saved work: when another device's changes arrive they are drawn again, unless the student is in the middle of something.
const CALM = new Set(['home', 'progress', 'checklist', 'plan', 'mistakes', 'flagged', 'grades', 'my-notes', 'schedule', 'lectures', 'news']);
function syncArrived() { toast('Updated from your other device'); if (CALM.has(curView) && !updater.isTouched() && !document.querySelector('dialog[open], .viewer')) route(); }
export function go(path) { location.hash = '#/' + path; }
const dec = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
function endView() { try { cleanup?.(); } catch { /* ignore */ } cleanup = null; }
let started = false;
const loadAllViews = () => Promise.all(Object.values(VIEWS).map((f) => f()));
async function route() {
  if (!isUnlocked()) return;
  // "#my"-style hashes are jumps inside the page, not routes.
  if (location.hash.length > 1 && !location.hash.startsWith('#/')) return;
  const [name, ...rest] = (location.hash.replace(/^#\/?/, '') || 'home').split('/').map(dec);
  const free = D.isFree();
  const view = free ? 'files' : Object.hasOwn(VIEWS, name) ? name : 'home'; curView = view;
  // A newer version is waiting: a page change is the moment to load it (the new page opens on the new version).
  if (started && updater.dueAtNavigation()) { endView(); return updater.install(); }
  started = true;
  const my = ++seq;
  endView(); updater.pageShown();
  if (!free) newsDot();
  for (const a of document.querySelectorAll('[data-r]')) {
    if (a.dataset.r === view || (view === 'lecture' && a.dataset.r === 'lectures')) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  paintNav();
  aiFab(view, rest, free);
  contBtn(view, free);
  const main = $('#main'); if (!main) return;
  const navItem = NAV.find((n) => n.r === view);
  const cat = navItem?.cat || 'learn';
  $('#ptitle').textContent = navItem?.t || ({ lecture: 'Lecture', read: 'Reader' }[view] || '');
  $('#pcat').textContent = free ? 'B15 Study' : CATS[cat];
  document.documentElement.dataset.cat = cat;
  document.title = (navItem?.t ? navItem.t + ' · ' : '') + 'B15 Study';
  mount(main, html`<div class="empty"><div class="ph" style="height:180px;border-radius:16px"></div></div>`);
  try {
    const mod = await VIEWS[view]();
    if (my !== seq) return;
    // A fresh container per view, so delegated listeners from the last view die with it.
    const box = document.createElement('div'); box.className = 'view';
    main.replaceChildren(box);
    const r = await mod.render(box, rest, { go, route, view, loadAllViews });
    if (my !== seq) { if (typeof r === 'function') r(); return; }
    cleanup = typeof r === 'function' ? r : null;
    main.classList.remove('fade-in'); void main.offsetWidth; main.classList.add('fade-in');
    countUp(box);
    window.scrollTo({ top: 0 });
    main.focus({ preventScroll: true });
  } catch (e) {
    console.error(e);
    mount(main, html`<div class="note bad"><b>Something went wrong.</b> ${e.message}<br><a class="btn sm" href="./">Reload</a></div>`);
  }
}

// Numbers in stat cards count up once when a page opens.
function countUp(root) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'reduce') return;
  for (const b of root.querySelectorAll('.stat b')) {
    const m = b.textContent.match(/^(\d+)(.*)$/); if (!m || +m[1] < 2) continue;
    const end = +m[1], rest = m[2], t0 = performance.now();
    const step = (t) => { const k = Math.min(1, (t - t0) / 700); b.textContent = Math.round(end * (1 - (1 - k) ** 3)) + rest; if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }
}

function showRetry(title, msg) {
  mount(app, html`<main class="lock" id="main"><div class="card" style="text-align:center"><img class="logo img" src="icons/logo-512.webp" alt="" width="120" height="120"><h1 style="font-size:1.4rem">${title}</h1><p class="muted">${msg}</p><button class="btn primary" id="retry">${icon('refresh')} Try again</button></div></main>`);
  $('#retry').addEventListener('click', () => location.reload());
}
let checked = 0;
// Is the account still allowed in? Asked at start and every few hours; a device that is offline simply carries on.
async function verify() {
  if (mode() !== 'paid' || Date.now() - checked < 6 * 3600000) return;
  checked = Date.now();
  const r = await sync.checkAccess();
  if (!r.ok) return signedOut(r.why);
  if (r.key && r.key !== store.loadKey()) { store.saveKey(r.key, true); if (!updater.isTouched()) location.reload(); } // the content was locked with a new key
}
async function start() {
  try { await D.loadIndex(); }
  catch (e) {
    // Only a decryption failure means the saved key is wrong. A dropped connection must not log the student out.
    if (e?.name !== 'OperationError') return showRetry('Could not load the content', 'Check your internet connection, then try again. Your saved progress is safe on this device.');
    if (mode() !== 'paid') { lockNow(); store.forgetFreeKey(); return showLock('That code no longer works. Enter your code again.', 'code'); }
    // the content was locked with a new key: the account can fetch it
    const r = await sync.checkAccess();
    if (r.offline) return showRetry('Could not load the content', 'Check your internet connection, then try again. Your saved progress is safe on this device.');
    if (!r.ok) return signedOut(r.why);
    try { store.saveKey(r.key, true); await useRawKey(r.key); await D.loadIndex(); checked = Date.now(); }
    catch { return showRetry('Could not load the content', 'The site is being updated. Try again in a few minutes. Your saved progress is safe.'); }
  }
  // the way back from OpenRouter's sign-in page ("Connect OpenRouter" on the B15 AI page): take the one-time code out of the address
  let orBack = null;
  if (new URLSearchParams(location.search).has('code')) { try { const K = await import('./aikey.js'); orBack = await K.finishConnect({ allow: !D.isFree() && sync.enabled() }); } catch { orBack = null; } if (orBack) location.hash = orBack.ok ? '#/ai' : '#/ai/key'; }
  if (D.isFree()) { freeShell(); route(); updater.startUpdater({ loadAllViews: () => VIEWS.files(), beforeReload: endView }); return; }
  shell(); route();
  if (orBack) toast(orBack.ok ? 'OpenRouter is connected. B15 AI is ready.' : orBack.why);
  updater.startUpdater({ loadAllViews, beforeReload: endView });
  sync.start({ onRemote: syncArrived, onSignedOut: signedOut });
  verify();
  if (sync.enabled()) import('./net.js').then((m) => { m.pingUse().catch(() => {}); m.watchFeed(); m.watchDuels(); }).catch(() => {});
  if (!verifyTimer) { verifyTimer = setInterval(verify, 1800000); document.addEventListener('visibilitychange', () => { if (!document.hidden) verify(); }); }
}
let verifyTimer = 0;

window.addEventListener('hashchange', route);
// "How the batch did": fill in the batch's share right wherever a question footer appears (js/batch.js)
{ let t = 0; new MutationObserver(() => { if (t || !document.querySelector('[data-bstat]:not([data-done])')) return; t = setTimeout(async () => { t = 0; try { (await import('./batch.js')).fillBatch(document, D.currentBlockId()); } catch { /* not unlocked */ } }, 250); }).observe(document.getElementById('app') || document.body, { childList: true, subtree: true }); }
// the student's own AI key was saved or removed: show or hide the B15 AI menu entry
window.addEventListener('b15:aikey', () => { for (const a of document.querySelectorAll('.navitems a[data-r="ai"]')) a.parentElement.dataset.when = D.aiShown() ? '1' : '0'; paintNav(); });
// Tapping the menu link of the page you are on (e.g. from inside a quiz or simulator) brings you back to its start.
document.addEventListener('click', (e) => {
  const a = e.target.closest?.('a[href^="#"]'); if (!a || e.defaultPrevented) return;
  const href = a.getAttribute('href');
  if (href.startsWith('#/')) { if (href === location.hash) route(); return; }
  // In-page jump (e.g. "My doctor's notes", "Skip to content"): scroll there without leaving the page.
  e.preventDefault();
  const t = document.getElementById(href.slice(1)); if (!t) return;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'reduce';
  t.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
  if (!t.hasAttribute('tabindex')) t.setAttribute('tabindex', '-1');
  t.focus({ preventScroll: true });
});
window.addEventListener('b15:storage-error', () => toast('This browser is not saving data (private mode?). Progress will be lost when you close the tab.', 5000));

(async function init() {
  if (!window.crypto?.subtle) return mount(app, html`<div class="lock"><div class="card"><h1>Secure context needed</h1><p>Open the site through its https:// address.</p></div></div>`);
  let k;
  try { k = await keyFile(); } catch (e) {
    if (e instanceof TypeError) return showRetry('You are offline', 'B15 Study could not reach its content. Check your internet connection, then try again.');
    return mount(app, html`<div class="lock"><div class="card"><h1>Content not published yet</h1><p class="muted">${e.message}</p></div></div>`);
  }
  // The site lives on its own address; the old github.io address sends people there.
  if (k.home && location.hostname.endsWith('github.io')) return location.replace(k.home + location.hash);
  sync.configure(k.fb);
  const saved = store.loadKey();
  if (saved && sync.account()) { try { await useRawKey(saved); return start(); } catch { /* fall through to the first screen */ } }
  if (saved) store.forgetKey(); // a key from the old class code: it opens nothing now
  const fk = store.loadFreeKey();
  if (fk) { try { await useFreeKey(fk); return start(); } catch { store.forgetFreeKey(); } }
  showLock();
})();

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
// Browsers that can install the site as an app offer it here; Settings shows the button.
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); window.b15Install = e; });
export { esc };
