// The batch's shared space in the database. Students are not signed in, so a student's device proves it belongs to a
// real, live account with a membership record mem/<h>, h = sha256('b15mem:' + account id). The record holds the
// account id and only the owner can read it; everything else carries h only, which does not say who the student is.
import * as store from './store.js';
import * as X from './access.js';
import { account, dbConf } from './sync.js';
import { localISO } from './ui.js';

export const db = () => { const c = dbConf(); return c ? X.database(c) : null; };
let pending = null;
/** -> h, after making sure the membership record exists; null when there is no account or no connection. */
export function member() {
  if (pending) return pending;
  pending = (async () => {
    const a = account(); const d = db(); if (!a || !d) return null;
    const h = await X.sha256Hex('b15mem:' + a.id);
    const s = store.get('ui:mem', null); if (s && s.h === h && s.ok) return h;
    try { await d.patch(`mem/${h}`, { a: a.id, t: Date.now() }, { pre: { exists: false } }); } catch (e) { if (e.code !== 'conflict') return null; }
    store.set('ui:mem', { h, ok: 1 }); return h;
  })().finally(() => { setTimeout(() => { pending = null; }, 1000); });
  return pending;
}
/** Counts this student once a day as "opened the site" (the owner sees only the number per day). */
export async function pingUse() {
  const day = localISO(); if (store.get('ui:used', '') === day) return;
  const h = await member(); const d = db(); if (!h || !d) return;
  try { await d.patch(`use/${day}/u/${h}`, { t: Date.now() }, { pre: { exists: false } }); } catch (e) { if (e.code !== 'conflict') return; }
  store.set('ui:used', day);
}
/** Instant announcements, calendar changes and open polls from the owner (cached 10 minutes). */
export async function feed(force = false) {
  const c = store.get('ui:feed', null);
  if (!force && c && Date.now() - c.at < 600000) return c;
  const d = db(); if (!d) return { ann: [], cal: [], poll: [] };
  const [ann, cal, poll] = await Promise.all(['ann', 'cal', 'poll'].map((k) => d.list(k).catch(() => null)));
  if (!ann && !cal && !poll) return c || { ann: [], cal: [], poll: [] };
  const out = { at: Date.now(), ann: ann || [], cal: cal || [], poll: poll || [] }; store.set('ui:feed', out); return out;
}

/** While the site is open: look for new announcements every 10 minutes; a new one shows a system notification
 *  when the student allowed notifications in Settings (works while the site or the installed app is open). */
let watching = 0;
export function watchFeed() {
  if (watching) return;
  const check = async (force) => {
    const f = await feed(force).catch(() => null); if (!f?.ann) return;
    const seen = store.get('ui:annSeenIds', null); const ids = f.ann.map((a) => a.id);
    store.set('ui:annSeenIds', ids); if (!seen) return; // first look: nothing counts as new
    const fresh = f.ann.filter((a) => !seen.includes(a.id) && (!a.until || a.until >= localISO()));
    if (!fresh.length) return;
    window.dispatchEvent(new CustomEvent('b15:ann', { detail: fresh }));
    if (store.settings().notify && 'Notification' in window && Notification.permission === 'granted') {
      const reg = await navigator.serviceWorker?.getRegistration?.().catch(() => null);
      for (const a of fresh.slice(0, 3)) { const t = a.title || 'B15 Study'; const o = { body: a.text, tag: 'ann-' + a.id, icon: 'icons/icon-192.png' }; try { if (reg) await reg.showNotification(t, o); else new Notification(t, o); } catch { /* not allowed here */ } }
    }
  };
  // the first look uses the copy kept from the last 10 minutes; a hidden page asks only when it may notify
  const idle = () => document.hidden && !(store.settings().notify && 'Notification' in window && Notification.permission === 'granted');
  check(false); watching = setInterval(() => { if (!idle()) check(true); }, 600000);
}
/** The "From the batch" card on Home: new announcements, open polls, calendar changes this week. */
export async function homeCard() {
  const f = await feed().catch(() => null); if (!f) return '';
  const today = localISO(); const wk = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const dismissed = store.get('ui:annOk', []);
  const ann = (f.ann || []).filter((a) => (!a.until || a.until >= today) && !dismissed.includes(a.id)).sort((a, b) => (b.t || 0) - (a.t || 0)).slice(0, 3);
  const votes = store.get('ui:votes', {}); const polls = (f.poll || []).filter((p) => p.open && votes[p.id] == null);
  const cal = (f.cal || []).filter((c) => c.date >= today && c.date <= wk);
  if (!ann.length && !polls.length && !cal.length) return '';
  const { html, icon } = await import('./ui.js');
  return html`<section class="card batchcard"><span class="pill batch">${icon('users')} From the batch</span>
    ${ann.map((a) => html`<div class="newsitem" style="margin-top:10px"><b>${a.title || 'Announcement'}</b><p style="margin:4px 0">${a.text}</p><button class="btn sm ghost" data-annok="${a.id}">Got it</button></div>`)}
    ${polls.length ? html`<a class="row-btn" href="#/polls" style="margin-top:10px">${icon('vote')} <span><b>${polls.length} poll${polls.length > 1 ? 's' : ''} waiting for your vote</b><br><small class="muted">${polls[0].q}</small></span></a>` : ''}
    ${cal.length ? html`<a class="row-btn" href="#/calendar" style="margin-top:10px">${icon('cal')} <span><b>${cal.length} schedule change${cal.length > 1 ? 's' : ''} this week</b><br><small class="muted">${cal[0].title}</small></span></a>` : ''}</section>`;
}

