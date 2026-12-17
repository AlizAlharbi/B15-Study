// Decrypts the published content. See tools/build.mjs for the format.
// There are two content keys. The paid key opens everything; a student gets it from their account (js/sync.js).
// The free key opens only the free files; key.json holds it wrapped by the free code (PBKDF2), and the paid
// index carries it too. Each content file: 12-byte IV || AES-GCM ciphertext (of gzip data for JSON).
const subtle = crypto.subtle;
const enc = new TextEncoder();
const b64d = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const b64e = (u8) => btoa(String.fromCharCode(...u8));
let dek = null; let fdek = null; let keyInfo = null;
const freeIds = new Set(); // content ids that are encrypted with the free key
const VERS = {}; // id -> content version (from key.json and the index)
export function setVersions(map) { Object.assign(VERS, map || {}); }
const memo = new Map();
const BIG = 3 * 1048576; const KEEP_BIG = 4; const bigOnes = []; // decrypted files over 3 MB: only the last 4 stay in memory

export async function keyFile() {
  if (!keyInfo) {
    const r = await fetch('content/key.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error('The site content is missing (content/key.json).');
    keyInfo = await r.json();
    if (keyInfo.indexV) VERS[keyInfo.index] = keyInfo.indexV;
    if (keyInfo.free?.indexV) VERS[keyInfo.free.index] = keyInfo.free.indexV;
  }
  return keyInfo;
}
/** The version this tab loaded: { indexV: content, appV: the site's own code }. */
export const loadedVersion = () => (keyInfo ? { indexV: keyInfo.indexV || '', appV: keyInfo.appV || '' } : null);
/** The version the server has now, or null when it cannot be reached. */
export async function remoteVersion() {
  try { const r = await fetch('content/key.json', { cache: 'no-cache' }); if (!r.ok) return null; const k = await r.json(); return k.indexV ? { indexV: k.indexV, appV: k.appV || '' } : null; }
  catch { return null; }
}
export const normalizeCode = (c) => c.normalize('NFKC').toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Tries a code as the free code. Returns the free key (base64) or throws Error('wrong-code'). */
export async function unlockFree(code) {
  const k = (await keyFile()).free; if (!k) throw new Error('wrong-code');
  const base = await subtle.importKey('raw', enc.encode(normalizeCode(code)), 'PBKDF2', false, ['deriveKey']);
  const kek = await subtle.deriveKey({ name: 'PBKDF2', salt: b64d(k.salt), iterations: k.iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  const [iv, ct] = k.wrapped.split('.').map(b64d);
  let raw;
  try { raw = new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv }, kek, ct)); }
  catch { throw new Error('wrong-code'); }
  await useFreeKey(raw);
  return b64e(raw);
}
const imp = (raw) => subtle.importKey('raw', typeof raw === 'string' ? b64d(raw) : raw, 'AES-GCM', false, ['decrypt']);
/** The paid content key (base64 or bytes), from the student's account. */
export async function useRawKey(raw) { dek = await imp(raw); memo.clear(); }
/** The free content key. ids = the content files it opens (all of them when the device holds only this key). */
export async function useFreeKey(raw, ids) { fdek = await imp(raw); if (ids) for (const i of ids) freeIds.add(i); }
/** 'paid' (a logged-in student), 'free' (the free code) or null (locked). */
export const mode = () => (dek ? 'paid' : fdek ? 'free' : null);
export const isUnlocked = () => !!dek || !!fdek;
export function lockNow() { dek = null; fdek = null; freeIds.clear(); bigOnes.length = 0; for (const u of memo.values()) if (typeof u === 'string' && u.startsWith('blob:')) URL.revokeObjectURL(u); memo.clear(); }

async function gunzip(buf) {
  if (typeof DecompressionStream === 'undefined') throw new Error('This browser is too old to open B15 Study. Please update iOS / your browser.');
  const s = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
/** The address of one encrypted content file (with its version, so an update is never served stale). */
export const contentURL = (id) => `content/${id.slice(0, 2)}/${id}.bin${VERS[id] ? '?v=' + VERS[id] : ''}`;
/** Fetches and decrypts one content file. onProgress(received, total) is optional. */
export async function fetchPlain(id, { gz = true, onProgress } = {}) {
  const key = dek && !freeIds.has(id) ? dek : fdek;
  if (!key) throw new Error('locked');
  const r = await fetch(contentURL(id));
  if (!r.ok) throw new Error(`Could not load ${id} (${r.status})`);
  let buf;
  if (onProgress && r.body) {
    const total = +r.headers.get('content-length') || 0; const parts = []; let got = 0;
    const rd = r.body.getReader();
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; onProgress(got, total); }
    buf = new Uint8Array(got); let o = 0; for (const p of parts) { buf.set(p, o); o += p.length; }
  } else buf = new Uint8Array(await r.arrayBuffer());
  const plain = new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: buf.slice(0, 12) }, key, buf.slice(12)));
  return gz ? gunzip(plain) : plain;
}
export async function fetchJSON(id) {
  const k = 'j:' + id;
  if (!memo.has(k)) memo.set(k, fetchPlain(id).then((u8) => JSON.parse(new TextDecoder().decode(u8))).catch((e) => { memo.delete(k); throw e; }));
  return memo.get(k);
}
/** Returns an object URL for a decrypted image/file; cached for the session. */
export async function blobURL(id, mime, opts = {}) {
  const k = 'b:' + id;
  if (memo.has(k)) return memo.get(k);
  const p = fetchPlain(id, { gz: !!opts.gz, onProgress: opts.onProgress }).then((u8) => {
    if (u8.length > BIG) { bigOnes.push(k); while (bigOnes.length > KEEP_BIG) { const old = bigOnes.shift(); const u = memo.get(old); memo.delete(old); if (typeof u === 'string') setTimeout(() => URL.revokeObjectURL(u), 120000); } }
    return URL.createObjectURL(new Blob([u8], { type: mime }));
  });
  memo.set(k, p);
  try { const u = await p; if (memo.get(k) === p) memo.set(k, u); return u; } catch (e) { memo.delete(k); throw e; }
}
export async function sha256Hex(text) {
  const h = new Uint8Array(await subtle.digest('SHA-256', enc.encode(text)));
  return [...h].map((b) => b.toString(16).padStart(2, '0')).join('');
}
