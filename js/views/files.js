// Files library: preview cards. Tapping a file opens a preview; the file is decrypted on this device,
// then Open / Download are plain links (so iPad Safari never blocks them as pop-ups).
import * as D from '../data.js';
import * as store from '../store.js';
import { blobURL, fetchPlain } from '../crypto.js';
import { makeZip } from '../zip.js';
import { html, raw, mount, icon, on, $, $$, fmtSize, toast, debounce, dialog } from '../ui.js';
import { emptyState, block, TYPE_COLOR } from './common.js';
import * as S from '../slides.js';
import { saveName, openURL, shareable, iosApp, isPdf } from '../filelink.js';
import { lfMount, lfMatch, lfOn } from '../lecfilter.js';
import { foldSections, currentWeek } from '../fold.js';

const pretty = (n) => n.replace(/\.[^.]+$/, '').replace(/_/g, ' ');
/** Files published or changed since this device last looked at the Files page. */
export function freshFiles(bid = D.currentBlockId()) {
  const since = store.seenAt(bid, D.built());
  return D.files(bid).filter((f) => (f.updated || '') > since || (f.added || '') > since).map((f) => ({ f, kind: (f.added || '') > since ? 'New' : 'Updated' }));
}

export async function render(el, params = []) {
  const bid = D.currentBlockId(); const fresh = new Map(freshFiles(bid).map((x) => [x.f.id, x.kind]));
  const blk = await block().catch(() => null); const wk = new Map((blk?.lectures || []).map((l) => [l.code, l.week]));
  const all = D.files().slice().sort((a, b) => a.order.localeCompare(b.order) || a.name.localeCompare(b.name, 'en', { numeric: true }));
  if (!all.length) return mount(el, emptyState('No files yet', 'Files for this block have not been published.'));
  const cats = [...new Map(all.map((f) => [f.order, f.cat])).entries()];
  let q = ''; let cat = params[0] === 'new' && fresh.size ? '__new' : ''; let wsel = 0; let selecting = false; const sel = new Set();
  // EBM, CDT and PPD sessions are themes across the year: they get their own group, not a week.
  const THEME = /^(EBM|CDT|PPD)\b/;
  const themeOf = (f) => (THEME.exec(f.note || '') || [])[1] || '';
  // the lecture(s) a file belongs to, for the subject / exam filter ("4.01,4.02"; theme files count as EBM/PPD/CDT)
  const lfCode = (f) => themeOf(f) || f.lec || '';
  const now = currentWeek(blk);
  const weekOf = (f) => { const w = f.week || Math.min(...(f.lec || '').split(',').map((c) => wk.get(c)).filter(Boolean)); return Number.isFinite(w) ? w : null; };
  mount(el, html`
    <header class="phead"><h1>Files</h1><p class="muted">${D.isFree() ? `${all.length} lecture and slide files. Tap one to preview it.` : `${all.length} study files: summaries, test banks, lab guides and the original papers. Tap one to preview it.`}</p></header>
    <div class="toolbar"><label class="search">${icon('search')}<input type="search" id="fq" placeholder="Search files and inside the slides" aria-label="Search files and inside the slides"></label><button class="btn" id="selbtn" aria-pressed="false">${icon('check')}<span>Select files</span></button></div>
    <div class="chips" id="cats" style="margin-top:14px"><button class="chip" aria-pressed="${!cat}" data-c="">All</button>${fresh.size ? html`<button class="chip" aria-pressed="${cat === '__new'}" data-c="__new">New since your last visit <span class="muted small">${fresh.size}</span></button>` : ''}${cats.map(([o, c]) => html`<button class="chip" aria-pressed="false" data-c="${o}">${c.replace(/_/g, ' ')}</button>`)}</div>
    <div class="chips sub" id="wks" role="group" aria-label="Week" hidden></div>
    <div id="lfbar"></div>
    <div id="list"></div>
    <div id="inslides"></div>
    <div class="zipbar" id="zipbar" hidden><span><b id="zn">0</b> selected · <span id="zs"></span></span><span class="row"><button class="btn ghost sm" id="zclear">Clear</button><button class="btn primary" id="zgo">${icon('dl')} Download as ZIP</button></span></div>`);
  const list = $('#list', el);
  const io = new IntersectionObserver((ents) => {
    for (const e of ents) {
      if (!e.isIntersecting) continue; io.unobserve(e.target);
      blobURL(e.target.dataset.t, 'image/webp', { gz: false }).then((u) => { const im = e.target; im.onload = () => { if (im.naturalWidth > im.naturalHeight) im.classList.add('land'); }; im.src = u; im.classList.remove('ph'); }).catch(() => e.target.classList.remove('ph'));
    }
  }, { rootMargin: '400px' });
  // typed words are also looked for inside the slides themselves
  let slideRun = 0; let slideHits = [];
  const cut = (t, words) => { const low = S.norm(t); let at = -1; for (const w of words) { const k = low.indexOf(w); if (k >= 0 && (at < 0 || k < at)) at = k; } const a = Math.max(0, at - 60); const flat = t.replace(/\n/g, ' · '); return (a ? '…' : '') + flat.slice(a, a + 190).trim() + (a + 190 < flat.length ? '…' : ''); };
  async function inSlides(words, nFiles) {
    const box = $('#inslides', el); const my = ++slideRun; const ws = words.map(S.norm).filter((w) => w.length > 1);
    if (!ws.length || selecting) { slideHits = []; return mount(box, ''); }
    const hits = await S.find(ws, { limit: 60 }).catch(() => []); if (my !== slideRun) return;
    slideHits = hits.filter((h) => !cat || cat === '__new' || h.deck.f.order === cat);
    if (!slideHits.length) return mount(box, '');
    if (!nFiles) mount(list, '');
    mount(box, html`<section class="section"><h2>Inside the slides <span class="count-pill">${slideHits.length}${hits.length === 60 ? '+' : ''}</span></h2>
      <div class="stack" style="gap:8px;margin-top:12px">${slideHits.map((h, i) => html`<button class="sres row-btn" data-sl="${i}"><span class="sres-i">${icon('present')}</span><span class="sres-t"><b>${h.deck.lec ? h.deck.lec + ' · ' : ''}${h.deck.title} · slide ${h.page}</b><span class="small">${cut(h.text, ws)}</span>${h.ocr ? html`<small class="muted">Text read from a picture, may have small errors</small>` : ''}</span></button>`)}</div></section>`);
  }
  const draw = () => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const inCat = all.filter((f) => !cat || (cat === '__new' ? fresh.has(f.id) : f.order === cat));
    const weeks = cat && cat !== '__new' ? [...new Set(inCat.map(weekOf).filter(Boolean))].sort((a, b) => a - b) : [];
    const wb = $('#wks', el); wb.hidden = !weeks.length; if (!weeks.includes(wsel)) wsel = 0;
    mount(wb, html`<span class="small muted">Week:</span><button class="chip" data-w="0" aria-pressed="${!wsel}">All weeks</button>${weeks.map((w) => html`<button class="chip" data-w="${w}" aria-pressed="${wsel === w}">Week ${w} <span class="muted small">${inCat.filter((f) => weekOf(f) === w).length}</span></button>`)}`);
    // a search over every category lists a lecture once: its slides file, not the margins copy as well
    const twins = words.length && !cat ? D.marginTwins(bid) : null;
    const fs = inCat.filter((f) => !twins?.has(f.id) && (!wsel || weekOf(f) === wsel) && (!blk || lfMatch(blk, lfCode(f))) && words.every((w) => (f.name + ' ' + f.cat + ' ' + (f.note || '')).toLowerCase().includes(w)));
    const groups = new Map(); for (const f of fs) (groups.get(f.order) || groups.set(f.order, []).get(f.order)).push(f);
    const card = (f) => html`<button class="fcard ${selecting ? 'selecting' : ''} ${sel.has(f.id) ? 'on' : ''}" data-f="${f.id}" ${selecting ? `aria-pressed="${sel.has(f.id)}"` : ''}>${selecting ? html`<span class="fchk" aria-hidden="true">${icon('check')}</span>` : ''}
        <span class="fprev">${fresh.has(f.id) ? html`<span class="fnew">${fresh.get(f.id)}</span>` : ''}${f.thumb ? html`<img class="ph" data-t="${f.thumb}" alt="">` : html`<span class="fext">${f.name.split('.').pop().toUpperCase()}</span>`}</span>
        <span class="fmeta">${themeOf(f) ? html`<span class="ftag" style="--c:${TYPE_COLOR[themeOf(f)]}">${themeOf(f)}</span>` : ''}<b>${themeOf(f) ? f.note.replace(THEME, '').replace(/^\s*·\s*/, '') : f.lec && f.note ? f.note : pretty(f.name)}</b>${themeOf(f) ? html`<small class="muted" title="${f.name}">${weekOf(f) ? `Week ${weekOf(f)} · ` : ''}${f.name}</small>` : f.lec && f.note ? html`<small class="muted" title="${f.name}">${f.name}</small>` : ''}<small>${f.name.split('.').pop().toUpperCase()} · ${fmtSize(f.size)}${f.pages ? ` · ${f.pages} pages` : ''}</small></span>
      </button>`;
    const body = (g) => {
      const byW = new Map(); let any = false;
      for (const f of g) { const w = weekOf(f); if (Number.isFinite(w)) any = true; const k = THEME.test(f.note || f.name) ? 98 : Number.isFinite(w) ? w : 99; (byW.get(k) || byW.set(k, []).get(k)).push(f); }
      if (!any) return html`<div class="fgrid">${g.map(card)}</div>`;
      return html`${[...byW].sort((x, y) => x[0] - y[0]).map(([w, fl]) => html`<div class="fweek" ${byW.size > 2 ? raw(`data-fold="${w}"`) : ''}><h3>${w === 99 ? 'Other' : w === 98 ? 'EBM, CDT, PPD' : 'Week ' + w} <span class="muted small">${fl.length}</span>${selecting ? html` <button class="btn ghost sm" data-sw="${fl.map((f) => f.id).join(',')}">${fl.every((f) => sel.has(f.id)) ? 'Unselect week' : 'Select week'}</button>` : ''}</h3><div class="fgrid">${fl.sort((x, y) => (w === 98 ? (weekOf(x) || 0) - (weekOf(y) || 0) : 0) || (x.lec || x.note || x.name).localeCompare(y.lec || y.note || y.name, 'en', { numeric: true })).map(card)}</div></div>`)}`;
    };
    // "All" with nothing typed is the shelf: a few of each category (this week's first), the rest behind "Show all"
    const shelf = !cat && !words.length && !selecting && !(blk && lfOn()); const N = innerWidth > 900 ? 6 : 4;
    const few = (g) => { const a = g.filter((f) => fresh.has(f.id)); const w = g.filter((f) => now && weekOf(f) === now && !a.includes(f)); return [...a, ...w, ...g.filter((f) => !a.includes(f) && !w.includes(f))].slice(0, N); };
    mount(list, fs.length ? html`${[...groups].map(([o, g]) => shelf && g.length > N + 1 ? html`<section class="section"><div class="spread"><h2>${g[0].cat.replace(/_/g, ' ')} <span class="count-pill">${g.length}</span></h2><button class="btn sm" data-more="${o}">Show all ${g.length}</button></div><div class="fgrid">${few(g).map(card)}</div></section>` : html`<section class="section"><div class="spread"><h2>${g[0].cat.replace(/_/g, ' ')} <span class="count-pill">${g.length}</span></h2>${selecting ? html`<button class="btn sm" data-sa="${g[0].order}">${g.every((f) => sel.has(f.id)) ? 'Unselect all' : 'Select all'}</button>` : ''}</div>
      ${body(g)}</section>`)}` : html`<p class="muted" style="margin-top:24px">No files match.</p>`);
    list.classList.toggle('fold-all', !!words.length || !!wsel || selecting || !!(blk && lfOn())); if (cat) foldSections(list, { key: 'files' + cat, open: now });
    $$('img[data-t]', list).forEach((i) => io.observe(i));
    inSlides(words, fs.length);
    $('#zipbar', el).hidden = !selecting || !sel.size;
    $('#zn', el).textContent = sel.size; $('#zs', el).textContent = fmtSize(all.filter((f) => sel.has(f.id)).reduce((a, f) => a + f.size, 0));
  };
  if (blk) lfMount($('#lfbar', el), blk, all.map(lfCode), () => draw(), { noun: 'file', each: true });
  draw();
  $('#fq', el).addEventListener('input', debounce((e) => { q = e.target.value; draw(); }, 150));
  on(el, 'click', '[data-sl]', (e, t) => { const h = slideHits[+t.dataset.sl]; if (h) preview(h.deck.f, null, { page: h.page, text: h.text, ocr: h.ocr }); });
  on(el, 'click', '[data-w]', (e, t) => { wsel = +t.dataset.w; draw(); });
  const pickCat = (c) => { cat = c; wsel = 0; $$('#cats .chip', el).forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.c === c))); draw(); };
  on(el, 'click', '[data-c]', (e, t) => pickCat(t.dataset.c));
  on(el, 'click', '[data-more]', (e, t) => { pickCat(t.dataset.more); $('#cats', el).scrollIntoView({ block: 'start' }); });
  on(el, 'click', '[data-f]', (e, t) => {
    if (!selecting) return preview(all.find((x) => x.id === t.dataset.f), t.querySelector('img')?.src);
    const id = t.dataset.f; if (sel.has(id)) sel.delete(id); else sel.add(id); const y = window.scrollY; draw(); window.scrollTo({ top: y });
  });
  on(el, 'click', '[data-sw]', (e, t) => { const ids = t.dataset.sw.split(','); const allOn = ids.every((i) => sel.has(i)); ids.forEach((i) => (allOn ? sel.delete(i) : sel.add(i))); const y = window.scrollY; draw(); window.scrollTo({ top: y }); });
  on(el, 'click', '[data-sa]', (e, t) => { const g = all.filter((f) => f.order === t.dataset.sa); const allOn = g.every((f) => sel.has(f.id)); g.forEach((f) => (allOn ? sel.delete(f.id) : sel.add(f.id))); const y = window.scrollY; draw(); window.scrollTo({ top: y }); });
  $('#selbtn', el).addEventListener('click', (e) => { selecting = !selecting; if (!selecting) sel.clear(); const b = e.currentTarget; b.setAttribute('aria-pressed', String(selecting)); b.querySelector('span').textContent = selecting ? 'Done selecting' : 'Select files'; const y = window.scrollY; draw(); window.scrollTo({ top: y }); });
  $('#zclear', el).addEventListener('click', () => { sel.clear(); draw(); });
  $('#zgo', el).addEventListener('click', () => zipDialog(all.filter((f) => sel.has(f.id))));
  // The "new" marks stay for this visit, then count as seen.
  return () => { io.disconnect(); if (fresh.size) store.markSeen(bid); };
}

