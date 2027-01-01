// A roomier place on this device for the two large things the site keeps: the sync reference copy (js/sync.js) and the
// saved B15 AI chats (js/chats.js). localStorage holds only about 5 MB for the whole site, and once it is full the
// student's own answers cannot be saved either, so nothing large may live there. IndexedDB has room for far more.
// Every call answers or fails within a few seconds: a browser that blocks IndexedDB must not hold the site up.
const DB = 'b15-study'; const STORE = 'kv'; const WAIT = 5000;
let opening = null;
function open() {
  return opening ||= new Promise((ok, no) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onerror = () => no(r.error); r.onblocked = () => no(new Error('blocked'));
    r.onsuccess = () => { const d = r.result; d.onversionchange = () => { d.close(); opening = null; }; d.onclose = () => { opening = null; }; ok(d); };
  }).catch((e) => { opening = null; throw e; });
}
function run(mode, fn) {
  let t = 0;
  const work = (async () => {
    const d = await open();
    return new Promise((ok, no) => {
      const tx = d.transaction(STORE, mode); const r = fn(tx.objectStore(STORE));
      tx.oncomplete = () => ok(r?.result); tx.onabort = tx.onerror = () => no(tx.error || new Error('storage'));
    });
  })();
  work.catch((e) => { if (e?.name === 'InvalidStateError') opening = null; });
  return Promise.race([work, new Promise((_, no) => { t = setTimeout(() => { opening = null; no(new Error('storage-timeout')); }, WAIT); })]).finally(() => clearTimeout(t));
}
/** The value kept under a key; undefined when there is none. Fails when the browser does not allow this storage. */
export const get = (key) => run('readonly', (s) => s.get(key));
/** Resolves only once the value is safely written. */
export const put = (key, val) => run('readwrite', (s) => s.put(val, key));
export const del = (key) => run('readwrite', (s) => s.delete(key));
export const keys = () => run('readonly', (s) => s.getAllKeys());
export const wipe = () => run('readwrite', (s) => s.clear());
