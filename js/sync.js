// The student's account, and sync across their devices.
//
// A student gets in once with a personal code and must then make an account: name, badge number and a password.
// From then on any device is opened with badge number + password, and progress, notes, flashcards, grades and
// results follow the student. The keys and the database layout are described in js/access.js.
//
// How it stays private: everything is encrypted on this device before it leaves. The key, and the address of the
// student's record, both come from the badge number and password (PBKDF2). The server (a Firestore database) holds
// one unreadable record per student. The owner can see the name and badge number on an account, never its contents.
//
// How two devices agree: each device keeps "base", the state it last shared with the server. A sync compares
// base, this device and the server item by item (a three-way merge), so answers given on the iPad and on the phone
// between two syncs are both kept, and something deleted on one device is deleted on the other.
import * as store from './store.js';
import * as D from './data.js';
import { isUnlocked } from './crypto.js';
import * as X from './access.js';

const PREFIX = ['q', 'fc', 'check', 'grades', 'osce', 'ospe', 'ospes', 'cre', 'plan', 'qnote', 'mis', 'flag', 'day', 'notes', 'results', 'events', 'wl', 'conf', 'qotd', 'hl', 'badge', 'games', 'learn', 'teach', 'trev', 'cont'];
const ITER = 600000; // PBKDF2 rounds: about half a second on a phone, once per device
const MAX_D = 900000; // the server refuses a record over 1 MB
const PUSH_GAP = 90000; const PULL_GAP = 20000; const TICK = 300000;
const te = new TextEncoder(); const td = new TextDecoder();

const SAY = {
  offline: 'Could not reach the server. Check your internet connection and try again.',
  busy: 'The server is busy. Try again in a little while.',
  denied: 'The server refused this. Reload the page and try again.',
  big: 'There is too much saved data to sync. Shorten some very long notes, then try again.',
  off: 'You are not logged in on this device.',
};
export class SyncError extends Error { constructor(code, msg) { super(msg || SAY[code] || 'Sync did not work this time. Try again.'); this.code = code; } }
let conf = null; // { project, apiKey, host? } from content/key.json: where the database is. Not a secret.
export function configure(fb) { conf = fb?.project ? fb : null; }
const db = () => X.database(conf);
/** Where the database is (null when this copy of the site has none): for the batch-wide features in js/batch.js. */
export const dbConf = () => conf;
/** False when this copy of the site was built without a database. */
export const available = () => !!conf && !!globalThis.crypto?.subtle;
export function account() { const a = store.get('sync:acct', null); return a && typeof a === 'object' && a.v === 2 && typeof a.id === 'string' && a.id.length === 64 && typeof a.key === 'string' && typeof a.cid === 'string' ? a : null; }
export const enabled = () => !!account();
export function status() { const s = store.get('sync:st', {}); return s && typeof s === 'object' ? s : {}; }
function setStatus(patch) { store.rawPut('sync:st', JSON.stringify({ ...status(), ...patch })); window.dispatchEvent(new CustomEvent('b15:sync')); }

// ----- small helpers
const isObj = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const b64 = X.b64; const unb64 = X.unb64;
async function pipe(u8, stream) { return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(stream)).arrayBuffer()); }
export const digits = X.digits;
const aesKey = (a) => crypto.subtle.importKey('raw', unb64(a.key), 'AES-GCM', false, ['encrypt', 'decrypt']);
async function seal(obj, a) {
  let body = te.encode(JSON.stringify(obj)); let flag = 0;
  if (typeof CompressionStream === 'function') { try { body = await pipe(body, new CompressionStream('gzip')); flag = 1; } catch { /* send it plain */ } }
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: te.encode(a.id) }, await aesKey(a), body));
  const out = new Uint8Array(13 + ct.length); out[0] = flag; out.set(iv, 1); out.set(ct, 13);
  return b64(out);
}
async function open(d, a) {
  const u = unb64(d);
  let body = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.subarray(1, 13), additionalData: te.encode(a.id) }, await aesKey(a), u.subarray(13)));
  if (u[0] === 1) { if (typeof DecompressionStream !== 'function') throw new SyncError('old-browser', 'This browser is too old for sync.'); body = await pipe(body, new DecompressionStream('gzip')); }
  const obj = JSON.parse(td.decode(body));
  if (!isObj(obj)) throw new SyncError('bad-record');
  return obj;
}

