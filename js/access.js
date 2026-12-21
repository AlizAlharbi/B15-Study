// Access: the keys and the database calls shared by the student side (js/sync.js) and the owner page (js/owner.js).
//
// A student gets in with a personal code, once. The code's record in the database (codes/<sha256 of the code>)
// holds the content key, wrapped by a key made from the code. Redeeming flips that record to "used" in the same
// commit that creates the student's account (acct/<id>), so a code makes exactly one account. The account's
// address and key both come from badge number + password (PBKDF2), so nobody can find or read it without them.
// After redeeming, the content key is wrapped again under a key the account keeps (and the owner can rebuild),
// so the bare code no longer opens anything.
const te = new TextEncoder(); const td = new TextDecoder();
export const hex = (u8) => [...u8].map((b) => b.toString(16).padStart(2, '0')).join('');
export function b64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); }
export function unb64(s) { const b = atob(s); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
/** Digits as typed on any keyboard (Arabic-Indic and Persian digits included), nothing else. */
export const digits = (s) => String(s ?? '').replace(/[\u0660-\u0669]/g, (c) => c.charCodeAt(0) - 0x660).replace(/[\u06F0-\u06F9]/g, (c) => c.charCodeAt(0) - 0x6F0).replace(/\D/g, '');
/** A code as the student may type it (any case, with or without dashes and spaces) -> its one true spelling. */
export const normCode = (c) => String(c ?? '').normalize('NFKC').toUpperCase().replace(/[^A-Z0-9]/g, '');
export const normPass = (p) => String(p ?? '').normalize('NFKC');
export async function sha256Hex(text) { return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', te.encode(text)))); }
export const codeId = (code) => sha256Hex('b15code:v1:' + normCode(code));

export const ACCT_ITER = 600000; // PBKDF2 rounds for badge number + password: about half a second on a phone
const CODE_ITER = 60000; // a code is long and random already; this only slows a guesser further
async function pbkdf(text, salt, iter, bits) {
  const km = await crypto.subtle.importKey('raw', te.encode(text), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: te.encode(salt), iterations: iter }, km, bits));
}
/** The key that opens an unused code's record. */
export const codeKey = (code) => pbkdf(normCode(code), 'b15code:kc:v1', CODE_ITER, 256);
/** The key that opens a used code's record: needs the code and the record's one-time value z, which is wiped at redeeming. */
export const heldKey = (code, z) => pbkdf(normCode(code) + ':' + z, 'b15code:kd:v1', CODE_ITER, 256);
/** The self-serve page's entry code -> the key that opens cfg/gate's copy of the content key, and the proof p
 *  (sha256(p) is in cfg/gate, so the database rules let only someone holding the entry code ask for a code). */
export async function gateKeys(entry) {
  const bits = await pbkdf(normCode(entry), 'b15gate:v1', ACCT_ITER, 512);
  return { key: bits.slice(0, 32), p: hex(bits.slice(32)) };
}
export const reqId = (badge) => sha256Hex('b15req:' + badge);
/** Badge number + password -> the account's key (base64) and its address (64 hex). */
export async function deriveAccount(badge, password) {
  const bits = await pbkdf(normPass(password), `b15acct:v1:${badge}`, ACCT_ITER, 512);
  return { key: b64(bits.slice(0, 32)), id: hex(bits.slice(32)) };
}
export async function wrap(keyBytes, data, aad) {
  const k = await crypto.subtle.importKey('raw', keyBytes, 'AES-GCM', false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: te.encode(aad) }, k, data));
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12); return b64(out);
}
/** Throws (OperationError) when the key is not the right one. */
export async function unwrap(keyBytes, s, aad) {
  const u = unb64(s); const k = await crypto.subtle.importKey('raw', keyBytes, 'AES-GCM', false, ['decrypt']);
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.subarray(0, 12), additionalData: te.encode(aad) }, k, u.subarray(12)));
}
export const wrapJSON = (keyBytes, obj, aad) => wrap(keyBytes, te.encode(JSON.stringify(obj)), aad);
export const unwrapJSON = async (keyBytes, s, aad) => JSON.parse(td.decode(await unwrap(keyBytes, s, aad)));

// Codes are 16 letters and digits in four groups. No 0/O, 1/I/L or U, so they survive being read aloud or retyped.
const ALPHA = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
export function newCode() {
  let s = '';
  while (s.length < 16) { const b = crypto.getRandomValues(new Uint8Array(32)); for (const x of b) if (x < 240 && s.length < 16) s += ALPHA[x % 30]; }
  return s.match(/.{4}/g).join('-');
}
export const prettyCode = (c) => { const n = normCode(c); return n.length === 16 ? n.match(/.{4}/g).join('-') : n; };

// ----- the database (Firestore over plain HTTPS; students are never signed in, the owner sends a sign-in token)
const enc = (v) => (typeof v === 'string' ? { stringValue: v } : typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? { integerValue: String(Math.round(v)) }
  : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } } : { mapValue: { fields: Object.fromEntries(Object.entries(v || {}).map(([k, x]) => [k, enc(x)])) } });
const dec = (v) => ('stringValue' in v ? v.stringValue : 'booleanValue' in v ? v.booleanValue : 'integerValue' in v ? Number(v.integerValue) : 'doubleValue' in v ? v.doubleValue
  : 'arrayValue' in v ? (v.arrayValue.values || []).map(dec) : 'nullValue' in v ? null : 'mapValue' in v ? Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, dec(x)])) : null);