function zipDialog(fs) {
  const total = fs.reduce((a, f) => a + f.size, 0);
  const d = dialog(html`<div class="spread"><h2 style="margin:0">Download ${fs.length} files</h2><button class="btn ghost icon-btn" data-x aria-label="Close">${icon('x')}</button></div>
    <p class="muted small" style="margin:0">${fmtSize(total)} in total. Each file is unlocked on this device, then packed into one ZIP, sorted into folders by category. Keep this window open.</p>
    ${total > 400 * 1048576 ? html`<div class="note warn small">That is a lot for a phone or iPad. If it fails, download in smaller groups.</div>` : ''}
    <div class="bar" id="zp"><i style="width:0%"></i></div><p class="small muted" id="zt" style="margin:0">Starting…</p>
    <div class="row" id="zacts"></div>`, { className: 'fdlg' });
  let stop = false; let zipUrl = null;
  d.querySelector('[data-x]').addEventListener('click', () => d.close());
  d.addEventListener('click', (e) => { if (e.target.closest('[data-rd]')) d.close(); });
  d.addEventListener('close', () => { stop = true; if (zipUrl) setTimeout(() => URL.revokeObjectURL(zipUrl), 60000); });
  const bar = d.querySelector('#zp > i'); const txt = d.querySelector('#zt');
  (async () => {
    const out = []; let done = 0;
    for (const [k, f] of fs.entries()) {
      if (stop) return;
      txt.textContent = `${k + 1} of ${fs.length}: ${f.name}`;
      const data = await fetchPlain(f.id, { gz: f.gz, onProgress: (g) => { bar.style.width = Math.min(100, Math.round(((done + g) / total) * 100)) + '%'; } });
      done += f.size; bar.style.width = Math.round((done / total) * 100) + '%';
      out.push({ name: `${f.cat.replace(/[\\/:*?"<>|]/g, '-')}/${saveName(f)}`, data });
    }
    if (stop) return;
    const url = zipUrl = URL.createObjectURL(makeZip(out));
    const name = `B15_${D.blockMeta().short}_${fs.length}_files.zip`;
    txt.textContent = 'Ready. If the download did not start, tap Save ZIP.';
    mount(d.querySelector('#zacts'), html`<a class="btn primary" href="${url}" download="${name}">${icon('dl')} Save ZIP</a>`);
    d.querySelector('#zacts a').click();
  })().catch((ex) => { if (stop) return; txt.textContent = ''; mount(d.querySelector('#zacts'), html`<span class="small" style="color:var(--bad)">Could not build the ZIP (${ex.message}). Check your connection and try again.</span>`); });
}