// ----- the server: one document per student, reached with plain HTTPS (no sign-in, no tracking, no cookies)
async function srv(p) {
  try { return await p; }
  catch (e) {
    if (e instanceof X.DbError) { if (e.code === 'conflict') return 'conflict'; throw new SyncError(e.code === 'server' ? 'server' : e.code, e.code === 'server' ? `The server answered ${e.status}.` : undefined); }
    throw e;
  }
}
const head = (id) => srv(db().get(`acct/${id}`, ['t', 'dv', 'moved']));
const fetchDoc = (id) => srv(db().get(`acct/${id}`));
// Each device adds itself (a random id, no name) to a small list on the record, so the owner can see on how many
// devices an account is used. Only the 12 most recent are kept.
function deviceId() { let d = store.rawGet('sync:dev'); if (!/^d[0-9a-f]{10}$/.test(d || '')) { d = 'd' + X.hex(crypto.getRandomValues(new Uint8Array(5))); store.rawPut('sync:dev', d); } return d; }
function devices(doc) {
  const dv = X.fromDoc(doc).dv; const m = isObj(dv) ? { ...dv } : {}; m[deviceId()] = Date.now();
  return Object.fromEntries(Object.entries(m).filter(([k, v]) => /^d[0-9a-f]{10}$/.test(k) && typeof v === 'number').sort((a, b) => b[1] - a[1]).slice(0, 12));
}
// (a commit, not a PATCH: the "only if unchanged since" condition is honoured the same way everywhere)
async function put(id, d, prevUT, dv) {
  const r = await srv(db().commit([{ path: `acct/${id}`, set: { d, t: Date.now(), dv }, only: ['d', 't', 'dv'], pre: { updateTime: prevUT } }]));
  return r === 'conflict' || !r ? r : { updateTime: r.writeResults?.[0]?.updateTime || r.commitTime };
}

// ----- what is synced: the student's own work per block. Look-and-feel settings and this device's keys stay put.
const blockIds = () => { try { return new Set((D.site()?.blocks || []).map((b) => b.id)); } catch { return new Set(); } };
const KEY_OK = /^[a-z]+:[\w.-]{1,40}$/;
const UI_KEYS = new Set(['ospe:tab', 'fc:src', 'fc:sel', 'check:filter']);
const prefixOK = (k) => KEY_OK.test(k) && PREFIX.includes(k.slice(0, k.indexOf(':'))) && !UI_KEYS.has(k);
function isMine(k, ids = blockIds()) { return prefixOK(k) && ids.has(k.slice(k.indexOf(':') + 1)); }
function readLocal(extra = []) {
  const ids = blockIds(); const out = {};
  for (const k of store.keys()) if (isMine(k, ids)) { const v = store.rawGet(k); if (v != null) out[k] = v; }
  for (const k of extra) if (!(k in out) && prefixOK(k)) { const v = store.rawGet(k); if (v != null) out[k] = v; }
  return out;
}
let baseMem = null;
function base() {
  if (baseMem) return baseMem;
  try { const b = JSON.parse(store.rawGet('sync:base') || 'null'); baseMem = isObj(b) ? b : null; } catch { baseMem = null; }
  return baseMem;
}
function setBase(b) { baseMem = b; if (!store.rawPut('sync:base', JSON.stringify(b))) throw new SyncError('full', 'This device has no room left to keep sync working. Free some space in the browser, then try again.'); }
let mt = null; let mtTimer = 0;
function times() { if (!mt) { const m = store.get('sync:mt', {}); mt = isObj(m) ? m : {}; } return mt; }
function saveTimes() { clearTimeout(mtTimer); mtTimer = 0; if (mt) store.rawPut('sync:mt', JSON.stringify(mt)); }

