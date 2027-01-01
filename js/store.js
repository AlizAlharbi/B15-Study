// Everything a student saves lives in this browser only (localStorage), under "b15:" keys.
// Keys are versioned by shape, never renamed: old saves must keep loading.
const NS = 'b15:';
// What could not be written to this device (storage blocked, or full). It stands in for the stored value, so the work
// goes on and sync still sends it to the account; it is tried again at the next save and before every sync.
const mem = new Map();
let warned = false;

function raw(key) {
  if (mem.has(key)) return mem.get(key);
  try { return localStorage.getItem(NS + key); } catch { return null; }
}
/** Writes and says whether it worked; nothing is kept aside when it did not. */
export function tryPut(key, val) { try { localStorage.setItem(NS + key, val); mem.delete(key); return true; } catch { return false; } }
/** Tries again to write what did not fit. Returns the keys that are still not saved on this device. */
export function unsaved() { for (const [k, v] of [...mem]) tryPut(k, v); return [...mem.keys()]; }
// Sync (js/sync.js) is told about every change, so it knows what to send to the student's other devices.
let watcher = null;
export function watch(fn) { watcher = fn; }
function write(key, val) {
  try { localStorage.setItem(NS + key, val); mem.delete(key); }
  catch (e) {
    mem.set(key, val);
    if (!warned) { warned = true; window.dispatchEvent(new CustomEvent('b15:storage-error', { detail: e })); }
  }
  watcher?.(key);
}
/** The saved text of a key exactly as stored (null when absent), and a write that does not count as a change by the student. */
export const rawGet = raw;
export function rawPut(key, val) {
  try { if (val == null) localStorage.removeItem(NS + key); else localStorage.setItem(NS + key, val); mem.delete(key); return true; }
  catch { if (val == null) mem.delete(key); else mem.set(key, val); return false; }
}
export function get(key, fallback) {
  const v = raw(key);
  if (v == null) return typeof fallback === 'function' ? fallback() : fallback;
  try { return JSON.parse(v); } catch { return fallback; }
}
export function set(key, value) { write(key, JSON.stringify(value)); window.dispatchEvent(new CustomEvent('b15:store', { detail: key })); }
export function update(key, fallback, fn) { const v = get(key, fallback); const n = fn(v) ?? v; set(key, n); return n; }
export function del(key) { mem.delete(key); try { localStorage.removeItem(NS + key); } catch { /* blocked */ } watcher?.(key); }
export function keys() {
  const out = new Set(mem.keys());
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith(NS)) out.add(k.slice(NS.length)); } } catch { /* blocked */ }
  return [...out];
}

// ----- settings
export const DEFAULT_SETTINGS = { theme: 'auto', font: 'default', size: 'm', contrast: 'normal', motion: 'auto', spacing: 'normal', links: 'plain', targets: 'normal', remember: true, name: '', block: 'msk', sound: false, tutorDefault: true, autoUpdate: true, prayer: true, timer: 'full', goalQ: 40, goalF: 20 };
export function settings() { return { ...DEFAULT_SETTINGS, ...get('settings', {}) }; }
export function saveSettings(patch) {
  const s = { ...settings(), ...patch }; set('settings', s);
  const r = document.documentElement;
  s.theme === 'auto' ? delete r.dataset.theme : (r.dataset.theme = s.theme === 'night' ? 'dark' : s.theme);
  r.dataset.night = s.theme === 'night' ? '1' : '';
  r.dataset.spacing = s.spacing === 'wide' ? 'wide' : '';
  r.dataset.links = s.links === 'under' ? 'under' : '';
  r.dataset.targets = s.targets === 'big' ? 'big' : '';
  r.dataset.font = s.font === 'default' ? '' : s.font;
  r.dataset.size = s.size === 'm' ? '' : s.size;
  r.dataset.contrast = s.contrast === 'normal' ? '' : s.contrast;
  r.dataset.motion = s.motion === 'auto' ? '' : s.motion;
  return s;
}