export const toFields = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, enc(v)]));
export const fromDoc = (d) => (d?.fields ? Object.fromEntries(Object.entries(d.fields).map(([k, v]) => [k, dec(v)])) : {});

export class DbError extends Error { constructor(code, status) { super(code); this.code = code; this.status = status; } }
/** conf = { project, host? }. token() may return the owner's sign-in token. Errors: offline, busy, denied, conflict, server. */
export function database(conf, token = () => null) {
  const root = `${conf.host || 'https://firestore.googleapis.com'}/v1`; const dbp = `projects/${conf.project}/databases/(default)/documents`;
  async function call(method, path, body) {
    let r; const t = await token();
    try {
      r = await fetch(`${root}/${dbp}${path}`, { method, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
        headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(t ? { Authorization: 'Bearer ' + t } : {}) }, ...(body ? { body, keepalive: body.length < 60000 } : {}) });
    } catch { throw new DbError('offline', 0); }
    if (r.status === 404) return null;
    if (r.ok) return r.json();
    let st = ''; try { st = (await r.json())?.error?.status || ''; } catch { /* no body */ }
    if (r.status === 409 || st === 'FAILED_PRECONDITION' || st === 'ALREADY_EXISTS' || st === 'ABORTED') throw new DbError('conflict', r.status);
    if (r.status === 429 || st === 'RESOURCE_EXHAUSTED') throw new DbError('busy', r.status);
    if (r.status === 403 || r.status === 401) throw new DbError('denied', r.status);
    throw new DbError(r.status >= 500 ? 'offline' : 'server', r.status);
  }
  const maskQ = (name, list) => (list || []).map((f) => `${name}.fieldPaths=${encodeURIComponent(f)}`);
  return {
    name: (path) => `${dbp}/${path}`,
    /** One document (null when there is none). mask = the only fields wanted. */
    get: (path, mask) => call('GET', `/${path}${mask ? '?' + maskQ('mask', mask).join('&') : ''}`),
    /** Writes the fields named in `only` (all of them when left out). pre = { updateTime } or { exists }. */
    patch(path, obj, { only, pre } = {}) {
      const q = [...maskQ('updateMask', only), ...(pre?.updateTime ? [`currentDocument.updateTime=${encodeURIComponent(pre.updateTime)}`] : []), ...(pre && 'exists' in pre ? [`currentDocument.exists=${pre.exists}`] : [])];
      return call('PATCH', `/${path}${q.length ? '?' + q.join('&') : ''}`, JSON.stringify({ fields: toFields(obj) }));
    },
    del: (path) => call('DELETE', `/${path}`),
    /** Several writes that happen together or not at all. Each: { path, set, only?, pre? } or { path, del: true }. */
    commit(writes) {
      return call('POST', ':commit', JSON.stringify({ writes: writes.map((w) => (w.del ? { delete: `${dbp}/${w.path}` } : {
        update: { name: `${dbp}/${w.path}`, fields: toFields(w.set) }, ...(w.only ? { updateMask: { fieldPaths: w.only } } : {}), ...(w.pre ? { currentDocument: w.pre } : {}),
        // inc: { 'field.path': n } is added by the server in the same write
        ...(w.inc ? { updateTransforms: Object.entries(w.inc).map(([f, n]) => ({ fieldPath: f, increment: { integerValue: String(n) } })) } : {}) })) }));
    },
    /** Documents of one collection (under parent, a document path or '') where field == value. */
    async query(parent, coll, where, { limit = 200, order } = {}) {
      const sq = { from: [{ collectionId: coll }], limit, ...(where ? { where: { fieldFilter: { field: { fieldPath: where[0] }, op: where[2] || 'EQUAL', value: enc(where[1]) } } } : {}),
        ...(order ? { orderBy: [{ field: { fieldPath: order[0] }, direction: order[1] || 'DESCENDING' }] } : {}) };
      const r = await call('POST', `${parent ? '/' + parent : ''}:runQuery`, JSON.stringify({ structuredQuery: sq }));
      return (r || []).filter((x) => x.document).map((x) => ({ id: x.document.name.split('/').pop(), ...fromDoc(x.document), _ut: x.document.updateTime }));
    },
    /** Adds to number fields of one document, creating it if needed: { 'k1a2b.t': 1, ... } (the server does the adding). */
    bump(path, incs) {
      return call('POST', ':commit', JSON.stringify({ writes: [{ transform: { document: `${dbp}/${path}`, fieldTransforms: Object.entries(incs).map(([f, n]) => ({ fieldPath: f, increment: { integerValue: String(n) } })) } }] }));
    },
    /** Every document of a collection (owner only), page by page. */
    async list(coll, mask) {
      const out = []; let tok = '';
      do {
        const r = await call('GET', `/${coll}?pageSize=300${tok ? '&pageToken=' + encodeURIComponent(tok) : ''}${mask ? '&' + maskQ('mask', mask).join('&') : ''}`);
        for (const d of r?.documents || []) out.push({ id: d.name.split('/').pop(), ...fromDoc(d), _ut: d.updateTime });
        tok = r?.nextPageToken || '';
      } while (tok);
      return out;
    },
  };
}