// ----- the merge
const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
// numbers that only ever count up: two devices' additions are both kept
function counter(path) {
  const k = path[0];
  if (k.startsWith('q:')) return path.length === 3 && (path[2] === 'a' || path[2] === 'c');
  if (k.startsWith('day:')) return path.length === 3 && (path[2] === 'q' || path[2] === 'f');
  if (k.startsWith('mis:')) return path.length === 2 && path[1] === '_done';
  if (k.startsWith('conf:')) return path.length === 3 && (path[2] === 'a' || path[2] === 'c');
  return false;
}
const newest = (path) => path[0].startsWith('q:') && path.length === 3 && path[2] === 'last';
const idOf = (x) => (isObj(x) && x.id != null ? 'i' + x.id : 'j' + JSON.stringify(x));
const listOK = (a) => Array.isArray(a) && a.every(isObj);
/** b = what both sides last agreed on, l = this device, r = the server. pref says who wins a true clash ('l' or 'r').
 *  nb = there is no "b" for this item at all (a device joining for the first time): its counts may be a copy of the
 *  other device's (a restored backup), so the larger one is taken instead of adding them up. */
export function merge3(b, l, r, path, pref, nb = false) {
  if (typeof l === 'number' && typeof r === 'number' && counter(path)) {
    if (nb) return Math.max(l, r);
    const b0 = typeof b === 'number' ? b : 0; return l === b0 ? r : r === b0 ? l : Math.max(0, l + r - b0);
  }
  if (same(l, r)) return l;
  if (same(b, l)) return r;
  if (same(b, r)) return l;
  if (isObj(l) && isObj(r)) {
    const bb = isObj(b) ? b : {}; const out = {};
    for (const k of new Set([...Object.keys(l), ...Object.keys(r)])) { const v = merge3(bb[k], l[k], r[k], [...path, k], pref, nb); if (v !== undefined) out[k] = v; }
    // a question answered on both devices: "was it wrong last time" follows the later answer
    if (path.length === 2 && path[0].startsWith('q:') && 'wrongLast' in out) out.wrongLast = ((Number(l.last) || 0) >= (Number(r.last) || 0) ? l : r).wrongLast ?? out.wrongLast;
    return out;
  }
  if (path.length === 1 && listOK(l) && listOK(r)) return mergeList(listOK(b) ? b : [], l, r, path, pref, nb);
  if (typeof l === 'number' && typeof r === 'number' && newest(path)) return Math.max(l, r);
  if (l === undefined) return r; // deleted here, changed there: the change is kept
  if (r === undefined) return l;
  return pref === 'l' ? l : r;
}
function mergeList(b, l, r, path, pref, nb) {
  const B = new Map(b.map((x) => [idOf(x), x])); const L = new Map(l.map((x) => [idOf(x), x])); const R = new Map(r.map((x) => [idOf(x), x]));
  const first = (pref === 'l' ? l : r).map(idOf); const second = (pref === 'l' ? r : l).map(idOf);
  const inFirst = new Set(first); const out = []; const seen = new Set();
  const add = (id) => { if (seen.has(id)) return; seen.add(id); const v = merge3(B.get(id), L.get(id), R.get(id), [...path, id], pref, nb); if (v !== undefined) out.push(v); };
  // what the other side added at the front of its list (newest-first lists) stays at the front
  let i = 0; while (i < second.length && !inFirst.has(second[i])) add(second[i++]);
  first.forEach(add); second.slice(i).forEach(add);
  return path[0].startsWith('results:') ? out.slice(0, 200) : out;
}
function mergeRaw(k, b, l, r, pref) {
  const p = (v) => (v === undefined ? undefined : JSON.parse(v));
  try { const m = merge3(p(b), p(l), p(r), [k], pref, b === undefined); return m === undefined ? undefined : JSON.stringify(m); }
  catch { return pref === 'l' ? l : r; }
}
/** Merges every synced item. Returns the agreed state, its change times, and what has to be written on this device. */
export function mergeAll(B, L, R, lmt, rmt, now = Date.now()) {
  const M = {}; const mtM = {}; const toLocal = {};
  for (const k of new Set([...Object.keys(B), ...Object.keys(L), ...Object.keys(R)])) {
    if (!prefixOK(k)) continue;
    const b = B[k]; const l = L[k]; const r = typeof R[k] === 'string' && R[k].length < 2e6 ? R[k] : undefined;
    const lt = l === b ? Number(lmt[k]) || 0 : Number(lmt[k]) || now; const rt = Number(rmt[k]) || 0;
    let m;
    if (l === r) m = l; else if (b === l) m = r; else if (b === r) m = l; else m = mergeRaw(k, b, l, r, lt >= rt ? 'l' : 'r');
    if (m !== undefined) M[k] = m;
    mtM[k] = m === l && m !== r ? lt : m === r && m !== l ? rt : Math.max(lt, rt);
    if (m !== l) toLocal[k] = m ?? null;
  }
  return { M, mtM, toLocal };
}
const sameState = (a, b) => { const ka = Object.keys(a); return ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k]); };

