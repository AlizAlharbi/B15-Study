#!/usr/bin/env node
// Encrypts the plaintext study content in SOURCE_DIR into ./content for publishing.
//
//   node tools/build.mjs --source /path/to/source
//
// Layout of SOURCE_DIR (never committed: it holds the plaintext):
//   site.json                     blocks list, announcements, "fb" (database project + web key), "free" (free categories),
//                                 "ai" ({ url } of the B15 AI relay, see relay/README.md; paid students only)
//   .secret/dek.b64               random content key for the paid site, created on first run
//   .secret/dek-free.b64          a second content key, for the free files only
//   .secret/free-code.txt         the free code (opens only the free files)
//   <block>/*.json                block data (block.json, questions.json, ...)
//   <block>/img/*                 images referenced by the JSON (by file name)
//   <block>/files/<Category>/*    downloadable files for the Files library
//
// Every file is gzip-compressed, then AES-256-GCM encrypted with a content key. The paid key is NOT in this
// repository in any form: a student gets it from their personal code's record in the database (see js/access.js).
// The free key is wrapped here with a key derived from the free code (PBKDF2-SHA256); the paid index carries the
// free key too, so paying students open the same free files. IVs are derived from the plaintext with HMAC, so
// unchanged files produce byte-identical output and git history stays small.
import { webcrypto as crypto, createHash } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => {
  if (v.startsWith('--')) a.push([v.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]);
  return a;
}, []));
const SRC = path.resolve(args.source || process.env.B15_SOURCE || '../source');
const OUT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', 'content');
const ITER = 600000;
const subtle = crypto.subtle;
const enc = new TextEncoder();
const b64 = (u8) => Buffer.from(u8).toString('base64');

function readSecret(name) {
  const p = path.join(SRC, '.secret', name);
  return fs.existsSync(p) ? fs.readFileSync(p, 'utf8').trim() : null;
}
function writeSecret(name, value) {
  fs.mkdirSync(path.join(SRC, '.secret'), { recursive: true });
  fs.writeFileSync(path.join(SRC, '.secret', name), value + '\n', { mode: 0o600 });
}

async function keyOf(file) {
  let raw = readSecret(file);
  if (!raw) { raw = b64(crypto.getRandomValues(new Uint8Array(32))); writeSecret(file, raw); }
  const bytes = Buffer.from(raw, 'base64');
  return { raw, bytes, aes: await subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt']), mac: await subtle.importKey('raw', bytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']) };
}
const PAID = await keyOf('dek.b64'); const FREE = await keyOf('dek-free.b64');
const freeCode = readSecret('free-code.txt');

const hmac = async (data, K = PAID) => new Uint8Array(await subtle.sign('HMAC', K.mac, data));
async function idFor(logical, K) { return Buffer.from((await hmac(enc.encode('id:' + logical), K)).slice(0, 12)).toString('hex'); }
async function seal(plain, K) {
  const iv = (await hmac(plain, K)).slice(0, 12);
  const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, K.aes, plain));
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12); return out;
}
const written = new Set();
const NOW = new Date().toISOString();
const VER = {}; // id -> content version, sent as ?v= so updated files are never served stale
async function put(logical, buf, { gzip = true, free = false } = {}) {
  const K = free ? FREE : PAID;
  const id = await idFor(logical, K);
  const data = await seal(gzip ? gzipSync(buf, { level: 9 }) : buf, K);
  const file = path.join(OUT, id.slice(0, 2), id + '.bin');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (!fs.existsSync(file) || !Buffer.from(data).equals(fs.readFileSync(file))) fs.writeFileSync(file, data);
  written.add(path.relative(OUT, file));
  // The id names the file; the suffix (from the content-derived IV) changes whenever the content does,
  // so browsers and the service worker never serve a stale copy of an updated file.
  VER[id] = Buffer.from(data.slice(0, 4)).toString('hex');
  return { id, size: buf.length, stored: data.length };
}

