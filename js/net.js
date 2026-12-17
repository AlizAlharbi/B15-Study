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
  const check = async () => {
    const f = await feed(true).catch(() => null); if (!f?.ann) return;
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
  check(); watching = setInterval(check, 600000);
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