export function preview(f, thumbSrc, { page = null, text = '', ocr = false, unit = 'Slide' } = {}) {
  const d = dialog(html`
    <div class="spread"><h2 style="margin:0">${f.lec && f.note ? f.note : pretty(f.name)}</h2><button class="btn ghost icon-btn" data-x aria-label="Close">${icon('x')}</button></div>
    <div class="fbig">${thumbSrc ? html`<img src="${thumbSrc}" alt="First page of ${pretty(f.name)}">` : html`<span class="fext">${f.name.split('.').pop().toUpperCase()}</span>`}</div>
    <p class="small muted" style="margin:0">${f.cat.replace(/_/g, ' ')} · ${fmtSize(f.size)}${f.pages ? ` · ${f.pages} pages` : ''}</p>
    ${page && text ? html`<div class="slidetext"><b>${unit} ${page} says</b>${ocr ? html` <span class="muted small">(read from a picture, may have small errors)</span>` : ''}<div>${text}</div></div>` : ''}
    <div class="bar" id="fp"><i style="width:0%"></i></div>
    <div class="row" id="facts"><span class="small muted">Unlocking the file on your device…</span></div>`, { className: 'fdlg' });
  if (!thumbSrc && f.thumb) blobURL(f.thumb, 'image/webp', { gz: false }).then((u) => mount(d.querySelector('.fbig'), html`<img src="${u}" alt="First page of ${pretty(f.name)}">`)).catch(() => {});
  d.querySelector('[data-x]').addEventListener('click', () => d.close());
  const bar = d.querySelector('#fp > i');
  D.fileURL(f, (got, total) => { bar.style.width = (total ? Math.min(100, Math.round((got / total) * 100)) : 40) + '%'; })
    .then(async (url) => {
      const pdf = isPdf(f); const app = iosApp(); const at = await openURL(f, url); const file = app ? await shareable(f).catch(() => null) : null;
      bar.style.width = '100%'; setTimeout(() => { d.querySelector('#fp').hidden = true; }, 300);
      // in the installed app on iPhone / iPad there are no tabs: PDFs open in the reader, and saving goes through the share sheet
      mount(d.querySelector('#facts'), html`${pdf ? html`<a class="btn primary" href="#/read/${f.id}${page ? '/' + page : ''}" data-rd>${icon('pen')} Read & highlight</a>` : ''}${pdf && app ? '' : html`<a class="btn ${pdf ? '' : 'primary'}" href="${page ? `${at}#page=${page}` : at}" target="_blank" rel="noopener">${icon('eye')} ${page ? `Open at ${unit.toLowerCase()} ${page}` : 'Open'}</a>`}<a class="btn" href="${url}" download="${saveName(f)}" data-save>${icon('dl')} Download</a><p class="small muted" style="margin:0;flex-basis:100%;overflow-wrap:anywhere">Saves as <b>${saveName(f)}</b>${page && !app ? html`<br>Slide ${page} is page ${page} of this file. If it opens on the first page (iPad and iPhone do), go to page ${page}.` : ''}</p>`);
      if (file) d.querySelector('[data-save]').addEventListener('click', (e) => { e.preventDefault(); navigator.share({ files: [file] }).catch((x) => { if (x?.name !== 'AbortError') toast('Could not open the share sheet. Open the site in Safari to download this file.', 5000); }); });
    })
    .catch((ex) => { mount(d.querySelector('#facts'), html`<span class="small" style="color:var(--bad)">Could not unlock this file (${ex.message}). Check your connection and try again.</span>`); toast('File failed to load'); });
}