// ----- one round: look at the server, merge, send what is new
let busy = null; let hooks = {}; let pausedUntil = 0; let lastRound = 0; let lastPush = 0; let changeSeq = 0; let pushTimer = 0;
export function syncNow(opts = {}) {
  if (busy) return busy;
  busy = round(opts).catch((e) => fail(e)).finally(() => { busy = null; });
  return busy;
}
function fail(e) {
  const code = e instanceof SyncError ? e.code : e?.name === 'OperationError' ? 'bad-record' : 'error';
  if (code === 'busy') pausedUntil = Date.now() + 3600000;
  const msg = {
    offline: 'No connection to the server right now. Your work is saved on this device and will be sent later.',
    busy: 'The server is busy. Your work is saved on this device and will be sent later.',
    denied: 'The server refused the save. Reload the page, then try again.',
    big: 'There is too much saved data to sync. Shorten some very long notes, then try again.',
    'bad-record': 'The saved copy could not be read. Log out and log in again with your badge number and password.',
  }[code] || e?.message || 'Sync did not work this time.';
  if (enabled()) setStatus({ state: code === 'offline' ? 'offline' : code === 'busy' ? 'paused' : 'error', msg, tried: Date.now() });
  if (!(e instanceof SyncError)) console.error(e);
  return { error: code, msg };
}
async function round({ force = false } = {}) {
  const a = account();
  if (!a || !available() || !isUnlocked()) return { off: true };
  if (navigator.onLine === false) throw new SyncError('offline');
  if (!force && Date.now() < pausedUntil) return { paused: true };
  lastRound = Date.now();
  let pulled = 0; let pushed = false;
  for (let attempt = 0; attempt < 4; attempt++) {
    const seq = changeSeq; const st = status();
    // 1. what does the server hold? A tiny request first; the whole record only when it changed.
    let B = base(); let R; let rmt = {}; let ut = null;
    const h = await head(a.id);
    if (h === 'conflict') continue;
    if (!account() || account().id !== a.id) return { off: true };
    // no record any more (the owner reset or removed the account), or the password was changed on another device
    if (!h || X.fromDoc(h).moved) { const why = h ? 'moved' : (await checkAccess()).why || 'gone'; try { hooks.onSignedOut?.(why); } catch (e) { console.error(e); } return { off: true, ended: why }; }
    if (h.updateTime !== st.ut || !B) {
      const full = await fetchDoc(a.id);
      if (!full?.fields?.d) continue;
      const obj = await open(full.fields.d.stringValue, a);
      R = isObj(obj.data) ? obj.data : {}; rmt = isObj(obj.mt) ? obj.mt : {}; ut = full.updateTime;
    } else { R = B; ut = h.updateTime; }
    B = B || {};
    // 2. merge, and write on this device what the other devices changed
    const L = readLocal([...Object.keys(B), ...Object.keys(R)]);
    const { M, mtM, toLocal } = mergeAll(B, L, R, times(), rmt);
    const keys = Object.keys(toLocal);
    if (R !== B) setBase(R); // from here on the server's state counts as seen, whatever happens to the upload
    for (const k of keys) store.rawPut(k, toLocal[k]);
    mt = mtM; saveTimes();
    if (keys.length) { pulled += keys.length; try { hooks.onRemote?.(keys); } catch (e) { console.error(e); } }
    // 3. send, unless the server already has exactly this
    if (sameState(M, R) && X.fromDoc(h).dv?.[deviceId()] > Date.now() - 86400000) { setStatus({ ut, at: Date.now(), state: 'ok', msg: '' }); return { pulled, pushed }; }
    const d = await seal({ v: 1, name: a.name || '', at: Date.now(), data: M, mt: mtM }, a);
    if (d.length > MAX_D) throw new SyncError('big');
    const res = await put(a.id, d, ut, devices(h));
    if (res === 'conflict' || !res) { setStatus({ ut }); continue; } // another device was faster: go round again
    setBase(M); lastPush = Date.now(); pushed = true;
    setStatus({ ut: res.updateTime, at: Date.now(), state: 'ok', msg: '' });
    if (seq === changeSeq) { clearTimeout(pushTimer); pushTimer = 0; }
    return { pulled, pushed };
  }
  throw new SyncError('busy');
}