// ----- the session key (remember-me)
export function saveKey(b64, remember) {
  try {
    if (remember) { localStorage.setItem(NS + 'k', b64); sessionStorage.removeItem(NS + 'k'); }
    else { sessionStorage.setItem(NS + 'k', b64); localStorage.removeItem(NS + 'k'); }
  } catch { /* in-memory session only */ }
}
export function loadKey() {
  try { return sessionStorage.getItem(NS + 'k') || localStorage.getItem(NS + 'k'); } catch { return null; }
}
export function forgetKey() { try { sessionStorage.removeItem(NS + 'k'); localStorage.removeItem(NS + 'k'); } catch { /* ignore */ } }
// the free code's key (opens only the free files)
export function saveFreeKey(b64) { try { localStorage.setItem(NS + 'fk', b64); } catch { /* this visit only */ } }
export function loadFreeKey() { try { return localStorage.getItem(NS + 'fk'); } catch { return null; } }
export function forgetFreeKey() { try { localStorage.removeItem(NS + 'fk'); } catch { /* ignore */ } }

const dayISO = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// ----- question progress: per question id -> { a: attempts, c: correct, last: ts, wrongLast: bool, star: bool }
const isObj = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
export function qstat(block) { const m = get(`q:${block}`, {}); return isObj(m) ? m : {}; }
export function recordAnswer(block, qid, correct) {
  update(`q:${block}`, {}, (m) => {
    if (!isObj(m)) m = {};
    const s = m[qid] || { a: 0, c: 0 };
    s.a++; if (correct) s.c++; s.last = Date.now(); s.wrongLast = !correct; m[qid] = s;
    return m;
  });
  noteMistake(block, qid, correct); logDay(block, 'q');
}

// ----- mistakes notebook: qid -> { step: right answers in a row at its checks, n: times missed, at: first miss, due: 'YYYY-MM-DD' }
// A wrong answer puts the question in the notebook and brings it back the next day. Answered right when it is due,
// it comes back 3 days later; right again and it leaves. A question missed 3 times or more gets one more check
// after 7 days first. A right answer before the due day does not count (it was just read). "_done" counts cleared ones.
const plusDays = (n, from = new Date()) => { const d = new Date(from); d.setDate(d.getDate() + n); return dayISO(d); };
export function mistakes(block) {
  let m = get(`mis:${block}`, null);
  if (!isObj(m)) { // first use: start from the questions whose latest answer was wrong
    m = {}; const today = dayISO();
    for (const [qid, s] of Object.entries(qstat(block))) if (s?.wrongLast) m[qid] = { step: 0, n: 1, at: today, due: today };
    set(`mis:${block}`, m);
  }
  return m;
}
function noteMistake(block, qid, correct) {
  const m = mistakes(block); const today = dayISO(); const x = isObj(m[qid]) ? m[qid] : null;
  if (!correct) m[qid] = { step: 0, n: (x?.n || 0) + 1, at: x?.at || today, due: plusDays(1) };
  else if (x && x.due <= today) {
    x.step = (x.step || 0) + 1;
    if (x.step >= (x.n >= 3 ? 3 : 2)) { delete m[qid]; m._done = (Number(m._done) || 0) + 1; }
    else x.due = plusDays(x.step === 1 ? 3 : 7);
  } else return;
  set(`mis:${block}`, m);
}
export function dropMistake(block, qid) { const m = mistakes(block); delete m[qid]; set(`mis:${block}`, m); }

// ----- flagged questions: qid -> { at: 'YYYY-MM-DD' }. The Flag button in the question bank and the exams saves here,
// and the Flagged questions page (under My mistakes) lists them until the student takes the flag off.
export function flagged(block) { const m = get(`flag:${block}`, {}); return isObj(m) ? m : {}; }
export function setFlag(block, qid, on) { update(`flag:${block}`, {}, (m) => { if (!isObj(m)) m = {}; if (on) m[qid] = { at: dayISO() }; else delete m[qid]; return m; }); }

