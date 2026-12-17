// Auto updater. The site has no install step: a "version" is whatever GitHub Pages serves. content/key.json names
// the current content (indexV) and the current app code (appV); when either differs from what this tab loaded,
// a newer version is out. With auto update on, it is installed by reloading at a moment that costs the student
// nothing: when they change page, or while the tab is in the background and the open page has not been touched.
// A reload never loses data: everything a student does is saved on the device as they go.
import { loadedVersion, remoteVersion, isUnlocked } from './crypto.js';
import * as store from './store.js';
import * as D from './data.js';
import * as offline from './offline.js';
import { html, mount, icon, toast } from './ui.js';

const MIN_GAP = 120000; // at most one check every 2 minutes, however often the tab gets focus
let lastCheck = 0; let pending = null; let bar = null; let touched = false; let hooks = {};
const flag = (k, v) => { try { if (v === undefined) return sessionStorage.getItem('b15:' + k); v === null ? sessionStorage.removeItem('b15:' + k) : sessionStorage.setItem('b15:' + k, v); } catch { /* storage blocked */ } return null; };
const auto = () => store.settings().autoUpdate !== false;
const sig = (v) => `${v.indexV || ''}/${v.appV || ''}`;

export const state = () => ({ pending: !!pending, lastCheck, auto: auto(), version: loadedVersion() });
/** The app calls this whenever a page is shown, and when the student first touches it. */
export function pageShown() { touched = false; }
export function pageTouched() { touched = true; }
export const isTouched = () => touched;
/** True when a newer version is waiting and it should be installed now, at a page change. */
export const dueAtNavigation = () => !!pending && auto();

/** Asks the server which version is current. force skips the 2-minute gap. Returns 'new', 'current' or 'offline'. */
export async function check({ force = false } = {}) {
  if (pending) return 'new';
  if (!force && (Date.now() - lastCheck < MIN_GAP || !navigator.onLine)) return 'current';
  lastCheck = Date.now();
  const mine = loadedVersion(); const now = await remoteVersion();
  if (!mine || !now) return 'offline';
  if (sig(mine) === sig(now)) return 'current';
  pending = now;
  // Reloaded for this exact version already and still behind (a cache in between is slow): do not loop, ask instead.
  if (auto() && flag('upd:tried') !== sig(now)) { if (document.hidden && !touched) install(); else showBar(true); }
  else showBar(false);
  return 'new';
}

/** Loads the new version. The address (and so the page the student is on, or going to) is kept. */
export function install() {
  if (!pending) return;
  flag('upd:tried', sig(pending)); flag('upd:done', '1');
  hooks.beforeReload?.();
  location.reload();
}

function showBar(quiet) {
  bar?.remove();
  bar = document.createElement('div'); bar.className = 'newbar' + (quiet ? ' quiet' : ''); bar.setAttribute('role', 'status');
  mount(bar, quiet
    ? html`<span><b>New version ready.</b> It installs when you change page.</span><span class="row"><button class="btn sm primary" data-now>${icon('refresh')} Update now</button><button class="btn sm ghost icon-btn" data-x aria-label="Hide">${icon('x')}</button></span>`
    : html`<span><b>A new version is ready.</b> Reload to get it. Your progress stays.</span><span class="row"><button class="btn sm primary" data-now>${icon('refresh')} Reload</button><button class="btn sm ghost" data-x>Later</button></span>`);
  bar.querySelector('[data-now]').addEventListener('click', install);
  bar.querySelector('[data-x]').addEventListener('click', () => { bar.remove(); bar = null; });
  document.body.append(bar);
}

/** Keeps a device's offline copy in step with the site, downloading only what changed. Runs quietly after start. */
async function refreshOffline() {
  if (!offline.canSave() || !offline.isReady() || !navigator.onLine || navigator.connection?.saveData) return;
  for (const b of D.blocks()) {
    if (!offline.saved(b.id) || offline.isCurrent(b.id)) continue;
    try { const r = await offline.saveOffline({ bid: b.id, loadAllViews: hooks.loadAllViews, onlyMissing: true }); if (!r.failed) toast(`Offline copy of ${b.short || b.id} updated`); }
    catch { /* next start tries again */ }
  }
}

/** Starts the updater once the site is unlocked and showing. */
export function startUpdater(h = {}) {
  hooks = h;
  if (flag('upd:done')) { flag('upd:done', null); toast('Updated to the latest version'); }
  const tick = () => { if (isUnlocked()) check().catch(() => {}); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (pending && auto() && !touched && flag('upd:tried') !== sig(pending)) install(); } else tick(); });
  window.addEventListener('focus', tick); window.addEventListener('online', tick);
  setInterval(tick, 600000);
  for (const ev of ['pointerdown', 'keydown', 'input']) document.addEventListener(ev, (e) => { if (e.target.closest?.('#main')) touched = true; }, { capture: true, passive: true });
  setTimeout(() => refreshOffline().catch(() => {}), 5000);
}
