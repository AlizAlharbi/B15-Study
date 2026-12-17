// Owner page, "Publish files" tab: the owner adds a file to the Files library (or replaces or removes one) by
// himself, with no build machine. The page does what tools/build.mjs does for one file: it encrypts the file with
// the content key (the free key for a free category), adds it to the encrypted index, and commits the result to
// the site's GitHub repository with a GitHub token that stays on this device. GitHub Pages then serves it, and
// open tabs pick it up through the auto updater (indexV in content/key.json changes).
//
// Kept in step with tools/build.mjs: same ids (HMAC of "id:<logical name>"), same IVs (HMAC of the stored bytes),
// same gzip rule, same version tag (first 4 bytes). Files published here carry `own` (when) and `h` (fingerprint of
// the file) in the index; the next full build copies them into the private source (see pullOwnerFiles in
// tools/build.mjs), so a build never drops them. Removed files are listed in the index's `gone` until that build.
import { b64, unb64 } from './access.js';
import { html, mount, icon, on, $, toast, confirmBox } from './ui.js';

const te = new TextEncoder(); const td = new TextDecoder();
const subtle = crypto.subtle;
const NOGZ = ['.pdf', '.webp', '.png', '.jpg', '.jpeg', '.mp4', '.zip'];
const MIME = { '.pdf': 'application/pdf', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.mp4': 'video/mp4', '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.html': 'text/html', '.md': 'text/markdown', '.txt': 'text/plain' };
const MAX = 90 * 1048576; // GitHub refuses files over 100 MB
const LS = 'b15:owner:gh';
const extOf = (n) => (n.match(/\.[^.]+$/) || [''])[0].toLowerCase();
const hexOf = (u8) => [...u8].map((b) => b.toString(16).padStart(2, '0')).join('');
const when = (t) => (t ? new Date(t).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '');
const size = (n) => (n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
/** A safe file name: what the student sees and downloads. */
export const cleanName = (n) => n.normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140);

// ----- the build's crypto, in the browser
async function keyOf(raw) {
  return { aes: await subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']), mac: await subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']) };
}
const hmac = async (K, data) => new Uint8Array(await subtle.sign('HMAC', K.mac, data));
export const idFor = async (K, logical) => hexOf((await hmac(K, te.encode('id:' + logical))).slice(0, 12));
async function seal(K, plain) {
  const iv = (await hmac(K, plain)).slice(0, 12);
  const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, K.aes, plain));
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12); return out;
}
async function open(K, data) { return new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: data.slice(0, 12) }, K.aes, data.slice(12))); }
const stream = (u8, s) => new Response(new Blob([u8]).stream().pipeThrough(s)).arrayBuffer().then((b) => new Uint8Array(b));
const gzip = (u8) => stream(u8, new CompressionStream('gzip'));
const gunzip = (u8) => stream(u8, new DecompressionStream('gzip'));
const verOf = (data) => hexOf(data.slice(0, 4));
const binPath = (id) => `content/${id.slice(0, 2)}/${id}.bin`;

// ----- GitHub (git data API: one commit for the whole change)
function gh(token, repo) {
  const call = async (path, opt = {}) => {
    let r;
    try { r = await fetch(`https://api.github.com/repos/${repo}/${path}`, { ...opt, headers: { Authorization: `Bearer ${token}`, Accept: opt.raw ? 'application/vnd.github.raw' : 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(opt.body ? { 'Content-Type': 'application/json' } : {}) }, cache: 'no-store' }); }
    catch { throw Object.assign(new Error('No connection to GitHub.'), { code: 'offline' }); }
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      const code = r.status === 401 ? 'token' : r.status === 403 || r.status === 404 ? 'access' : r.status === 422 ? 'moved' : 'gh';
      throw Object.assign(new Error(j.message || `GitHub ${r.status}`), { code, status: r.status });
    }
    return opt.raw ? new Uint8Array(await r.arrayBuffer()) : r.json();
  };
  return {
    head: async (branch = 'main') => (await call(`git/ref/heads/${branch}`)).object.sha,
    tree: async (commit) => (await call(`git/commits/${commit}`)).tree.sha,
    file: (path, ref) => call(`contents/${path.split('/').map(encodeURIComponent).join('/')}?ref=${ref}`, { raw: true }),
    blob: async (u8) => (await call('git/blobs', { method: 'POST', body: JSON.stringify({ content: b64(u8), encoding: 'base64' }) })).sha,
    mkTree: async (base, tree) => (await call('git/trees', { method: 'POST', body: JSON.stringify({ base_tree: base, tree }) })).sha,
    commit: async (message, tree, parent) => { const who = { name: 'A A', email: 'aa@users.noreply.github.com', date: new Date().toISOString() };
      return (await call('git/commits', { method: 'POST', body: JSON.stringify({ message, tree, parents: [parent], author: who, committer: who }) })).sha; },
    move: (branch, sha) => call(`git/refs/heads/${branch}`, { method: 'PATCH', body: JSON.stringify({ sha, force: false }) }),
    me: () => call(''),
  };
}

