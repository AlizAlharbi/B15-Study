// PDF reader inside the site (#/read/<file id>[/<page>]): pages drawn with pdf.js, text you can select, and
// highlights in three colours kept per student (map "hl", synced like the rest). Also: find in the file,
// night reading, and a split view with the lecture's notes or your own notes beside the pages.
// Highlights are stored as { id, p (page), t (text), r ([[x, y, w, h]] as fractions of the page), c, at }.
import * as store from '../store.js';
import * as D from '../data.js';
import { fetchPlain } from '../crypto.js';
import { html, mount, icon, on, toast, download, confirmBox, $ } from '../ui.js';
import { block } from './common.js';
import { saveName, shareable, iosApp } from '../filelink.js';

const BASE = new URL('../../vendor/pdfjs/', import.meta.url).href;
let lib = null;
async function pdfjs() {
  if (!lib) { lib = await import('../../vendor/pdfjs/pdf.min.mjs'); lib.GlobalWorkerOptions.workerSrc = BASE + 'pdf.worker.min.mjs'; }
  return lib;
}
// a lecture PDF, opened once per visit and shared (Teach me shows its pages sharp)
const docs = new Map();
export function lecturePdf(fileId, gz) {
  if (!docs.has(fileId)) docs.set(fileId, (async () => { const [P, bytes] = await Promise.all([pdfjs(), fetchPlain(fileId, { gz })]); return P.getDocument({ data: bytes, isEvalSupported: false, standardFontDataUrl: BASE + 'standard_fonts/' }).promise; })().catch((e) => { docs.delete(fileId); throw e; }));
  return docs.get(fileId);
}
// one page as an image `pxW` pixels wide (an object URL)
export async function pageImage(doc, n, pxW) {
  const pg = await doc.getPage(n); const v1 = pg.getViewport({ scale: 1 }); const vp = pg.getViewport({ scale: pxW / v1.width });
  const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
  await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
  const blob = await new Promise((r) => c.toBlob(r, 'image/webp', 0.92)) || await new Promise((r) => c.toBlob(r));
  return { url: URL.createObjectURL(blob), w: c.width, h: c.height };
}
export const COLORS = { y: ['Yellow', '#FFE066'], g: ['Green', '#8CE99A'], p: ['Pink', '#FFA8C5'] };
export const isPdf = (f) => /pdf/i.test(f?.mime || '') || /\.pdf$/i.test(f?.name || '');
const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();

