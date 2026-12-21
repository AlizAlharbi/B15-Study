// Code-only publish: writes the site's version (appV) into content/key.json without rebuilding the content, so open
// tabs see that new code is out. Same sum as tools/build.mjs. Use the full build when any content changed.
//   node tools/appv.mjs
import fs from 'node:fs'; import path from 'node:path'; import { createHash } from 'node:crypto'; import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'); const files = [];
(function walk(rel) {
  for (const f of fs.readdirSync(path.join(ROOT, rel)).sort()) {
    const r = rel ? `${rel}/${f}` : f; const st = fs.statSync(path.join(ROOT, r));
    if (st.isDirectory()) { if (rel || ['css', 'js', 'icons', 'vendor'].includes(f)) walk(r); }
    else if (rel || ['index.html', 'owner.html', 'get-code.html', 'sw.js', 'manifest.webmanifest'].includes(f)) files.push(r);
  }
})('');
const h = createHash('sha256'); for (const r of files) { h.update(r + '\0'); h.update(fs.readFileSync(path.join(ROOT, r))); h.update('\0'); }
const K = path.join(ROOT, 'content/key.json'); const k = JSON.parse(fs.readFileSync(K, 'utf8')); k.appV = h.digest('hex').slice(0, 10);
fs.writeFileSync(K, JSON.stringify(k, null, 1)); console.log('site version', k.appV, `(${files.length} app files)`);
