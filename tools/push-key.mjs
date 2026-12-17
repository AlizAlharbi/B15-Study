#!/usr/bin/env node
// Puts the paid content key where the owner page can read it (cfg/keys in the database), so new codes can carry it.
// Run after the first build and after every change of .secret/dek.b64.
//   node tools/push-key.mjs --source /path/to/source [--fb-host http://127.0.0.1:8080]
// The write is allowed by the "boot token" in the database rules (.secret/boot-token.txt). Nobody can read the
// record back without the owner's sign-in.
import fs from 'node:fs';
import path from 'node:path';
const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => { if (v.startsWith('--')) a.push([v.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]); return a; }, []));
const SRC = path.resolve(args.source || process.env.B15_SOURCE || '../source');
const read = (f) => fs.readFileSync(path.join(SRC, '.secret', f), 'utf8').trim();
const site = JSON.parse(fs.readFileSync(path.join(SRC, 'site.json')));
const host = typeof args['fb-host'] === 'string' ? args['fb-host'] : 'https://firestore.googleapis.com';
const url = `${host}/v1/projects/${site.fb.project}/databases/(default)/documents/cfg/keys`;
const s = (v) => ({ stringValue: v });
const r = await fetch(url, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { dek: s(read('dek.b64')), boot: s(read('boot-token.txt')), at: { integerValue: String(Date.now()) } } }) });
console.log(r.ok ? 'content key stored for the owner page' : `FAILED ${r.status}: ${(await r.text()).slice(0, 300)}`);
process.exit(r.ok ? 0 : 1);