// ---- the free code: PBKDF2(free code) -> KEK, which wraps the free content key. Kept stable between builds.
async function freeEntry(prev) {
  if (!freeCode) return null;
  const tag = b64(await hmac(enc.encode('code:' + freeCode), FREE));
  if (prev?.codeHash === tag) return prev;
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const base = await subtle.importKey('raw', enc.encode(freeCode.normalize('NFKC').toUpperCase().replace(/[^A-Z0-9]/g, '')), 'PBKDF2', false, ['deriveKey']);
  const kek = await subtle.deriveKey({ name: 'PBKDF2', salt, iterations: ITER, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, kek, FREE.bytes));
  // codeHash is an HMAC under the secret free key: it lets the build keep the salt stable and reveals nothing.
  return { kdf: 'PBKDF2-SHA256', iter: ITER, salt: b64(salt), wrapped: b64(iv) + '.' + b64(ct), codeHash: tag };
}

// ---- files the owner published from the owner page ("Publish files", js/owner3.js) live only in the published
// content until a build: copy them into the source first, so this build keeps them, and set aside the files he
// removed there (to <block>/files-removed/). Run `git pull` before a build so ./content is the live site.
async function pullOwnerFiles() {
  const kp = path.join(OUT, 'key.json'); if (!fs.existsSync(kp)) return;
  const key = JSON.parse(fs.readFileSync(kp)); const bin = (id) => path.join(OUT, id.slice(0, 2), id + '.bin');
  const open = async (id, K, gz) => { const d = fs.readFileSync(bin(id)); const p = Buffer.from(await subtle.decrypt({ name: 'AES-GCM', iv: d.subarray(0, 12) }, K.dk, d.subarray(12))); return gz ? gunzipSync(p) : p; };
  for (const K of [PAID, FREE]) K.dk ||= await subtle.importKey('raw', K.bytes, 'AES-GCM', false, ['decrypt']);
  if (!key.index || !fs.existsSync(bin(key.index))) return;
  let index; try { index = JSON.parse(await open(key.index, PAID, true)); } catch { console.log('owner files: the published index does not open with this key; skipped'); return; }
  let pulled = 0; let removed = 0;
  for (const [bid, B] of Object.entries(index.blocks || {})) {
    const fdir = path.join(SRC, bid, 'files'); if (!fs.existsSync(path.join(SRC, bid))) continue;
    const metaP = path.join(fdir, 'files.meta.json'); const ledP = path.join(fdir, 'added.json');
    const tdir = path.join(SRC, bid, 'thumbs'); const tjP = path.join(tdir, 'thumbs.json');
    const meta = fs.existsSync(metaP) ? JSON.parse(fs.readFileSync(metaP)) : {}; const led = fs.existsSync(ledP) ? JSON.parse(fs.readFileSync(ledP)) : {};
    const tj = fs.existsSync(tjP) ? JSON.parse(fs.readFileSync(tjP)) : {};
    for (const g of B.gone || []) {
      const from = path.join(fdir, g); if (!fs.existsSync(from) || (B.files || []).some((f) => `${f.order}/${f.name}` === g)) continue;
      const to = path.join(SRC, bid, 'files-removed', g); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.renameSync(from, to);
      const tp = path.join(tdir, g.replace('/', '__') + '.webp'); if (fs.existsSync(tp)) fs.unlinkSync(tp);
      delete meta[g]; delete led[g]; delete tj[g]; removed++;
    }
    for (const f of (B.files || []).filter((x) => x.own)) {
      const lk = `${f.order}/${f.name}`; const dest = path.join(fdir, lk);
      const have = fs.existsSync(dest) ? createHash('sha256').update(fs.readFileSync(dest)).digest('hex').slice(0, 12) : null;
      if (have === f.h || (have && f.own <= (led[lk]?.upd || led[lk]?.at || ''))) continue;
      const K = f.free ? FREE : PAID;
      fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.writeFileSync(dest, await open(f.id, K, f.gz));
      if (f.thumb && fs.existsSync(bin(f.thumb))) { fs.mkdirSync(tdir, { recursive: true }); fs.writeFileSync(path.join(tdir, `${f.order}__${f.name}.webp`), await open(f.thumb, K, false)); }
      if (f.pages) tj[lk] = { pages: f.pages };
      const m = { ...(f.lec ? { lec: f.lec } : {}), ...(f.note ? { note: f.note } : {}), ...(f.week && !f.lec ? { week: f.week } : {}) }; if (Object.keys(m).length) meta[lk] = m; else delete meta[lk];
      led[lk] = { at: f.added, h: f.h, ...(f.updated ? { upd: f.updated } : {}) }; pulled++;
    }
    if (pulled || removed) {
      fs.writeFileSync(metaP, JSON.stringify(meta, null, 1)); fs.writeFileSync(ledP, JSON.stringify(led, null, 1));
      if (fs.existsSync(tdir)) fs.writeFileSync(tjP, JSON.stringify(tj));
    }
  }
  if (pulled || removed) console.log(`owner files: ${pulled} copied into the source, ${removed} set aside as removed`);
}

