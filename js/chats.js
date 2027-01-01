// The saved B15 AI chats of this device (never sent to the account). Each answer keeps the text it was written from,
// so a few dozen chats about whole lectures come to several MB: they are kept in js/big.js, not in localStorage.
// Chats saved there by earlier versions (aichat:<block>) are moved over by migrate(). On a browser without the larger
// storage they stay in localStorage as before.
import * as store from './store.js';
import * as big from './big.js';

const OLD = 'aichat:'; const NEW = 'chats:';
const cache = new Map(); // block -> list, as last read or written by this tab
const arr = (v) => (Array.isArray(v) ? v.filter((c) => c && typeof c === 'object') : []);
const old = (bid) => arr(store.get(OLD + bid, []));
const merge = (a, b) => { const ids = new Set(a.map((c) => c.id)); return [...a, ...b.filter((c) => !ids.has(c.id))].sort((x, y) => (y.at || 0) - (x.at || 0)); };

export const list = (bid) => cache.get(bid) || old(bid);
export async function load(bid) {
  try { cache.set(bid, merge(arr(await big.get(NEW + bid)), old(bid))); } catch { cache.delete(bid); }
  return list(bid);
}
let turn = Promise.resolve(); // one change at a time
/** Changes the list (fn gets the list as it is now) and saves it. */
export function change(bid, fn) {
  return turn = turn.then(async () => {
    const next = fn(await load(bid)); cache.set(bid, next);
    try { await big.put(NEW + bid, next); store.del(OLD + bid); } catch { cache.delete(bid); store.set(OLD + bid, next); }
  }).catch((e) => console.error(e));
}
/** Moves chats saved by earlier versions out of localStorage. The old copy goes only once the new one is written. */
export async function migrate() {
  for (const k of store.keys()) if (k.startsWith(OLD)) {
    const bid = k.slice(OLD.length); if (!old(bid).length) { store.del(k); continue; }
    await change(bid, (l) => l);
  }
}
/** For a backup file: { 'aichat:<block>': JSON text }, the same shape as before. */
export async function backup() {
  const out = {};
  try { for (const k of await big.keys()) if (String(k).startsWith(NEW)) out[OLD + k.slice(NEW.length)] = JSON.stringify(await load(k.slice(NEW.length))); } catch { /* they are still in localStorage, which the backup reads itself */ }
  return out;
}