/** Reads the live site (at the tip of main): key.json, the paid index and, when there is one, the free index. */
async function readLive(G, dek, head) {
  const key = JSON.parse(td.decode(await G.file('content/key.json', head)));
  const PAID = await keyOf(dek);
  const index = JSON.parse(td.decode(await gunzip(await open(PAID, await G.file(binPath(key.index), head)))));
  const fraw = index.site.freeKey ? unb64(index.site.freeKey) : null;
  const FREE = fraw ? await keyOf(fraw) : null;
  const findex = key.free && FREE ? JSON.parse(td.decode(await gunzip(await open(FREE, await G.file(binPath(key.free.index), head))))) : null;
  return { key, index, findex, PAID, FREE };
}

/**
 * Makes one commit on main that adds (or replaces) files and removes others, then moves staging along when it
 * was level with main. adds: [{ bid, order, name, bytes, lec, week, note, thumb: Uint8Array|null, pages }];
 * drops: [{ bid, order, name }]. onStep(text) reports progress.
 */
export async function publish(G, dek, { adds = [], drops = [] }, onStep = () => {}) {
  for (let attempt = 0; ; attempt++) {
    onStep('Reading the live site…');
    const head = await G.head('main'); const baseTree = await G.tree(head);
    const L = await readLive(G, dek, head);
    const free = new Set(L.index.site.freeCats || []);
    const tree = []; const now = new Date().toISOString(); const said = [];
    const freeCatsOf = (bid) => new Set((L.findex?.blocks?.[bid]?.files || []).map((f) => f.order));
    for (const d of drops) {
      const B = L.index.blocks[d.bid]; const i = B.files.findIndex((f) => f.order === d.order && f.name === d.name); if (i < 0) continue;
      const [f] = B.files.splice(i, 1);
      for (const id of [f.id, f.thumb].filter(Boolean)) { tree.push({ path: binPath(id), mode: '100644', type: 'blob', sha: null }); delete L.index.ver[id]; if (L.findex) delete L.findex.ver[id]; }
      if (f.free && L.findex?.blocks?.[d.bid]) L.findex.blocks[d.bid].files = L.findex.blocks[d.bid].files.filter((x) => x.id !== f.id);
      (B.gone ||= []).push(`${d.order}/${d.name}`); said.push('removed ' + d.name);
    }
    for (const a of adds) {
      const B = L.index.blocks[a.bid]; if (!B) throw new Error('Unknown block ' + a.bid);
      const isFree = free.has(a.order) || freeCatsOf(a.bid).has(a.order) || B.files.some((f) => f.order === a.order && f.free);
      if (isFree && !L.FREE) throw new Error('The free key is missing from the index.');
      const K = isFree ? L.FREE : L.PAID; const ext = extOf(a.name); const gz = !NOGZ.includes(ext);
      onStep(`Locking ${a.name}…`);
      const id = await idFor(K, `${a.bid}/files/${a.order}/${a.name}`);
      const data = await seal(K, gz ? await gzip(a.bytes) : a.bytes);
      onStep(`Uploading ${a.name} (${size(data.length)})…`);
      tree.push({ path: binPath(id), mode: '100644', type: 'blob', sha: await G.blob(data) });
      L.index.ver[id] = verOf(data);
      let thumb = null;
      if (a.thumb) {
        const tid = await idFor(K, `${a.bid}/thumbs/${a.order}/${a.name}`); const td2 = await seal(K, a.thumb);
        tree.push({ path: binPath(tid), mode: '100644', type: 'blob', sha: await G.blob(td2) }); L.index.ver[tid] = verOf(td2); thumb = tid;
      }
      const h = hexOf(new Uint8Array(await subtle.digest('SHA-256', a.bytes))).slice(0, 12);
      const old = B.files.find((f) => f.order === a.order && f.name === a.name);
      if (old?.thumb && old.thumb !== thumb) { tree.push({ path: binPath(old.thumb), mode: '100644', type: 'blob', sha: null }); delete L.index.ver[old.thumb]; }
      const entry = { cat: a.order.replace(/^\d+[_ -]*/, ''), order: a.order, name: a.name, id, size: a.bytes.length, mime: MIME[ext] || 'application/octet-stream', gz,
        added: old?.added || now, updated: old ? now : null, note: a.note || old?.note || null, lec: a.lec || old?.lec || null, week: a.week || old?.week || null, thumb, pages: a.pages || null, ...(isFree ? { free: true } : {}), own: now, h };
      if (old) Object.assign(old, entry); else B.files.push(entry);
      B.files.sort((x, y) => x.order.localeCompare(y.order) || (x.name < y.name ? -1 : x.name > y.name ? 1 : 0));
      if (B.gone) B.gone = B.gone.filter((g) => g !== `${a.order}/${a.name}`);
      if (isFree && L.findex) {
        const FB = (L.findex.blocks[a.bid] ||= { data: {}, img: {}, files: [], offline: 0 });
        if (!L.findex.site.blocks.some((b) => b.id === a.bid)) { const sb = L.index.site.blocks.find((b) => b.id === a.bid); if (sb) L.findex.site.blocks.push(sb); }
        FB.files = FB.files.filter((x) => x.id !== id); FB.files.push(entry); FB.files.sort((x, y) => x.order.localeCompare(y.order) || (x.name < y.name ? -1 : 1));
        L.findex.ver[id] = L.index.ver[id]; if (thumb) L.findex.ver[thumb] = L.index.ver[thumb];
      }
      said.push((old ? 'updated ' : 'added ') + a.name);
    }
    if (!tree.length) return { nothing: true };
    onStep('Saving the file list…');
    L.index.built = now;
    const idx = await seal(L.PAID, await gzip(te.encode(JSON.stringify(L.index))));
    tree.push({ path: binPath(L.key.index), mode: '100644', type: 'blob', sha: await G.blob(idx) });
    const key = { ...L.key, indexV: verOf(idx) };
    if (L.findex && L.key.free) {
      L.findex.built = now;
      const fidx = await seal(L.FREE, await gzip(te.encode(JSON.stringify(L.findex))));
      tree.push({ path: binPath(L.key.free.index), mode: '100644', type: 'blob', sha: await G.blob(fidx) });
      key.free = { ...L.key.free, indexV: verOf(fidx) };
    }
    tree.push({ path: 'content/key.json', mode: '100644', type: 'blob', sha: await G.blob(te.encode(JSON.stringify(key, null, 1))) });
    tree.push({ path: 'content/version.txt', mode: '100644', type: 'blob', sha: await G.blob(te.encode(now + '\n')) });
    onStep('Publishing…');
    const commit = await G.commit(`Files: ${said.join(', ')}`.slice(0, 200), await G.mkTree(baseTree, tree), head);
    try { await G.move('main', commit); }
    catch (ex) { if (ex.code === 'moved' && attempt < 2) continue; throw ex; } // main moved meanwhile: start again from the new tip
    try { if ((await G.head('staging')) === head) await G.move('staging', commit); } catch { /* staging is optional */ }
    return { commit, said };
  }
}