// ----- what was done each day (for the daily goal): 'YYYY-MM-DD' -> { q: questions answered, f: flashcards rated }
export function dayLog(block) { const m = get(`day:${block}`, {}); return isObj(m) ? m : {}; }
export function logDay(block, kind) {
  update(`day:${block}`, {}, (m) => {
    if (!isObj(m)) m = {};
    const t = dayISO(); const d = isObj(m[t]) ? m[t] : {}; d[kind] = (Number(d[kind]) || 0) + 1; m[t] = d;
    const days = Object.keys(m).sort(); for (const k of days.slice(0, Math.max(0, days.length - 150))) delete m[k];
    return m;
  });
}
/** Today's numbers against the goal, and how many days in a row the goal was met (today counts once it is met). */
export function goalState(block) {
  const s = settings(); const gq = Math.max(0, Number(s.goalQ) || 0); const gf = Math.max(0, Number(s.goalF) || 0);
  const log = dayLog(block); const met = (d) => { const x = log[d] || {}; return (gq || gf) && (x.q || 0) >= gq && (x.f || 0) >= gf; };
  const today = dayISO(); let streak = 0; const d = new Date(); if (!met(today)) d.setDate(d.getDate() - 1);
  while (met(dayISO(d))) { streak++; d.setDate(d.getDate() - 1); }
  return { gq, gf, q: log[today]?.q || 0, f: log[today]?.f || 0, met: met(today), streak };
}
export function toggleStar(block, qid) {
  let on = false;
  update(`q:${block}`, {}, (m) => { if (!isObj(m)) m = {}; const s = m[qid] || { a: 0, c: 0 }; s.star = !s.star; on = s.star; m[qid] = s; return m; });
  return on;
}

// ----- my own note on a question: qid -> text
export function qnotes(block) { const m = get(`qnote:${block}`, {}); return isObj(m) ? m : {}; }
export function setQnote(block, qid, text) {
  update(`qnote:${block}`, {}, (m) => { if (!isObj(m)) m = {}; const t = String(text || '').trim().slice(0, 1500); if (t) m[qid] = t; else delete m[qid]; return m; });
}
// ----- "new since your last visit": the time this device last looked at the files of a block
export function seenAt(block, fallback) { let v = get(`seen:${block}`, null); if (typeof v !== 'string') { v = fallback; set(`seen:${block}`, v); } return v; }
export function markSeen(block) { set(`seen:${block}`, new Date().toISOString()); }

// ----- lecture checklist: code -> { s: studied, r: revised, sAt / rAt: the day it was ticked (for the study plan) }
export function tickLecture(block, code, which) {
  const today = dayISO();
  return update(`check:${block}`, {}, (all) => {
    if (!isObj(all)) all = {};
    const c = isObj(all[code]) ? all[code] : {}; c[which] = !c[which];
    if (which === 'r' && c.r) { if (!c.s) c.sAt = today; c.s = true; } // revised implies studied
    if (which === 's' && !c.s) c.r = false;
    if (c[which]) c[which + 'At'] = today;
    all[code] = c; return all;
  });
}

// ----- how each answer went (for "Mistake patterns" and confidence): id -> { q: qid, at, ok, conf: 'sure'|'unsure'|'guess'|null,
// neg: the stem asks for the exception, chg: the answer was changed before it was marked, secs: time on the question }.
// Only the latest 600 answers are kept.
export function answerLog(block) { const m = get(`wl:${block}`, {}); return isObj(m) ? m : {}; }
export function logAnswer(block, e) {
  update(`wl:${block}`, {}, (m) => {
    if (!isObj(m)) m = {};
    m[uid()] = { ...e, at: Date.now() };
    const ks = Object.keys(m); if (ks.length > 600) { ks.sort((a, b) => (m[a].at || 0) - (m[b].at || 0)); for (const k of ks.slice(0, ks.length - 600)) delete m[k]; }
    return m;
  });
}
/** Stems that ask for the exception ("EXCEPT", "NOT", "FALSE", "LEAST"): a classic place to slip. */
export const isNegative = (stem) => /\b(EXCEPT|NOT|FALSE|INCORRECT|LEAST|WRONG)\b/.test(String(stem || ''));