const MIME = { '.pdf': 'application/pdf', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.mp4': 'video/mp4', '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.html': 'text/html', '.md': 'text/markdown', '.txt': 'text/plain' };

// news.json: a running log of the changes that matter to students (a question added, reworded, its answer changed,
// its explanation changed or removed; study notes added for a lecture). The build compares the data with the
// snapshot it kept from the last build (ledger/snap.json, private, never published) and appends what differs.
// The first build only takes the snapshot. Entries can also be written by hand: { at, kind: 'note', title, text, link }.
function trackChanges(dir) {
  const read = (f, d) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f)) : d);
  const sha = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 12);
  const snapPath = path.join(dir, 'ledger', 'snap.json'); const newsPath = path.join(dir, 'news.json');
  const snap = read(snapPath, null); const news = read(newsPath, { items: [] });
  const qs = read(path.join(dir, 'questions.json'), []); const notes = read(path.join(dir, 'notes.json'), {});
  const now = { q: {}, notes: {} };
  for (const q of qs) now.q[q.id] = { h: sha([q.stem, q.ch]), k: q.key, w: sha(q.why || ''), lec: q.lec, stem: String(q.stem).slice(0, 160) };
  for (const [code, n] of Object.entries(notes)) now.notes[code] = (n.slides || []).length;
  if (snap) {
    const add = (o) => news.items.push({ id: `${NOW}:${news.items.length}`, at: NOW, ...o });
    for (const [id, c] of Object.entries(now.q)) {
      const o = snap.q[id];
      if (!o) add({ kind: 'q', what: 'added', qid: id, lec: c.lec });
      else if (o.k !== c.k) add({ kind: 'q', what: 'key', qid: id, lec: c.lec, from: o.k, to: c.k });
      else if (o.h !== c.h) add({ kind: 'q', what: 'edited', qid: id, lec: c.lec });
      else if (o.w !== c.w) add({ kind: 'q', what: 'why', qid: id, lec: c.lec });
    }
    for (const [id, o] of Object.entries(snap.q)) if (!now.q[id]) add({ kind: 'q', what: 'removed', qid: id, lec: o.lec, stem: o.stem });
    for (const code of Object.keys(now.notes)) if (!(code in (snap.notes || {})) && now.notes[code]) add({ kind: 'notes', what: 'added', lec: code });
  }
  fs.mkdirSync(path.dirname(snapPath), { recursive: true });
  fs.writeFileSync(snapPath, JSON.stringify(now));
  fs.writeFileSync(newsPath, JSON.stringify(news, null, 1));
}