// ----- Challenge by badge number. A student is found by inv/<sha256('b15badge:' + badge)>, which holds the latest
// invitation to a duel room (a live/<room> quiz for two). Only someone who knows the badge number can find it.
export const badgeHash = (badge) => X.sha256Hex('b15badge:' + String(badge || '').replace(/\D/g, ''));
export async function myBadgeHash() { const a = account(); return a?.badge ? badgeHash(a.badge) : null; }
/** Sends an invitation to the badge number's owner. */
export async function invite(badge, room, name) {
  const h = await member(); const d = db(); if (!h || !d) throw Object.assign(new Error('offline'), { code: 'offline' });
  const bh = await badgeHash(badge);
  await d.patch(`inv/${bh}`, { m: h, n: String(name || 'A friend').slice(0, 30), r: room, t: Date.now() });
}
/** The newest invitation for this student (under 10 minutes old), or null. */
export async function myInvite() {
  const d = db(); const bh = await myBadgeHash(); if (!d || !bh) return null;
  const x = await d.get(`inv/${bh}`).catch(() => null); if (!x) return null;
  const v = X.fromDoc(x); return v && v.r && Date.now() - (v.t || 0) < 600000 ? v : null;
}
/** While the site is open: a toast (and a notification, if allowed) when a friend challenges this student. */
let duelWatch = 0;
export function watchDuels() {
  if (duelWatch) return;
  const check = async () => {
    if (document.hidden && !(store.settings().notify && 'Notification' in window && Notification.permission === 'granted')) return;
    const v = await myInvite(); if (!v) return;
    const seen = store.get('ui:duelSeen', ''); const key = `${v.r}:${v.t}`; if (seen === key) return;
    store.set('ui:duelSeen', key);
    window.dispatchEvent(new CustomEvent('b15:duel', { detail: v }));
    if (document.hidden && store.settings().notify && 'Notification' in window && Notification.permission === 'granted') {
      try { const reg = await navigator.serviceWorker?.getRegistration?.(); const o = { body: 'Tap to play now', tag: 'duel', icon: 'icons/icon-192.png' }; if (reg) await reg.showNotification(`${v.n} challenged you`, o); else new Notification(`${v.n} challenged you`, o); } catch { /* not allowed */ }
    }
  };
  // Each look is one database read, and the free plan has a daily limit for the whole batch: look every 20 s on the
  // Challenge page, every 90 s elsewhere, not at all once nobody has touched the page for 5 minutes, and at once
  // when the student comes back to it.
  let touched = Date.now(); let lastLook = 0;
  const look = () => { lastLook = Date.now(); check(); };
  const awake = () => { const back = Date.now() - touched > 300000; touched = Date.now(); if (back && Date.now() - lastLook > 20000) look(); };
  for (const ev of ['pointerdown', 'keydown', 'scroll']) addEventListener(ev, awake, { passive: true, capture: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { touched = Date.now(); if (Date.now() - lastLook > 20000) look(); } });
  setTimeout(look, 4000);
  duelWatch = setInterval(() => { if (Date.now() - touched > 300000) return; const gap = location.hash.startsWith('#/challenge') ? 19000 : 89000; if (Date.now() - lastLook >= gap) look(); }, 20000);
}