// ----- getting in: a personal code once, then badge number + password
const emptyRecord = (a) => seal({ v: 1, name: a.name || '', at: Date.now(), data: {}, mt: {} }, a);
function checkInput({ name, badge: badgeRaw, password, again }, creating) {
  const badge = digits(badgeRaw); const pw = X.normPass(password);
  if (badge.length < 4 || badge.length > 12) throw new SyncError('input', 'Enter your badge number (digits only).');
  if (!creating) { if (!pw) throw new SyncError('input', 'Enter your password.'); return { badge, pw }; }
  const nm = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 40);
  if (nm.length < 2) throw new SyncError('input', 'Enter your name.');
  if (pw.length < 8) throw new SyncError('input', 'The password needs at least 8 characters.');
  if (pw.length > 64) throw new SyncError('input', 'The password is too long (64 characters at most).');
  if (!/\p{L}/u.test(pw)) throw new SyncError('input', 'Put at least one letter in the password, not only numbers.');
  if (pw.includes(badge)) throw new SyncError('input', 'Do not put your badge number in the password.');
  if (again !== undefined && X.normPass(again) !== pw) throw new SyncError('input', 'The two passwords are not the same.');
  return { badge, pw, name: nm };
}
/** What the database says about a code: 'none' (not a code), 'cancelled', 'used' or 'ok' (ready to make its account). */
export async function lookupCode(code) {
  if (!available()) throw new SyncError('unavailable', 'This copy of the site has no accounts.');
  if (navigator.onLine === false) throw new SyncError('offline');
  const n = X.normCode(code); if (n.length < 8) return { state: 'none' };
  const cid = await X.codeId(n);
  const doc = await srv(db().get(`codes/${cid}`)); if (!doc || doc === 'conflict') return { state: 'none' };
  const f = X.fromDoc(doc);
  return { state: f.x ? 'cancelled' : f.u ? 'used' : 'ok', cid, f, ut: doc.updateTime, code: n };
}
// A different student's work left on this device must not be poured into this account.
function claimDevice(badge) {
  const who = store.rawGet('sync:who');
  if (who && who !== badge) for (const k of store.keys()) if (prefixOK(k)) store.rawPut(k, null);
  store.rawPut('sync:who', badge);
}
function signIn(a, st) {
  clearTimeout(pushTimer); pushTimer = 0; baseMem = null; mt = null;
  for (const k of ['sync:base', 'sync:mt']) store.rawPut(k, null);
  claimDevice(a.badge);
  store.rawPut('sync:acct', JSON.stringify(a)); store.rawPut('sync:st', JSON.stringify(st || {}));
  if (a.name && !store.settings().name) store.saveSettings({ name: a.name });
  window.dispatchEvent(new CustomEvent('b15:sync'));
}
/** First time: uses up the code and makes the account. Returns { key } (the content key, base64) and the name. */
export async function redeem({ code, name, badge: badgeRaw, password, again }) {
  const inp = checkInput({ name, badge: badgeRaw, password, again }, true);
  const c = await lookupCode(code);
  if (c.state === 'none') throw new SyncError('code', 'That code is not right. Check it and type it again.');
  if (c.state === 'cancelled') throw new SyncError('code', 'This code was cancelled. Ask the site owner.');
  if (c.state === 'used') throw new SyncError('used', 'This code has already been used. Log in with your badge number and password.');
  let dek;
  try { dek = await X.unwrap(await X.codeKey(c.code), c.f.w, c.cid); } catch { throw new SyncError('code', 'This code could not be opened. Ask the site owner for a new one.'); }
  const k = await X.deriveAccount(inp.badge, inp.pw);
  if (await head(k.id)) throw new SyncError('input', 'There is already an account with this badge number and password. Use "Log in".');
  const kd = await X.heldKey(c.code, c.f.z);
  const a = { v: 2, id: k.id, key: k.key, name: inp.name, badge: inp.badge, cid: c.cid, kd: b64(kd), since: Date.now() };
  const res = await srv(db().commit([
    { path: `codes/${c.cid}`, set: { u: true, a: await X.sha256Hex(k.id), ut: Date.now(), w: await X.wrap(kd, dek, c.cid), z: '' }, only: ['u', 'a', 'ut', 'w', 'z'], pre: { updateTime: c.ut } },
    { path: `acct/${k.id}`, set: { c: c.cid, s: await seal({ kd: a.kd }, a), d: await emptyRecord(a), t: Date.now(), v: 1, n: inp.name, b: inp.badge, from: '', moved: false, to: '' }, pre: { exists: false } },
  ]));
  if (res === 'conflict') throw new SyncError('used', 'This code has just been used. Log in with your badge number and password.');
  signIn(a, {});
  return { key: b64(dek), name: inp.name };
}
/** Any device after the first: badge number + password. Returns { key, name }. */
export async function login({ badge: badgeRaw, password }) {
  if (!available()) throw new SyncError('unavailable', 'This copy of the site has no accounts.');
  const inp = checkInput({ badge: badgeRaw, password }, false);
  if (navigator.onLine === false) throw new SyncError('offline', 'You need an internet connection to log in.');
  const k = await X.deriveAccount(inp.badge, inp.pw);
  const doc = await fetchDoc(k.id);
  if (!doc || doc === 'conflict') throw new SyncError('notfound', 'The badge number or the password is not right.');
  const f = X.fromDoc(doc);
  if (f.moved) throw new SyncError('notfound', 'The password of this account was changed. Log in with the new password.');
  let sec; try { sec = await open(f.s, k); } catch { throw new SyncError('bad-record', 'This account could not be opened. Ask the site owner.'); }
  const a = { v: 2, id: k.id, key: k.key, name: String(f.n || '').slice(0, 40), badge: inp.badge, cid: f.c, kd: sec.kd, since: Date.now() };
  const acc = await access(a);
  if (!acc.ok) throw new SyncError('cancelled', acc.offline ? SAY.offline : WHY[acc.why] || WHY.cancelled);
  signIn(a, {});
  return { key: acc.key, name: a.name };
}
export const WHY = {
  cancelled: 'Access for this account was cancelled. Ask the site owner.',
  reset: 'This account was reset by the site owner. Enter your code again and make a new password.',
  gone: 'This account was reset by the site owner. Enter your code again and make a new password.',
  moved: 'The password was changed on another device. Log in again with the new password.',
};
async function access(a) {
  let doc; try { doc = await srv(db().get(`codes/${a.cid}`, ['u', 'x', 'w'])); } catch { return { ok: false, offline: true }; }
  if (doc === 'conflict') return { ok: false, offline: true };
  const f = X.fromDoc(doc);
  if (!doc || f.x) return { ok: false, why: 'cancelled' };
  if (!f.u) return { ok: false, why: 'reset' };
  try { return { ok: true, key: b64(await X.unwrap(unb64(a.kd), f.w, a.cid)) }; } catch { return { ok: false, why: 'cancelled' }; }
}
/** Is this account still allowed in? { ok, key } with the current content key, { ok: false, why } when it was cancelled
 *  or reset, { offline: true } when the server cannot be asked (the student then simply carries on). */