async function buildBlock(blockId, freeCats) {
  const dir = path.join(SRC, blockId);
  const manifest = { data: {}, img: {}, files: [], offline: 0 }; // offline = bytes a device downloads for "Save for offline use"
  trackChanges(dir);
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
    const buf = fs.readFileSync(path.join(dir, f));
    // slides.json is the text of the slide files (tools: build/extract_slides.py). When every file in it is a free
    // file, it is free too, so "search inside the slides" also works for the free code.
    const free = f === 'slides.json' && freeCats.length > 0 && JSON.parse(buf).files.every((x) => freeCats.includes(x.cat));
    const r = await put(`${blockId}/${f}`, buf, { free });
    manifest.data[f.replace(/\.json$/, '')] = r.id; manifest.offline += r.stored;
    if (free) (manifest.fdata ||= {})[f.replace(/\.json$/, '')] = r.id;
  }
  const imgDir = path.join(dir, 'img');
  if (fs.existsSync(imgDir)) for (const f of fs.readdirSync(imgDir).sort()) {
    const r = await put(`${blockId}/img/${f}`, fs.readFileSync(path.join(imgDir, f)), { gzip: false });
    manifest.img[f] = r.id; manifest.offline += r.stored;
  }
  const filesDir = path.join(dir, 'files');
  if (fs.existsSync(filesDir)) {
    const meta = fs.existsSync(path.join(filesDir, 'files.meta.json')) ? JSON.parse(fs.readFileSync(path.join(filesDir, 'files.meta.json'))) : {};
    const thumbsDir = path.join(dir, 'thumbs');
    const tmeta = fs.existsSync(path.join(thumbsDir, 'thumbs.json')) ? JSON.parse(fs.readFileSync(path.join(thumbsDir, 'thumbs.json'))) : {};
    // added.json (kept beside the files, in the private source) remembers when each file was first published
    // and when its content last changed, so the site can tell students what is new since their last visit.
    const ledgerPath = path.join(filesDir, 'added.json');
    const ledger = fs.existsSync(ledgerPath) ? JSON.parse(fs.readFileSync(ledgerPath)) : {};
    const seen = new Set();
    // week of a file = the week of its lecture (so the free Files page, which has no lecture list, can group by week)
    const lecWeek = new Map((fs.existsSync(path.join(dir, 'block.json')) ? JSON.parse(fs.readFileSync(path.join(dir, 'block.json'))).lectures || [] : []).map((l) => [l.code, l.week]));
    const weekFor = (lec) => { const w = Math.min(...String(lec || '').split(',').map((c) => lecWeek.get(c.trim())).filter(Boolean)); return Number.isFinite(w) ? w : null; };
    for (const cat of fs.readdirSync(filesDir).filter((c) => fs.statSync(path.join(filesDir, c)).isDirectory()).sort()) {
      for (const f of fs.readdirSync(path.join(filesDir, cat)).sort()) {
        const full = path.join(filesDir, cat, f);
        const buf = fs.readFileSync(full);
        const ext = path.extname(f).toLowerCase();
        const free = freeCats.includes(cat);
        const r = await put(`${blockId}/files/${cat}/${f}`, buf, { gzip: !['.pdf', '.webp', '.png', '.jpg', '.jpeg', '.mp4', '.zip'].includes(ext) ? true : false, free });
        const m = meta[`${cat}/${f}`] || {};
        const lk = `${cat}/${f}`; seen.add(lk);
        // h = a fingerprint of the file itself (not of its encrypted form, which changes whenever the content key does)
        const fh = createHash('sha256').update(buf).digest('hex').slice(0, 12);
        const le = ledger[lk] || (ledger[lk] = { at: NOW, h: fh });
        if (!le.h) { le.h = fh; delete le.v; } else if (le.h !== fh) { le.h = fh; le.upd = NOW; }
        const tp = path.join(thumbsDir, `${cat}__${f}.webp`);
        const tr = fs.existsSync(tp) ? await put(`${blockId}/thumbs/${cat}/${f}`, fs.readFileSync(tp), { gzip: false, free }) : null;
        const thumb = tr ? tr.id : null; if (tr) manifest.offline += tr.stored;
        manifest.files.push({ cat: cat.replace(/^\d+[_ -]*/, ''), order: cat, name: f, id: r.id, size: buf.length, mime: MIME[ext] || 'application/octet-stream',
          gz: !['.pdf', '.webp', '.png', '.jpg', '.jpeg', '.mp4', '.zip'].includes(ext), added: le.at, updated: le.upd || null, note: m.note || null, lec: m.lec || null, week: m.week || weekFor(m.lec), thumb, pages: tmeta[`${cat}/${f}`]?.pages || null, ...(free ? { free: true } : {}) });
      }
    }
    for (const k of Object.keys(ledger)) if (!seen.has(k)) delete ledger[k];
    fs.writeFileSync(ledgerPath, JSON.stringify(ledger, null, 1));
  }
  return manifest;
}