// ----- the shared Doctor's notes board: dn/<id> = { m, c: the note encrypted with the content key, t, k }.
// k = sha256(p) where p is a secret only the writer's device knows; the writer removes a note by blanking it with p.
const dnKey = async () => { const k = store.loadKey(); return k ? X.unb64(k) : null; };
// The whole board is read once, then only what is newer (a full read again every 10 minutes, which also drops notes
// their writer removed), so leaving the page open costs one read a time instead of one per note.
let dnAll = null; let dnFull = 0;
export async function boardList(full = false) {
  const d = db(); const key = await dnKey(); if (!d || !key) return null;
  const whole = full || !dnAll || Date.now() - dnFull > 600000;
  const newest = whole ? 0 : Math.max(0, ...[...dnAll.values()].map((n) => n.t || 0));
  const rows = await (whole ? d.list('dn') : d.query('', 'dn', ['t', newest, 'GREATER_THAN'])).catch(() => null);
  if (!rows) return dnAll && !whole ? [...dnAll.values()].sort((a, b) => b.t - a.t) : null;
  if (whole) { dnAll = new Map(); dnFull = Date.now(); }
  for (const r of rows) { if (!r.c) { dnAll.delete(r.id); continue; } try { dnAll.set(r.id, { id: r.id, t: r.t, ...(await X.unwrapJSON(key, r.c, 'dn')) }); } catch { /* not for this key */ } }
  return [...dnAll.values()].sort((a, b) => b.t - a.t);
}

// ----- "Report a mistake": sent to the owner page ("Mistake reports"). It travels as a suggested question marked
// with the key 'R!' (choice A = the word report, B = the question's number), so it needs no database rule of its own.
export const REPORT = 'R!';
export async function sendReport({ id, lec, stem, what, proof }) {
  const h = await member(); const d = db(); if (!h || !d) throw Object.assign(new Error('offline'), { code: 'offline' });
  await d.patch(`sug/${store.uid()}`, { m: h, n: '', lec: String(lec || '').slice(0, 30), stem: String(stem || '').slice(0, 1200), ch: { A: 'report', B: String(id).slice(0, 60) }, key: REPORT, why: String(what).slice(0, 1500), src: String(proof || '').slice(0, 200), st: 'new', t: Date.now() }, { pre: { exists: false } });
}
export async function boardAdd(note) {
  const h = await member(); const d = db(); const key = await dnKey(); if (!h || !d || !key) throw Object.assign(new Error('offline'), { code: 'offline' });
  const id = store.uid(); const p = store.uid() + store.uid();
  const c = await X.wrapJSON(key, { n: String(note.n || '').slice(0, 30), lec: note.lec, tags: (note.tags || []).slice(0, 5), x: String(note.x).slice(0, 4000) }, 'dn');
  await d.patch(`dn/${id}`, { m: h, c, t: Date.now(), k: await X.sha256Hex(p) }, { pre: { exists: false } });
  store.set('ui:dnMine', { ...store.get('ui:dnMine', {}), [id]: p }); return id;
}
export async function boardRemove(id) {
  const d = db(); const p = store.get('ui:dnMine', {})[id]; if (!d || !p) throw new Error('not yours');
  await d.patch(`dn/${id}`, { c: '', p }, { only: ['c', 'p'] });
  const m = store.get('ui:dnMine', {}); delete m[id]; store.set('ui:dnMine', m);
}
export const boardMine = (id) => !!store.get('ui:dnMine', {})[id];