export async function render(el, rest) {
  const b = await block(); const bid = b.block.id;
  const id = rest?.[0]; const f = D.files().find((x) => x.id === id);
  if (!f || !isPdf(f)) { mount(el, html`<h1>Reader</h1><p class="muted">This file can't be opened in the reader. <a href="#/files">Back to Files</a></p>`); return; }
  const title = f.lec && f.note ? f.note : f.name.replace(/\.[^.]+$/, '').replace(/_/g, ' ');
  const ui = store.get('ui:reader', { night: false, split: false, pane: 'notes', color: 'y', zoom: 1 });
  const saveUI = () => store.set('ui:reader', ui);
  const hls = () => (store.getMap('hl', bid)[id] || []);
  const setHls = (a) => store.setIn('hl', bid, id, a);

  mount(el, html`<div class="reader ${ui.night ? 'night' : ''} ${ui.split ? 'split' : ''}">
    <div class="rbar">
      <a class="btn ghost sm icon-btn" href="#/files" aria-label="Back to Files">${icon('left')}</a>
      <b class="rtitle" title="${title}">${title}</b>
      <label class="rgo small muted"><span class="sr">Go to page</span><input id="rgo" type="number" inputmode="numeric" min="1" value="1" disabled><span id="rpg">Loading…</span></label>
      <span class="rtools">
        <button class="btn sm icon-btn" data-z="-1" aria-label="Smaller">−</button><button class="btn sm icon-btn" data-z="1" aria-label="Bigger">+</button>
        <button class="btn sm" data-find aria-pressed="false">${icon('search')} Find</button>
        <button class="btn sm" data-hlist>${icon('pen')} <span id="hlc">${hls().length}</span></button>
        <button class="btn sm" data-night aria-pressed="${ui.night}">${icon('sun')} Night</button>
        <button class="btn sm" data-split aria-pressed="${ui.split}">${icon('split')} Split</button>
        <button class="btn sm" data-dl aria-label="Download this file">${icon('dl')}<span class="rdlt"> Download</span></button>
      </span>
    </div>
    <div class="rfind" hidden><input id="rq" type="search" placeholder="Find in this file…" autocomplete="off"><span class="small muted" id="rfn"></span><div id="rres" class="rres"></div></div>
    <div class="rbody"><div class="rpages" id="rpages"><p class="muted" style="padding:20px">Unlocking the file…</p></div><aside class="rpane" id="rpane"></aside></div>
    <div class="hlpop" id="hlpop" hidden>${Object.entries(COLORS).map(([k, [n, c]]) => html`<button data-hc="${k}" style="background:${c}" aria-label="Highlight ${n}"></button>`)}<span class="small">Highlight</span></div>
  </div>`);

  const pagesEl = $('#rpages', el); const pop = $('#hlpop', el);
  let doc = null; let pages = []; let texts = null; let io = null;
  // without a page in the address, the file opens where it was left on this device
  const last = store.get('ui:readAt', {}); const want = +rest?.[1] || last[id]?.p || 1;
  try {
    const [P, bytes] = await Promise.all([pdfjs(), fetchPlain(f.id, { gz: !!f.gz, onProgress: (got, total) => { if (total > 3e6) mount(pagesEl, html`<p class="muted" style="padding:20px">Unlocking the file… ${Math.min(99, Math.round((got / total) * 100))}%</p>`); } })]);
    doc = await P.getDocument({ data: bytes, isEvalSupported: false, standardFontDataUrl: BASE + 'standard_fonts/' }).promise;
  } catch (e) {
    mount(pagesEl, html`<div class="note bad" style="margin:20px">Could not open this file here (${e.message}). <a href="#/files">Use Files instead</a>.</div>`); return;
  }
  if (!el.isConnected) return;

  async function layout() {
    const P = await pdfjs(); const first = await doc.getPage(1); const v1 = first.getViewport({ scale: 1 });
    for (let k = 0; k < 100 && !(pagesEl.isConnected && pagesEl.clientWidth); k++) await new Promise((r) => setTimeout(r, 30)); // the page may not be on screen yet
    const avail = Math.max(260, pagesEl.clientWidth - 8); const scale = Math.min(2.4, (avail / v1.width) * ui.zoom);
    io?.disconnect(); pages = [];
    pagesEl.replaceChildren();
    for (let n = 1; n <= doc.numPages; n++) {
      const d = document.createElement('div'); d.className = 'rpage'; d.dataset.p = n; d.id = 'rp-' + n;
      d.style.width = Math.round(v1.width * scale) + 'px'; d.style.height = Math.round(v1.height * scale) + 'px';
      d.innerHTML = `<span class="rpn">${n}</span>`;
      pagesEl.append(d); pages.push({ d, drawn: false, scale });
    }
    io = new IntersectionObserver((ents) => { for (const e of ents) if (e.isIntersecting) draw(+e.target.dataset.p, P); }, { root: null, rootMargin: '600px 0px' });
    for (const p of pages) io.observe(p.d);
    $('#rpg', el).textContent = `/ ${doc.numPages}`; const g = $('#rgo', el); g.max = doc.numPages; g.disabled = false;
  }
  async function draw(n, P) {
    const pg = pages[n - 1]; if (!pg || pg.drawn) return; pg.drawn = true;
    const page = await doc.getPage(n); const vp = page.getViewport({ scale: pg.scale }); const dpr = Math.min(2, window.devicePixelRatio || 1);
    const c = document.createElement('canvas'); c.width = Math.floor(vp.width * dpr); c.height = Math.floor(vp.height * dpr); c.style.width = vp.width + 'px'; c.style.height = vp.height + 'px';
    const tl = document.createElement('div'); tl.className = 'textLayer';
    const hl = document.createElement('div'); hl.className = 'hlLayer';
    pg.d.prepend(c, hl, tl);
    await page.render({ canvasContext: c.getContext('2d'), viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null }).promise.catch(() => {});
    try { tl.style.setProperty('--scale-factor', vp.scale); await new P.TextLayer({ textContentSource: page.streamTextContent(), container: tl, viewport: vp }).render(); } catch { /* scanned page: no text */ }
    paintHl(n);
  }
  function paintHl(n) {
    const pg = pages[n - 1]; const layer = pg?.d.querySelector('.hlLayer'); if (!layer) return;
    layer.replaceChildren();
    for (const h of hls().filter((x) => x.p === n)) for (const [x, y, w, hh] of h.r) {
      const m = document.createElement('i'); m.dataset.h = h.id; m.title = h.t;
      Object.assign(m.style, { left: x * 100 + '%', top: y * 100 + '%', width: w * 100 + '%', height: hh * 100 + '%', background: COLORS[h.c]?.[1] || COLORS.y[1] });
      layer.append(m);
    }
  }
  const repaintAll = () => { for (let n = 1; n <= pages.length; n++) paintHl(n); $('#hlc', el).textContent = hls().length; if (ui.split && ui.pane === 'hl') pane(); };

  // ---- making a highlight from the selected text
  let selPage = null; let selRects = null; let selText = '';
  function onSel() {
    const s = document.getSelection(); if (!s || s.isCollapsed || !s.rangeCount) { pop.hidden = true; return; }
    const r = s.getRangeAt(0); const pd = r.commonAncestorContainer.parentElement?.closest?.('.rpage') || (r.commonAncestorContainer.closest?.('.rpage'));
    if (!pd || !pagesEl.contains(pd)) { pop.hidden = true; return; }
    const box = pd.getBoundingClientRect(); const rs = [...r.getClientRects()].filter((q) => q.width > 1 && q.height > 1).slice(0, 40);
    if (!rs.length) { pop.hidden = true; return; }
    selPage = +pd.dataset.p; selText = clean(s.toString()).slice(0, 600);
    selRects = rs.map((q) => [(q.left - box.left) / box.width, (q.top - box.top) / box.height, q.width / box.width, q.height / box.height].map((v) => Math.round(v * 10000) / 10000));
    const last = rs[rs.length - 1]; const root = el.querySelector('.reader').getBoundingClientRect();
    pop.style.left = Math.max(8, Math.min(root.width - 190, last.right - root.left - 90)) + 'px'; pop.style.top = (last.bottom - root.top + 8) + 'px'; pop.hidden = false;
  }
  const selHandler = () => setTimeout(onSel, 10);
  pagesEl.addEventListener('mouseup', selHandler); pagesEl.addEventListener('touchend', selHandler); pagesEl.addEventListener('keyup', selHandler);
  on(el, 'click', '[data-hc]', (e, t) => {
    if (!selRects) return; ui.color = t.dataset.hc; saveUI();
    setHls([...hls(), { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), p: selPage, t: selText, r: selRects, c: t.dataset.hc, at: Date.now() }]);
    document.getSelection()?.removeAllRanges(); pop.hidden = true; selRects = null; repaintAll(); toast('Highlighted');
  });
  on(el, 'click', '.hlLayer i', async (e, t) => {
    const h = hls().find((x) => x.id === t.dataset.h); if (!h) return;
    if (await confirmBox('Remove this highlight?', `“${h.t.slice(0, 160)}”`, { ok: 'Remove', danger: true })) { setHls(hls().filter((x) => x.id !== h.id)); repaintAll(); }
  });

  // ---- find in the file
  async function allText() {
    if (texts) return texts; texts = [];
    for (let n = 1; n <= doc.numPages; n++) { const tc = await (await doc.getPage(n)).getTextContent(); texts.push(clean(tc.items.map((x) => x.str).join(' '))); }
    return texts;
  }
  const goPage = (n) => { const d = $('#rp-' + n, el); if (d) { d.scrollIntoView({ block: 'start' }); d.classList.add('flash'); setTimeout(() => d.classList.remove('flash'), 1200); } };
  let ft = null;
  on(el, 'input', '#rq', (e) => { clearTimeout(ft); ft = setTimeout(async () => {
    const q = e.target.value.trim().toLowerCase(); const box = $('#rres', el);
    if (q.length < 2) { mount(box, ''); $('#rfn', el).textContent = ''; return; }
    const T = await allText(); const hits = [];
    T.forEach((t, i) => { const k = t.toLowerCase().indexOf(q); if (k >= 0) hits.push({ p: i + 1, s: t.slice(Math.max(0, k - 50), k + q.length + 70), n: t.toLowerCase().split(q).length - 1 }); });
    $('#rfn', el).textContent = hits.length ? `on ${hits.length} page${hits.length > 1 ? 's' : ''}` : 'not found (a scanned page has no text)';
    mount(box, html`${hits.slice(0, 60).map((h) => html`<button class="rhit" data-go="${h.p}"><b>Page ${h.p}</b>${h.n > 1 ? ` · ${h.n}×` : ''}<br><span class="small">…${h.s}…</span></button>`)}`);
  }, 200); });
  on(el, 'click', '[data-go]', (e, t) => goPage(+t.dataset.go));
  on(el, 'click', '[data-find]', (e, t) => { const fb = el.querySelector('.rfind'); fb.hidden = !fb.hidden; t.setAttribute('aria-pressed', !fb.hidden); if (!fb.hidden) $('#rq', el).focus(); });

  // ---- split view: lecture notes, my highlights, or my notes beside the pages
  async function pane() {
    const pn = $('#rpane', el); if (!ui.split) { pn.replaceChildren(); return; }
    const lec = (f.lec || '').split(',')[0].trim();
    const tabs = [['notes', 'My notes'], ['hl', 'Highlights'], ...(lec ? [['lec', 'Lecture notes']] : [])];
    if (!tabs.some((x) => x[0] === ui.pane)) ui.pane = 'notes';
    mount(pn, html`<div class="seg" role="group" style="margin-bottom:10px">${tabs.map(([k, t]) => html`<button data-pane="${k}" aria-pressed="${ui.pane === k}">${t}</button>`)}</div><div id="pbody"></div>`);
    const pb = $('#pbody', pn);
    if (ui.pane === 'notes') {
      const cur = store.getMap('hl', bid)['n:' + id]?.t || '';
      mount(pb, html`<textarea id="rnote" rows="16" style="width:100%" placeholder="Type notes while you read. Saved on this device and synced to your account.">${cur}</textarea><p class="small muted">Saved as you type.</p>`);
    } else if (ui.pane === 'hl') {
      const H = [...hls()].sort((a, b2) => a.p - b2.p || a.at - b2.at);
      mount(pb, H.length ? html`<div class="stack">${H.map((h) => html`<button class="rhit" data-go="${h.p}" style="border-inline-start:6px solid ${COLORS[h.c]?.[1]}"><b>Page ${h.p}</b><br><span class="small">${h.t}</span></button>`)}</div>` : html`<p class="muted small">Select text on a page, then pick a colour to highlight it.</p>`);
    } else {
      const box = document.createElement('div'); pb.replaceChildren(box);
      (await import('./lectures.js')).render(box, [lec], { view: 'lecture' }).catch(() => mount(box, html`<p class="muted">No notes for this lecture yet.</p>`));
    }
  }
  let nt = null;
  on(el, 'input', '#rnote', (e) => { clearTimeout(nt); nt = setTimeout(() => store.setIn('hl', bid, 'n:' + id, { t: e.target.value.slice(0, 20000), at: Date.now(), f: f.name }), 400); });
  on(el, 'click', '[data-pane]', (e, t) => { ui.pane = t.dataset.pane; saveUI(); pane(); });
  on(el, 'click', '[data-hlist]', () => { ui.split = true; ui.pane = 'hl'; saveUI(); el.querySelector('.reader').classList.add('split'); el.querySelector('[data-split]').setAttribute('aria-pressed', 'true'); pane(); relayout(); });
  on(el, 'click', '[data-split]', (e, t) => { ui.split = !ui.split; saveUI(); t.setAttribute('aria-pressed', ui.split); el.querySelector('.reader').classList.toggle('split', ui.split); pane(); relayout(); });
  on(el, 'click', '[data-night]', (e, t) => { ui.night = !ui.night; saveUI(); t.setAttribute('aria-pressed', ui.night); el.querySelector('.reader').classList.toggle('night', ui.night); });
  on(el, 'click', '[data-z]', (e, t) => { ui.zoom = Math.max(0.5, Math.min(3, ui.zoom * (+t.dataset.z > 0 ? 1.2 : 1 / 1.2))); saveUI(); relayout(); });
  let lt = null; const relayout = () => { clearTimeout(lt); lt = setTimeout(async () => { const top = currentPage(); await layout(); goPageQuiet(top); }, 120); };
  // the page under the reader bar: goPage puts a page just below it, so the page counted must start there too
  const currentPage = () => { const y = Math.max(el.querySelector('.rbar').getBoundingClientRect().bottom + 60, pagesEl.getBoundingClientRect().top); for (const p of pages) { const r = p.d.getBoundingClientRect(); if (r.bottom > y) return +p.d.dataset.p; } return pages.length || 1; };
  const goPageQuiet = (n) => $('#rp-' + n, el)?.scrollIntoView({ block: 'start' });

  // ---- the page number is also a box: type a page to go there. Where you were is kept for next time.
  const goBox = $('#rgo', el); let seenAt = 0; let kt = null;
  const keep = () => { clearTimeout(kt); kt = null; if (!seenAt) return; const m = store.get('ui:readAt', {}); if (seenAt > 1) m[id] = { p: seenAt, at: Date.now() }; else delete m[id]; const ks = Object.keys(m); if (ks.length > 60) { ks.sort((x, y) => m[x].at - m[y].at); delete m[ks[0]]; } store.set('ui:readAt', m); };
  const jump = () => { const n = Math.max(1, Math.min(doc.numPages, Math.round(+goBox.value) || 1)); goBox.value = n; goPage(n); };
  goBox.addEventListener('focus', () => goBox.select()); goBox.addEventListener('change', jump);
  goBox.addEventListener('keydown', (e) => { if (e.key === 'Enter') { jump(); goBox.blur(); } });
  on(el, 'click', '[data-dl]', async (e, t) => {
    if (t.disabled) return; t.disabled = true;
    try {
      const file = iosApp() ? await shareable(f) : null;
      if (file) await navigator.share({ files: [file] }).catch((x) => { if (x?.name !== 'AbortError') throw x; });
      else download(new Blob([await fetchPlain(f.id, { gz: !!f.gz })], { type: 'application/pdf' }), saveName(f));
    } catch { toast('Could not download the file. Check your connection and try again.', 4000); }
    t.disabled = false;
  });
  await layout(); pane();
  if (want > 1) setTimeout(() => { goPageQuiet(want); if (!rest?.[1]) toast(`Back at page ${Math.min(want, doc.numPages)}, where you left off`); }, 50);
  const onScroll = () => { const n = currentPage(); if (document.activeElement !== goBox) goBox.value = n; seenAt = n; if (!kt) kt = setTimeout(keep, 800); };
  window.addEventListener('scroll', onScroll, { passive: true });
  return () => { window.removeEventListener('scroll', onScroll); keep(); io?.disconnect(); doc?.destroy(); };
}