// ----- small per-feature maps: question of the day, games' best scores, badges earned, highlights
export function getMap(name, block) { const m = get(`${name}:${block}`, {}); return isObj(m) ? m : {}; }
export function setIn(name, block, k, v) { update(`${name}:${block}`, {}, (m) => { if (!isObj(m)) m = {}; if (v == null) delete m[k]; else m[k] = v; return m; }); }

// ----- exam results history
export function results(block) { const a = get(`results:${block}`, []); return Array.isArray(a) ? a.filter((r) => r && typeof r === 'object') : []; }
export function addResult(block, r) { update(`results:${block}`, [], (a) => { a = Array.isArray(a) ? a : []; a.unshift(r); let k = 0; for (const x of a) if (x.qa && ++k > 20) delete x.qa; return a.slice(0, 200); }); /* answers kept for the newest 20 exams only */ }

// ----- export / import of everything (backup or moving to a new device)
const deviceOnly = (k) => k === 'k' || k === 'fk' || k === 'fails' || k === 'lockwait' || k.startsWith('offline:') || k.startsWith('sync:'); // the key and the lock counters never travel in a backup
const LISTS = /^(notes|results|events):/; const MAPS = /^(q|fc|check|grades|osce|ospe|ospes|cre|plan|qnote|mis|flag|day|wl|conf|qotd|hl|badge|games|learn|teach|trev|cont):|^settings$|^practice:cfg$|^exam:active$/;
/** A backup value is accepted only if it is valid JSON of the shape the app saves under that key. */
function validValue(k, v) {
  let j; try { j = JSON.parse(v); } catch { return false; }
  if (LISTS.test(k)) return Array.isArray(j) && j.every((x) => isObj(x));
  if (MAPS.test(k)) return isObj(j);
  return true;
}
export function exportAll(more = {}) {
  const out = { app: 'b15-study', v: 1, at: new Date().toISOString(), data: {} };
  for (const k of keys()) if (!deviceOnly(k)) out.data[k] = raw(k);
  Object.assign(out.data, more);
  return JSON.stringify(out);
}
export function importAll(text, { merge = true, only = null } = {}) {
  const obj = JSON.parse(text);
  if (obj.app !== 'b15-study' || typeof obj.data !== 'object') throw new Error('This is not a B15 Study backup file.');
  let n = 0;
  for (const [k, v] of Object.entries(obj.data)) {
    if (deviceOnly(k) || typeof v !== 'string' || v.length > 5e6) continue;
    if (!/^[\w:.-]{1,80}$/.test(k)) continue;
    if (only && !k.startsWith(only)) continue;
    if (!validValue(k, v)) continue;
    if (merge && raw(k) != null && k.startsWith('notes:')) {
      // merge note lists by id instead of overwriting
      try {
        const a = JSON.parse(raw(k)); const b = JSON.parse(v);
        if (!Array.isArray(a)) throw new Error('replace');
        const ids = new Set(a.map((x) => String(x?.id))); for (const x of b) if (!ids.has(String(x.id))) a.push(x);
        write(k, JSON.stringify(a)); n++; continue;
      } catch { /* fall through */ }
    }
    write(k, v); n++;
  }
  return n;
}
// Sync is switched off first, so wiping this device never reaches the copy the other devices share.
export function wipeAll() { for (const k of keys()) if (k.startsWith('sync:')) rawPut(k, null); for (const k of keys()) del(k); forgetKey(); forgetFreeKey(); forgetAiKey(); }
/** The student's own AI key (js/aikey.js) lives outside the "b15:" keys so that it never reaches a backup or the account; it goes when the device is wiped or logged out. */
export function forgetAiKey() { try { localStorage.removeItem('b15dev:aikey'); } catch { /* ignore */ } }
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