fs.mkdirSync(OUT, { recursive: true });
await pullOwnerFiles();
const site = JSON.parse(fs.readFileSync(path.join(SRC, 'site.json')));
// What a locked device may know: where the database is (project + the public web key). Nothing here is secret.
// (--fb-host and --auth-host point a test build at the local emulators.)
const fb = site.fb?.project ? { project: site.fb.project, apiKey: site.fb.apiKey || '', ...(typeof args['fb-host'] === 'string' ? { host: args['fb-host'] } : {}), ...(typeof args['auth-host'] === 'string' ? { authHost: args['auth-host'] } : {}) } : null;
const home = typeof site.home === 'string' ? site.home : null; // the site's own address; the old github.io address sends people there
const freeCats = freeCode ? site.free?.cats || [] : [];
if (typeof args['ai-url'] === 'string') site.ai = { url: args['ai-url'] }; // tests: a local relay
delete site.fb; delete site.free; delete site.sync; delete site.home;
const index = { built: NOW, site: { ...site, fb, freeKey: freeCode ? FREE.raw : null }, blocks: {} };
// The free index: only the free files, and nothing else about the site.
const freeIndex = { built: NOW, free: true, site: { name: site.name, batch: site.batch, free: true, fb, blocks: [] }, blocks: {}, ver: {} };
for (const b of site.blocks) {
  if (!fs.existsSync(path.join(SRC, b.id))) continue;
  index.blocks[b.id] = await buildBlock(b.id, freeCats);
  const m = index.blocks[b.id];
  const ff = m.files.filter((f) => f.free);
  if (ff.length) {
    freeIndex.site.blocks.push(b);
    freeIndex.blocks[b.id] = { data: { ...(m.fdata || {}) }, img: {}, files: ff, offline: 0 };
    for (const f of ff) { freeIndex.ver[f.id] = VER[f.id]; if (f.thumb) freeIndex.ver[f.thumb] = VER[f.thumb]; }
    for (const id of Object.values(m.fdata || {})) freeIndex.ver[id] = VER[id];
  }
  console.log(`${b.id}: ${Object.keys(m.data).length} data, ${Object.keys(m.img).length} images, ${m.files.length} files (${ff.length} free)`);
}
// Each index is encrypted under a fixed logical name; its id is derived from its key.
index.ver = VER;
const idx = await put('index.json', enc.encode(JSON.stringify(index)));
const fidx = freeCode ? await put('index-free.json', enc.encode(JSON.stringify(freeIndex)), { free: true }) : null;
// appV names the site's own code (pages, styles, scripts, icons). Open tabs compare it, and indexV, with what
// they loaded: that is how the auto updater knows a new version is out. Run the build before every push.
const ROOT = path.resolve(OUT, '..');
const appFiles = [];
(function walk(rel) {
  for (const f of fs.readdirSync(path.join(ROOT, rel)).sort()) {
    const r = rel ? `${rel}/${f}` : f; const st = fs.statSync(path.join(ROOT, r));
    if (st.isDirectory()) { if (rel || ['css', 'js', 'icons', 'vendor'].includes(f)) walk(r); }
    else if (rel || ['index.html', 'owner.html', 'get-code.html', 'sw.js', 'manifest.webmanifest'].includes(f)) appFiles.push(r);
  }
})('');
const appHash = createHash('sha256');
for (const r of appFiles) { appHash.update(r + '\0'); appHash.update(fs.readFileSync(path.join(ROOT, r))); appHash.update('\0'); }
const appV = appHash.digest('hex').slice(0, 10);
const prevKey = fs.existsSync(path.join(OUT, 'key.json')) ? JSON.parse(fs.readFileSync(path.join(OUT, 'key.json'))) : {};
const fe = await freeEntry(prevKey.free);
fs.writeFileSync(path.join(OUT, 'key.json'), JSON.stringify({ v: 2, fb, ...(home ? { home } : {}), ...(fe ? { free: { ...fe, index: fidx.id, indexV: VER[fidx.id] } } : {}), index: idx.id, indexV: VER[idx.id], appV }, null, 1));
console.log(`site version ${appV} (${appFiles.length} app files)`);
// remove stale encrypted files
for (const d of fs.readdirSync(OUT)) {
  const p = path.join(OUT, d);
  if (!fs.statSync(p).isDirectory()) continue;
  for (const f of fs.readdirSync(p)) if (!written.has(path.join(d, f))) fs.unlinkSync(path.join(p, f));
  if (!fs.readdirSync(p).length) fs.rmdirSync(p);
}
fs.writeFileSync(path.join(OUT, 'version.txt'), index.built + '\n');
console.log(`done: ${written.size} encrypted files in ${OUT}`);
