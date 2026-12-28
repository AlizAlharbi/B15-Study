// Search everything in the block from one box: lectures, the text inside every slide, past questions, study notes,
// files, photos, OSCE and your own notes.
import * as D from '../data.js';
import * as store from '../store.js';
import { html, mount, icon, on, raw, esc, $, fmtDay, fmtSize, debounce } from '../ui.js';
import { block, questions, tierOf, qFoot, reportMistake } from './common.js';
import { allNotes } from './mynotes.js';
import { preview } from './files.js';
import { openViewer } from './viewer.js';
import * as S from '../slides.js';

const KINDS = [['all', 'Everything'], ['lec', 'Lectures'], ['slide', 'Inside the slides'], ['q', 'Past questions'], ['note', 'Study notes'], ['file', 'Files'], ['photo', 'Photos'], ['prac', 'PBL, OSCE & CRE'], ['mine', 'My notes']];
const FIRST = 6; // results shown per group before "Show all"
const plain = (s) => String(s ?? '').replace(/\*\*/g, '');
const norm = (s) => plain(s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');

/** Escaped text with the searched words marked. */
function mark(text, words) {
  const t = plain(text); if (!words.length) return raw(esc(t));
  const re = new RegExp('(' + words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'gi');
  return raw(t.split(re).map((p, i) => (i % 2 ? `<mark>${esc(p)}</mark>` : esc(p))).join(''));
}
/** A short piece of a long text around the first searched word. */
function snippet(text, words, len = 170) {
  const t = plain(text); const low = t.toLowerCase();
  let at = -1; for (const w of words) { const k = low.indexOf(w); if (k >= 0 && (at < 0 || k < at)) at = k; }
  if (t.length <= len) return t;
  const a = Math.max(0, (at < 0 ? 0 : at) - 50);
  return (a ? '…' : '') + t.slice(a, a + len).trim() + (a + len < t.length ? '…' : '');
}

async function buildIndex(bid) {
  const [b, qs, notes, slides, atlas, osce, cre, pbl] = await Promise.all([block(), questions(), D.data('notes'), D.data('ospe_slides'), D.data('atlas'), D.data('osce'), D.data('cre_q'), D.data('pbl')]);
  const items = [];
  const add = (kind, title, text, extra) => items.push({ kind, title, text: text || '', hay: norm(title + ' ' + (text || '')), th: norm(title), ...extra });
  const lecTitle = new Map(b.lectures.map((l) => [l.code, l.title]));
  for (const l of b.lectures.filter((x) => x.date)) add('lec', `${l.code} · ${l.title}`, [l.who, l.bankTitle !== l.title ? l.bankTitle : ''].filter(Boolean).join(' · '), { href: `#/lecture/${encodeURIComponent(l.code)}`, sub: [l.who, fmtDay(l.date), `Week ${l.week}`].filter(Boolean).join(' · ') });
  const qnt = store.qnotes(bid);
  for (const q of qs) add('q', q.stem, [...q.ch.map((c) => c[1]), q.why, q.lecture, q.papers.join(' '), qnt[q.id] || ''].join(' '), { q, rank: q.n, mine: qnt[q.id] || '' });
  for (const d of await S.decks(bid).catch(() => [])) for (let p = 0; p < d.pages.length; p++) if (d.pages[p].length > 3) add('slide', `${d.lec ? d.lec + ' · ' : ''}${d.title} · slide ${p + 1}`, d.pages[p].replace(/\n/g, ' · '), { fid: d.f.id, page: p + 1, ocr: d.ocr.has(p + 1), full: d.pages[p], sub: `${d.cat}${d.ocr.has(p + 1) ? ' · text read from a picture, may have small errors' : ''}`, rank: -p / 1000 });
  for (const [code, n] of Object.entries(notes || {})) for (const s of n.slides) add('note', `${code} · slide ${s.s} · ${plain(s.t)}`, [...s.b, s.one, s.hack, s.clin, ...(s.table ? [s.table[0].join(' '), ...s.table[1].map((r) => r.join(' '))] : []), ...s.self.flat()].filter(Boolean).join(' · '), { href: `#/lecture/${encodeURIComponent(code)}`, sub: lecTitle.get(code) || '' });
  const twins = D.marginTwins(bid); // a lecture is listed once: its slides file, not the margins copy as well
  for (const f of D.files()) if (!twins.has(f.id)) add('file', f.lec && f.note ? f.note : f.name.replace(/\.[^.]+$/, '').replace(/_/g, ' '), `${f.name} ${f.cat}`, { f, sub: `${f.cat.replace(/_/g, ' ')} · ${fmtSize(f.size)}${f.pages ? ` · ${f.pages} pages` : ''}` });
  for (const t of slides?.gallery || []) for (const it of t.items) add('photo', it.cap, t.title, { img: it.img, sub: t.title });
  for (const a of atlas || []) add('photo', `${a.region} · ${a.view}`, `model ${a.model} ${a.part} ${a.title || ''} lab atlas`, { img: a.img, thumb: 't_' + a.img, sub: `${a.title || `Lab model ${a.model}`} · atlas` });
  for (const x of osce || []) for (const sec of x.sections) for (const it of sec.items) if (it.l === 0 || it.t.length > 24) add('prac', `${x.name} examination`, `${sec.h} · ${it.t}`, { href: '#/osce', sub: 'OSCE trainer' });
  for (const c of pbl || []) if (c.title) add('prac', `PBL case ${c.n} · ${c.title}`, [...c.frame.map((x) => x.t), ...c.objectives.map((o) => [o.t, ...o.more].join(' '))].join(' · '), { href: `#/pbl/${c.n}`, sub: `PBL · week ${c.week} · ${c.objectives.length} objectives` });
  for (const s of cre?.stations || []) add('prac', s.title.split(':')[0], [s.case, ...s.qs.map((q) => q.stem)].join(' · '), { href: '#/cre', sub: 'CRE station · ' + (s.batches || []).join(', ') });
  for (const n of allNotes(bid)) add('mine', `${n.lec} · ${lecTitle.get(n.lec) || n.title || ''}`, n.text, { href: `#/lecture/${encodeURIComponent(n.lec)}`, sub: [...n.tags, fmtDay(n.date)].join(' · ') });
  return items;
}

export async function render(el, params) {
  const bid = D.currentBlockId(); const short = D.blockMeta().short;
  let query = params[0] || store.get('search:last', ''); let kind = 'all'; const open = new Set(); let items = null;
  mount(el, html`<header class="phead"><h1>Search</h1><p class="muted">One box for everything in ${short}: lectures, the words inside every slide, past questions and their explanations, study notes, files, photos, OSCE steps and your own notes.</p></header>
    <label class="search big">${icon('search')}<input type="search" id="sq" placeholder="Try: carpal tunnel, gout, axillary nerve, Dr. Bader…" aria-label="Search everything" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search"></label>
    <div class="chips" id="sk" role="group" aria-label="Show" style="margin-top:14px"></div>
    <div id="sr" aria-live="polite"></div>`);
  const inp = $('#sq', el); inp.value = query; const out = $('#sr', el);
  if (!matchMedia('(pointer: coarse)').matches || !query) inp.focus({ preventScroll: true });

  const row = (it, words) => {
    if (it.kind === 'q') {
      const q = it.q; const [t, c] = tierOf(q.n);
      return html`<details class="card sres"><summary><span class="pill block">${q.lec}</span> <span class="pill ${c}">${t}</span> ${mark(q.stem, words)}</summary>
        <div style="margin-top:10px">${q.ch.map((c2) => html`<div class="${c2[0] === q.key[0] && !q.short ? 'pill ok' : ''}" style="margin:4px 0;${c2[0] === q.key[0] && !q.short ? 'display:block;border-radius:10px;padding:8px 10px' : 'padding:2px 10px'}"><b>${c2[0]}.</b> ${mark(c2[1], words)}</div>`)}
        ${q.short ? html`<p><b>Answer:</b> ${q.key}</p>` : ''}<p class="small"><b>Why:</b> ${mark(q.why || '—', words)}</p>${it.mine ? html`<div class="mynote small"><b>My note:</b> ${mark(it.mine, words)}</div>` : ''}<p class="muted small">${q.lecture} · ${q.papers.join(' · ')}</p>
        <a class="btn sm" href="#/practice/${encodeURIComponent(q.lec)}">${icon('quiz')} Practise this lecture</a>${qFoot(q)}</div></details>`;
    }
    const body = html`<span class="sres-t"><b>${mark(it.title, words)}</b>${it.text && it.kind !== 'file' && it.kind !== 'lec' ? html`<span class="small">${mark(snippet(it.text, words), words)}</span>` : ''}${it.sub ? html`<small class="muted">${it.sub}</small>` : ''}</span>`;
    if (it.kind === 'slide') return html`<button class="sres row-btn" data-slide="${it.fid}" data-page="${it.page}"><span class="sres-i">${icon('present')}</span>${body}</button>`;
    if (it.kind === 'file') return html`<button class="sres row-btn" data-file="${it.f.id}"><span class="sres-i">${icon('folder')}</span>${body}</button>`;
    if (it.kind === 'photo') return html`<button class="sres row-btn" data-photo="${it.img}" data-cap="${it.title}"><span class="sres-ph"><img data-img="${it.thumb || it.img}" alt=""></span>${body}</button>`;
    return html`<a class="sres row-btn" href="${it.href}"><span class="sres-i">${icon(it.kind === 'lec' ? 'book' : it.kind === 'prac' ? 'steth' : 'note')}</span>${body}</a>`;
  };

  function draw() {
    const words = norm(query).split(/\s+/).filter((w) => w.length > 1 || /\d/.test(w)).slice(0, 8);
    if (!items) return mount(out, html`<div class="empty"><div class="ph" style="height:120px;border-radius:16px"></div></div>`);
    if (!words.length) {
      mount($('#sk', el), '');
      return mount(out, html`<div class="empty"><h3>Type at least two letters</h3><p>Search looks through ${items.length.toLocaleString('en-GB')} things in ${short}. Use more than one word to narrow it down, for example “median nerve injury”.</p></div>`);
    }
    const hits = items.filter((it) => words.every((w) => it.hay.includes(w)));
    const score = (it) => (words.every((w) => it.th.includes(w)) ? 1000 : 0) + (it.rank || 0);
    const by = new Map(KINDS.slice(1).map(([k]) => [k, []])); for (const h of hits) by.get(h.kind).push(h);
    for (const l of by.values()) l.sort((a, b) => score(b) - score(a));
    mount($('#sk', el), html`${KINDS.map(([k, t]) => { const n = k === 'all' ? hits.length : by.get(k).length; return html`<button class="chip" data-kind="${k}" aria-pressed="${kind === k}" ${n || k === 'all' ? '' : 'disabled'}>${t} <span class="muted small">${n}</span></button>`; })}`);
    if (!hits.length) return mount(out, html`<div class="empty"><h3>Nothing found for “${query}”</h3><p>Check the spelling, or try fewer or different words (for example the structure’s name instead of the whole question).</p></div>`);
    const groups = KINDS.slice(1).filter(([k]) => (kind === 'all' || kind === k) && by.get(k).length);
    mount(out, html`${groups.map(([k, t]) => { const l = by.get(k); const all = open.has(k) || kind === k; const show = all ? l.slice(0, 200) : l.slice(0, FIRST);
      return html`<section class="section" style="margin-top:28px"><div class="spread"><h2 style="margin:0">${t} <span class="count-pill">${l.length}</span></h2>${l.length > FIRST && kind === 'all' ? html`<button class="btn ghost sm" data-more="${k}">${all ? 'Show fewer' : `Show all ${l.length}`}</button>` : ''}</div>
        <div class="stack" style="gap:8px;margin-top:12px">${show.map((it) => row(it, words))}</div>${all && l.length > 200 ? html`<p class="muted small">Showing the first 200. Add a word to narrow it down.</p>` : ''}</section>`; })}`);
    D.hydrate(out);
  }
  const run = debounce(() => { store.set('search:last', query.slice(0, 80)); history.replaceState(null, '', '#/search' + (query.trim() ? '/' + encodeURIComponent(query.trim()) : '')); draw(); }, 160);
  inp.addEventListener('input', () => { query = inp.value; open.clear(); run(); });
  on(el, 'click', '[data-report]', (e, t) => { const it = items?.find((x) => x.kind === 'q' && x.q.id === t.dataset.report); if (it) reportMistake(it.q); });
  on(el, 'click', '[data-kind]', (e, t) => { kind = t.dataset.kind; draw(); });
  on(el, 'click', '[data-more]', (e, t) => { const k = t.dataset.more; open.has(k) ? open.delete(k) : open.add(k); draw(); });
  on(el, 'click', '[data-slide]', (e, t) => { const f = D.files().find((x) => x.id === t.dataset.slide); const it = items?.find((x) => x.kind === 'slide' && x.fid === t.dataset.slide && x.page === +t.dataset.page); if (f) preview(f, null, { page: +t.dataset.page, text: it?.full || '', ocr: !!it?.ocr }); });
  on(el, 'click', '[data-file]', (e, t) => { const f = D.files().find((x) => x.id === t.dataset.file); if (f) preview(f); });
  on(el, 'click', '[data-photo]', (e, t) => openViewer([{ src: () => D.imgURL(t.dataset.photo), cap: t.dataset.cap, alt: t.dataset.cap }], { title: t.dataset.cap }));
  draw();
  items = await buildIndex(bid);
  draw();
}