/** First-page preview, like build/thumbs.py: 520 px wide WebP. Returns { thumb, pages } or nulls. */
async function previewOf(file, bytes) {
  const ext = extOf(file.name);
  const toWebp = (canvas) => new Promise((res) => canvas.toBlob((b) => (b ? b.arrayBuffer().then((x) => res(new Uint8Array(x))) : res(null)), 'image/webp', 0.78));
  try {
    if (ext === '.pdf') {
      const BASE = new URL('../vendor/pdfjs/', import.meta.url).href;
      const P = await import('../vendor/pdfjs/pdf.min.mjs'); P.GlobalWorkerOptions.workerSrc = BASE + 'pdf.worker.min.mjs';
      const doc = await P.getDocument({ data: bytes.slice(), isEvalSupported: false, standardFontDataUrl: BASE + 'standard_fonts/' }).promise;
      const pg = await doc.getPage(1); const v = pg.getViewport({ scale: 520 / pg.getViewport({ scale: 1 }).width });
      const c = document.createElement('canvas'); c.width = Math.round(v.width); c.height = Math.round(v.height);
      const cx = c.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, c.width, c.height);
      await pg.render({ canvasContext: cx, viewport: v }).promise;
      const out = { thumb: await toWebp(c), pages: doc.numPages }; doc.destroy(); return out;
    }
    if (['.png', '.jpg', '.jpeg', '.webp'].includes(ext)) {
      const bm = await createImageBitmap(new Blob([bytes])); const s = Math.min(1, 520 / bm.width, 700 / bm.height);
      const c = document.createElement('canvas'); c.width = Math.round(bm.width * s); c.height = Math.round(bm.height * s);
      c.getContext('2d').drawImage(bm, 0, 0, c.width, c.height); return { thumb: await toWebp(c), pages: null };
    }
  } catch { /* no preview: the Files page shows the file type instead */ }
  return { thumb: null, pages: null };
}