export async function checkAccess() { const a = account(); if (!a) return { ok: false, why: 'none' }; const r = await access(a); return r.offline ? { ok: true, offline: true } : r; }
/** Forgets the account on this device. wipe = also remove the student's saved work here (it stays in the account). */
export async function logout({ wipe = false, send = true } = {}) {
  let sent = true;
  if (!send) sent = false;
  else if (enabled() && isUnlocked() && navigator.onLine !== false) { const r = await syncNow({ force: true }); sent = !r?.error; }
  clearTimeout(pushTimer); pushTimer = 0; saveTimes();
  if (wipe && sent) { for (const k of store.keys()) if (prefixOK(k)) store.rawPut(k, null); store.rawPut('sync:who', null); }
  for (const k of ['sync:acct', 'sync:base', 'sync:mt', 'sync:st']) store.rawPut(k, null);
  baseMem = null; mt = null;
  store.forgetAiKey(); // an own AI key belongs to the person who was logged in
  window.dispatchEvent(new CustomEvent('b15:sync'));
  return { sent };
}
/** New password: the record moves to a new address, and devices still on the old password are asked to log in again. */
export async function changePassword({ current, password, again }) {
  const a = account(); if (!a) throw new SyncError('off');
  const cur = await X.deriveAccount(a.badge, X.normPass(current));
  if (cur.id !== a.id) throw new SyncError('input', 'The current password is not right.');
  const inp = checkInput({ name: a.name || 'xx', badge: a.badge, password, again }, true);
  const r0 = await syncNow({ force: true }); if (r0?.error) throw new SyncError(r0.error, r0.msg);
  const k = await X.deriveAccount(a.badge, inp.pw);
  if (k.id === a.id) throw new SyncError('input', 'That is the password you already use.');
  const n = { ...a, id: k.id, key: k.key };
  const M = base() || readLocal();
  const d = await seal({ v: 1, name: a.name || '', at: Date.now(), data: M, mt: times() }, n);
  const res = await srv(db().commit([
    { path: `acct/${k.id}`, set: { c: a.cid, s: await seal({ kd: a.kd }, n), d, t: Date.now(), v: 1, n: a.name || '', b: a.badge, from: a.id, moved: false, to: '' }, pre: { exists: false } },
    { path: `acct/${a.id}`, set: { moved: true, to: await X.sha256Hex(k.id), d: '', t: Date.now() }, only: ['moved', 'to', 'd', 't'] },
  ]));
  if (res === 'conflict') throw new SyncError('busy', 'Could not save the new password. Try again.');
  store.rawPut('sync:acct', JSON.stringify(n));
  setStatus({ ut: null, at: Date.now(), state: 'ok', msg: '' });
}

// ----- when to sync: at start, when the student comes back to the tab, a little after they change something
function onLocalChange(k) {
  if (!enabled() || !isMine(k)) return;
  times()[k] = Date.now(); changeSeq++;
  if (!mtTimer) mtTimer = setTimeout(saveTimes, 800);
  if (!pushTimer) pushTimer = setTimeout(() => { pushTimer = 0; syncNow(); }, Math.max(15000, lastPush + PUSH_GAP - Date.now()));
}
const kick = () => { if (enabled() && isUnlocked() && Date.now() - lastRound > PULL_GAP) syncNow(); };
let started = false;
export function start(h = {}) {
  hooks = h;
  if (started) { kick(); return; }
  started = true;
  store.watch(onLocalChange);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return kick();
    saveTimes(); if (pushTimer && enabled() && isUnlocked()) { clearTimeout(pushTimer); pushTimer = 0; syncNow(); } // leaving: send now
  });
  window.addEventListener('online', kick);
  window.addEventListener('pagehide', saveTimes);
  setInterval(() => { if (!document.hidden) kick(); }, TICK);
  kick();
}