// ----- the tab
export async function render(box, { dek }) {
  let cfg; try { cfg = JSON.parse(localStorage.getItem(LS) || 'null'); } catch { cfg = null; }
  const repo0 = 'AlizAlharbi/B15-Study';
  let live = null; let bid = null; let lectures = []; let busy = false; let filt = '';
  const G = () => gh(cfg.token, cfg.repo || repo0);

  const setup = (msg = '') => mount(box, html`<section class="card section" style="max-width:720px">
    <h2 style="margin-top:0">${icon('up')} Publish files yourself</h2>
    <p class="muted">Add a PDF (or any file) to the Files library straight from here. The file is locked in this browser with the site's key, then saved to the site's GitHub. Students see it about a minute later, under News too.</p>
    <p><b>Once, on this computer:</b> make a GitHub token that can change only this site.</p>
    <ol class="small">
      <li>Open <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">GitHub → Fine-grained token</a> (signed in as the site's owner).</li>
      <li>Name: <i>B15 publish</i>. Expiration: up to a year. Repository access: <b>Only select repositories</b> → <b>${cfg?.repo || repo0}</b>.</li>
      <li>Permissions → Repository permissions → <b>Contents: Read and write</b>. Nothing else.</li>
      <li>Generate, copy it, paste it below.</li>
    </ol>
    <label class="field"><span>GitHub token</span><input id="ghtok" type="password" autocomplete="off" placeholder="github_pat_…" style="width:100%"></label>
    <label class="field"><span>Repository</span><input id="ghrepo" value="${cfg?.repo || repo0}" style="width:100%"></label>
    <div class="row" style="margin-top:10px"><button class="btn primary" id="ghsave">Save on this computer</button></div>
    ${msg ? html`<div class="note bad section">${msg}</div>` : ''}
    <p class="small muted">The token stays in this browser only. Use it only on your own computer. To stop it, delete it on GitHub or press "Forget the token" here.</p>
  </section>`);

  const draw = (log = '') => {
    const B = live.index.blocks[bid]; const blocks = Object.keys(live.index.blocks);
    const cats = [...new Set(B.files.map((f) => f.order))].sort();
    const free = new Set([...(live.index.site.freeCats || []), ...B.files.filter((f) => f.free).map((f) => f.order)]);
    const words = filt.toLowerCase().split(/\s+/).filter(Boolean);
    const list = B.files.filter((f) => words.every((w) => `${f.name} ${f.note || ''} ${f.order} ${f.lec || ''}`.toLowerCase().includes(w)));
    const own = B.files.filter((f) => f.own).sort((x, y) => (y.own > x.own ? 1 : -1)).slice(0, 8);
    mount(box, html`<div>
      <header class="spread"><div><h1 style="margin:0">Publish files</h1><p class="muted small" style="margin:4px 0 0">${B.files.length} files on the site · last change ${when(live.index.built)}</p></div>
        <div class="row">${blocks.length > 1 ? html`<select id="pbid">${blocks.map((b) => html`<option value="${b}" ${b === bid ? 'selected' : ''}>${b.toUpperCase()}</option>`)}</select>` : ''}<button class="btn" id="preload">${icon('refresh')} Refresh</button><button class="btn ghost" id="ghforget">Forget the token</button></div></header>
      <section class="card section">
        <h2 style="margin-top:0">${icon('plus')} Add files</h2>
        <div class="grid2">
          <label class="field"><span>Files</span><input id="pfile" type="file" multiple></label>
          <label class="field"><span>Section of the Files page</span><select id="pcat">${cats.map((c) => html`<option value="${c}">${c.replace(/^\d+[_ -]*/, '')}${free.has(c) ? ' (free code too)' : ''}</option>`)}<option value="__new">New section…</option></select></label>
          <label class="field" id="pnewwrap" hidden><span>New section name</span><input id="pnew" placeholder="e.g. Videos"></label>
          <label class="field"><span>Lecture (optional)</span><select id="plec"><option value="">None</option>${lectures.map((l) => html`<option value="${l.code}">${l.code} ${l.title}</option>`)}</select></label>
          <label class="field"><span>Week (when no lecture)</span><input id="pweek" type="number" min="1" max="12" placeholder="auto"></label>
          <label class="field" style="grid-column:1/-1"><span>Title shown to students (optional; one file only)</span><input id="pnote" placeholder="Leave empty to show the file name"></label>
        </div>
        <p class="small muted">A file with the same name in the same section is replaced (students see "Updated"). Lecture slides and annotated lectures added here appear in Files and on the lecture page; their slide pictures, notes and practice questions still come with a full update.</p>
        <div class="row"><button class="btn primary" id="pgo" ${busy ? 'disabled' : ''}>${icon('up')} Publish</button><span class="small" id="pmsg">${log}</span></div>
      </section>
      ${own.length ? html`<section class="card section"><h3 style="margin-top:0">Published from here</h3><ul class="plain">${own.map((f) => html`<li class="small"><b>${f.note || f.name}</b> · ${f.cat} · ${when(f.own)}</li>`)}</ul></section>` : ''}
      <section class="section"><h3>All files</h3>
        <div class="toolbar"><label class="search">${icon('search')}<input type="search" id="pq" placeholder="Search files" value="${filt}"></label></div>
        <div class="codes">${list.slice(0, 150).map((f) => html`<article class="card coderow" data-k="${f.order}/${f.name}"><div class="cr-main"><b>${f.note || f.name}</b><span class="pill">${f.cat}</span>${f.free ? html`<span class="pill ok">free</span>` : ''}${f.own ? html`<span class="pill">by you</span>` : ''}</div>
          <div class="cr-sub small muted">${f.name} · ${size(f.size)}${f.lec ? ' · lecture ' + f.lec : ''} · added ${when(f.added)}${f.updated ? ' · updated ' + when(f.updated) : ''}</div>
          <div class="row cr-acts"><button class="btn sm ghost" data-rm="1">Remove</button></div></article>`)}
          ${list.length > 150 ? html`<p class="small muted">${list.length - 150} more: search to narrow.</p>` : ''}</div>
      </section></div>`);
  };

  const load = async () => {
    mount(box, html`<p class="muted">Reading the live site from GitHub…</p>`);
    try {
      const g = G(); const head = await g.head('main');
      live = await readLive(g, dek, head); bid = bid && live.index.blocks[bid] ? bid : Object.keys(live.index.blocks)[0];
      const blockId = live.index.blocks[bid].data.block;
      lectures = blockId ? (JSON.parse(td.decode(await gunzip(await open(live.PAID, await g.file(binPath(blockId), head))))).lectures || []) : [];
      draw();
    } catch (ex) {
      if (ex.code === 'token' || ex.code === 'access') return setup(ex.code === 'token' ? 'GitHub did not accept this token (expired or mistyped). Make a new one.' : 'This token cannot read the repository. Check the repository name and that the token was given this repository with Contents: Read and write.');
      mount(box, html`<div class="note bad">Could not read the site: ${ex.message}</div>`);
    }
  };

  on(box, 'click', '#ghsave', async () => {
    const token = $('#ghtok', box).value.trim(); const repo = $('#ghrepo', box).value.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\/$/, '');
    if (!/^(github_pat_|ghp_)[A-Za-z0-9_]+$/.test(token)) return toast('That does not look like a GitHub token');
    cfg = { token, repo }; localStorage.setItem(LS, JSON.stringify(cfg)); load();
  });
  on(box, 'click', '#ghforget', async () => { if (await confirmBox('Forget the GitHub token on this computer?', 'You can paste it again later. To stop it everywhere, delete it on GitHub.', { ok: 'Forget' })) { localStorage.removeItem(LS); cfg = null; setup(); } });
  on(box, 'click', '#preload', () => load());
  on(box, 'change', '#pbid', (e, t) => { bid = t.value; load(); });
  on(box, 'change', '#pcat', (e, t) => { $('#pnewwrap', box).hidden = t.value !== '__new'; });
  on(box, 'input', '#pq', (e, t) => { filt = t.value; const p = t.selectionStart; draw(); const i = $('#pq', box); i.focus(); i.setSelectionRange(p, p); });
  const msg = (s) => { const m = $('#pmsg', box); if (m) m.textContent = s; };
  const run = async (job, done) => {
    busy = true; const b = $('#pgo', box); if (b) b.disabled = true;
    let r;
    try { r = await publish(G(), dek, job, msg); }
    catch (ex) { busy = false; msg(''); if (b) b.disabled = false; toast(ex.code === 'token' ? 'GitHub did not accept the token. Make a new one.' : ex.code === 'access' ? 'The token cannot change this repository (needs Contents: Read and write).' : 'Publishing did not work: ' + ex.message, 8000); return; }
    busy = false; await load(); toast(r.nothing ? 'Nothing to change' : done, 6000);
  };
  on(box, 'click', '#pgo', async () => {
    const files = [...($('#pfile', box).files || [])]; if (!files.length) return toast('Choose a file first');
    let order = $('#pcat', box).value;
    if (order === '__new') {
      const name = cleanName($('#pnew', box).value).replace(/^\d+[_ -]*/, ''); if (!name) return toast('Type the new section name');
      const B = live.index.blocks[bid]; const top = Math.max(0, ...B.files.map((f) => parseInt(f.order, 10) || 0));
      order = `${String(top + 1).padStart(2, '0')}_${name}`;
    }
    const big = files.find((f) => f.size > MAX); if (big) return toast(`${big.name} is over 90 MB. GitHub cannot take it. Compress it first.`, 7000);
    const lec = $('#plec', box).value; const week = Number($('#pweek', box).value) || (lectures.find((l) => l.code === lec)?.week ?? null);
    const note = files.length === 1 ? $('#pnote', box).value.trim().slice(0, 140) : '';
    const B = live.index.blocks[bid]; const names = files.map((f) => cleanName(f.name));
    const repl = names.filter((n) => B.files.some((f) => f.order === order && f.name === n));
    if (repl.length && !(await confirmBox(`Replace ${repl.length === 1 ? repl[0] : repl.length + ' files'}?`, 'A file with the same name is already in this section. Students will see the new one, marked "Updated".', { ok: 'Replace' }))) return;
    const adds = [];
    for (let i = 0; i < files.length; i++) {
      msg(`Reading ${names[i]}…`);
      const bytes = new Uint8Array(await files[i].arrayBuffer()); const p = await previewOf({ name: names[i] }, bytes);
      adds.push({ bid, order, name: names[i], bytes, lec: lec || null, week, note: note || (lec ? `${lec} ${lectures.find((l) => l.code === lec)?.title || ''}`.trim() : null), thumb: p.thumb, pages: p.pages });
    }
    await run({ adds }, `Published ${files.length === 1 ? names[0] : files.length + ' files'}. Students see it in about a minute.`);
  });
  on(box, 'click', '[data-rm]', async (e, t) => {
    const k = t.closest('[data-k]').dataset.k; const f = live.index.blocks[bid].files.find((x) => `${x.order}/${x.name}` === k); if (!f) return;
    if (!(await confirmBox(`Remove ${f.note || f.name}?`, 'Students no longer see it. It stays in the site\'s history on GitHub, so it can be brought back by Claude if needed.', { ok: 'Remove', danger: true }))) return;
    await run({ drops: [{ bid, order: f.order, name: f.name }] }, `Removed ${f.name}`);
  });

  if (!dek) return mount(box, html`<div class="note bad">The content key is not in the database, so files cannot be locked here.</div>`);
  if (!cfg?.token) return setup();
  load();
}
