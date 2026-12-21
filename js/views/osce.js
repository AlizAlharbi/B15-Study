// OSCE trainer: animated walkthrough, recall mode, a timed 5-minute station with a checklist, and an order-the-steps game.
// Plus the guide (osce_guide.json, from build/osce_guide.py): the standard all eight examinations share, each one's own
// standard, a "Why?" for every step and corrections to the student-made checklist, each cited to a CDS slide.
import * as D from '../data.js';
import * as store from '../store.js';
import { html, mount, icon, on, fmtTime, shuffle, pct, toast, $, $$ } from '../ui.js';
import { foldSections } from '../fold.js';
import { block } from './common.js';
import { deckFor, isClinical } from './cds.js';
import { openViewer } from './viewer.js';

const sid = (s) => `${s.t}|${s.sub[0] || ''}`.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 60);
const PHASES = ['Prepare', 'Look', 'Feel', 'Move', 'Special tests', 'Neurovascular', 'Finish'];
function phaseOf(h) {
  const s = h.toLowerCase();
  if (s.includes('introduction') || s.includes('preparation')) return 0;
  if (s.includes('look')) return 1; if (s.includes('feel')) return 2; if (s.includes('move')) return 3;
  if (s.includes('neurovascular')) return 5;
  return 4;
}
// Short animated clips (our own, made for this site) of the movements and special tests, matched to steps by text
let CLIPS = [];
let GUIDE = null; // osce_guide.json
const clipRe = (c) => (c._re ||= new RegExp(c.match));
const rx = (r) => new RegExp(r, 'i');
const gx = (ex) => GUIDE?.exams?.[ex.name] || {};
// a label glued to the end of a line ("... the subscapularis. Subscapularis:") that names what comes next
const GLUED = /^(.*?[.)])\s+([A-Z][^.:]{2,60}):\s*$/;
const HEADING = /^(special tests|neurovascular examination|tendon examination)$/i;
const cache = new Map();
// The checklist as steps. Cleans what the document conversion left: labels glued to lines, label-only lines
// ("Supraspinatus:"), "Joint above and below" stuck to the last line, MRC grades written as steps, a heading split in two.
function steps(ex) {
  if (cache.has(ex)) return cache.get(ex);
  const G = gx(ex); const labels = G.labels || {}; const lab = (t) => labels[t] || t;
  const out = []; let cur = null; let ph = 0;
  for (const sec of ex.sections) {
    if (/summary|checklist for/i.test(sec.h)) continue;
    if (/^[a-z]/.test(sec.h) && cur) { // a heading that is really the end of the line above
      if (cur.sub.length) cur.sub[cur.sub.length - 1] += ' ' + sec.h; else cur.t += ' ' + sec.h;
      for (const it of sec.items) cur.sub.push(it.t);
      continue;
    }
    ph = phaseOf(sec.h); let grp = null; cur = null; let pre = '';
    sec.items.forEach((it, k) => {
      let t = it.t; let jab = null; let glued = null;
      const j = t.match(/\s+(Joint above and below:.*)$/); if (j) { jab = j[1]; t = t.slice(0, j.index); }
      const g = t.match(GLUED); if (g) { t = g[1]; glued = g[2]; }
      const kids = (sec.items[k + 1]?.l || 0) > 0;
      const isSub = it.l > 0 || (cur && /^Grade [0-5]\b/.test(t));
      if (!isSub && !kids && t.length < 60 && (t.endsWith(':') || HEADING.test(t))) {
        const n = t.replace(/:\s*$/, '').trim();
        if (/neurovascular/i.test(n)) { ph = 5; grp = null; } else if (/^special tests/i.test(n)) grp = null; else grp = lab(n);
        return;
      }
      if (!isSub || !cur) {
        if (t.endsWith(':')) grp = null;
        cur = { ph, sec: sec.h, grp, t, sub: [], links: [...(it.links || [])] }; out.push(cur); pre = '';
        if (glued && kids) pre = glued + ': '; else if (glued) grp = lab(glued);
      } else { cur.sub.push(pre + t); cur.links.push(...(it.links || [])); pre = glued ? glued + ': ' : ''; }
      if (jab) { out.push({ ph: 6, sec: 'Finish', grp: null, t: jab, sub: [], links: [] }); cur = null; }
    });
  }
  for (const s of out) {
    // corrections from the CDS slides, shown with what the checklist said
    for (const f of G.fixes || []) {
      if (!rx(f.at).test(s.t)) continue;
      let hit = false;
      if (s.t.includes(f.find)) { s.t = s.t.replace(f.find, f.to); hit = true; }
      else { const i = s.sub.findIndex((u) => u.includes(f.find)); if (i >= 0) { s.sub[i] = s.sub[i].replace(f.find, f.to); hit = true; } }
      if (hit) (s.fix ||= []).push(f);
    }
    const w = (G.steps || []).find((x) => rx(x[0]).test(s.t)) || (GUIDE?.commonSteps || []).find((x) => rx(x[0]).test(s.t));
    if (w) s.why = { t: w[1], src: w[2] };
  }
  for (const c of CLIPS) {
    if (c.exam !== ex.name) continue;
    const s = out.find((x) => clipRe(c).test(x.t)) || out.find((x) => x.sub.some((u) => clipRe(c).test(u))) || out.find((x) => x.grp && clipRe(c).test(x.grp));
    if (s) (s.clips ||= []).push(c);
  }
  cache.set(ex, out);
  return out;
}
// Sources: "<Exam>:<slide>" (that examination's CDS deck), "Intro:<slide>", "BB:<section>" (block book), "web:<label>|<url>"
let DECKS = [];
const deckOf = (key) => (key === 'Intro' ? DECKS.find((d) => isClinical(d) && /introduction/i.test(d.title)) : deckFor(DECKS, key));
function srcHTML(list, here) {
  if (!list?.length) return '';
  const groups = []; const other = [];
  for (const x of list) {
    const web = x.match(/^web:(.*?)\|(https:\/\/[^\s]+)$/); if (web) { other.push(html`<a href="${web[2]}" target="_blank" rel="noopener noreferrer">${web[1]} ↗</a>`); continue; }
    const bb = x.match(/^BB:(.+)$/); if (bb) { other.push(html`<span>Block book §${bb[1]}</span>`); continue; }
    const m = x.match(/^(.+):(\d+)$/); if (!m) continue;
    let g = groups.find((y) => y.k === m[1]); if (!g) groups.push(g = { k: m[1], n: [] }); if (!g.n.includes(+m[2])) g.n.push(+m[2]);
  }
  const name = (k) => (k === 'Intro' ? 'Intro to MSK exam CDS' : k === here ? 'CDS' : `${k} CDS`);
  for (const g of groups) g.n.sort((a, b) => a - b);
  return html`<span class="osce-srcs small">${icon('present')} ${groups.map((g) => html`<span>${name(g.k)} slide${g.n.length > 1 ? 's' : ''} ${g.n.map((n) => deckOf(g.k) ? html`<button class="osce-src" data-src="${g.k}:${n}" aria-label="Open ${name(g.k)} slide ${n}">${n}</button>` : html`<b>${n}</b>`)}</span>`)}${other}</span>`;
}
function openSrc(key) {
  const m = key.match(/^(.+):(\d+)$/); const d = m && deckOf(m[1]); if (!d) return;
  const k = Math.max(0, d.pages.findIndex((p) => p.p === +m[2]));
  openViewer(d.pages.map((p) => ({ src: () => D.imgURL(p.img), cap: `${d.title} · slide ${p.p}` })), { start: k, title: m[1] === 'Intro' ? 'Introduction to the MSK examination' : `${m[1]} examination (CDS)` });
}
const whyHTML = (s, ex, open) => (s.why ? html`<details class="osce-why"${open ? ' open' : ''}><summary>${icon('info')} Why this step</summary><p>${s.why.t}</p>${srcHTML(s.why.src, ex)}</details>` : '');
const fixHTML = (s, ex) => (s.fix || []).map((f) => html`<details class="osce-fix"><summary><span class="pill">Corrected</span> from the CDS slides</summary><p class="small"><b>Checklist said:</b> ${f.find}<br><b>Why:</b> ${f.why}</p>${srcHTML(f.src, ex)}</details>`);
const clipsOf = (ex) => steps(ex).flatMap((s) => s.clips || []);
const clipFig = (c) => html`<figure class="osce-clip" data-fig="${c.id}"><img data-img="${c.img}" width="480" height="360" alt="Animated clip: ${c.title}. ${c.sub}"><figcaption><span><b>${c.title}</b> <span class="muted">· ${c.sub}</span></span><button class="btn sm osce-zoom" data-zoom aria-label="View ${c.title} bigger">${icon('zoom')} Bigger</button></figcaption></figure>`;
const clipBtns = (s) => (s.clips || []).map((c) => html`<button class="btn sm osce-cbtn" data-clip="${c.id}" aria-expanded="false">${icon('play')} ${s.clips.length > 1 ? c.title : 'Watch the clip'}</button>`);
const summary = (ex) => { const G = gx(ex); if (G.summary) return { items: G.summary.map((t) => ({ t })), why: G.summaryWhy, src: G.summarySrc }; return ex.sections.find((s) => /summary|checklist for/i.test(s.h)); };
const safeLink = (u) => /^https:\/\/(www\.)?(youtube\.com|youtu\.be)\//.test(u) ? u : null;

// Full-screen view of a clip: tap the clip (or its zoom button); tap anywhere or press Esc to close
function zoomClip(fig) {
  const img = fig.querySelector('img'); if (!img?.src) return;
  const back = document.activeElement; const c = clipById0(fig.dataset.fig);
  const box = document.createElement('div'); box.className = 'clipbox'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', img.alt);
  box.innerHTML = html`<button class="btn sm clipbox-x" aria-label="Close">${icon('x')} Close</button><img src="${img.src}" alt="${img.alt}">${c ? html`<p><b>${c.title}</b> · ${c.sub}<span class="clipbox-turn"><br>Turn your phone sideways to see it full size</span></p>` : ''}`.s;
  const close = () => { box.remove(); document.removeEventListener('keydown', key, true); back?.focus?.(); };
  const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
  box.addEventListener('click', close); document.addEventListener('keydown', key, true);
  document.body.append(box); box.querySelector('.clipbox-x').focus();
}
const clipById0 = (id) => CLIPS.find((c) => c.id === id);

export async function render(el, params = []) {
  const [b, exams, past, clips, gdata] = await Promise.all([block(), D.data('osce'), D.data('past').catch(() => null), D.data('osce_clips').catch(() => null), D.data('osce_guide').catch(() => null)]);
  CLIPS = Array.isArray(clips) ? clips : []; GUIDE = gdata?.exams ? gdata : null; DECKS = past?.slides || []; cache.clear();
  const clipById = (id) => CLIPS.find((c) => c.id === id);
  const cdsOf = (x) => deckFor(past?.slides || [], x.name);
  const bid = b.block.id; let timer = null; let auto = null;
  const stop = () => { clearInterval(timer); clearInterval(auto); clearTimeout(auto); };

  let circ = null; // a mock circuit: three random examinations back to back, 5 minutes each
  function home() {
    stop(); circ = null;
    const hist = store.get(`osce:${bid}`, {});
    mount(el, html`<h1>OSCE trainer</h1><p class="muted">Eight examinations from the batch’s OSCE checklists (student-made, built on the CDS sessions — the CDS slides are in <a href="#/cds">Clinical skills slides</a>). The real station is <b>5 minutes</b> (block book §3.2).</p>
      <div class="grid wide section">${exams.map((x, k) => { const h = hist[x.name]; return html`<article class="card"><h3>${icon('steth')} ${x.name} examination</h3><p class="muted small">${steps(x).length} steps · Look → Feel → Move → special tests${clipsOf(x).length ? ` · ${clipsOf(x).length} clips` : ''}</p>${h ? html`<p class="small">${h.best ? html`Best station score: <b>${h.best}%</b>` : ''}</p>${missOf(x).length ? html`<p><button class="btn sm" data-m="missed:${k}">${icon('refresh')} ${missOf(x).length} missed step${missOf(x).length === 1 ? '' : 's'}</button></p>` : ''}` : ''}
        ${GUIDE && gx(x).about ? html`<p class="small" style="margin:6px 0 10px">${gx(x).position || ''}</p>` : ''}
        <div class="row">${GUIDE && gx(x).about ? html`<button class="btn sm" data-m="guide:${k}">${icon('book')} Guide</button>` : ''}<button class="btn sm primary" data-m="learn:${k}">${icon('play')} Learn</button><button class="btn sm" data-m="recall:${k}">${icon('eye')} Recall</button><button class="btn sm" data-m="station:${k}">${icon('clock')} 5-min station</button><button class="btn sm" data-m="order:${k}">${icon('shuffle')} Order it</button>${clipsOf(x).length ? html`<button class="btn sm" data-m="gallery:${k}">${icon('play')} Clips</button>` : ''}${cdsOf(x) ? html`<a class="btn sm" href="#/cds/${encodeURIComponent(cdsOf(x).title)}">${icon('present')} CDS slides</a>` : ''}</div></article>`; })}</div>
      <h2 class="section">All eight together</h2>
      ${GUIDE ? html`<article class="card osce-std"><div><h2 style="margin:0">${icon('layers')} The standard: what all 8 share</h2><p class="muted small" style="margin:6px 0 0">One frame for every examination (prepare, look, feel, move, power, special tests, neurovascular, finish), the patterns several examinations share, and a side-by-side table. Every point is linked to its CDS slide.</p></div><button class="btn primary" data-std>${icon('book')} Open the standard</button></article>` : ''}
      <article class="card osce-std"><div><h2 style="margin:0">${icon('target')} Special tests only</h2><p class="muted small" style="margin:6px 0 0">Every special test of the eight examinations in one place (${allTests().length}): how to do it, what a positive test means, its clip and its CDS slide. Filter by examination, search, or quiz yourself.</p></div><button class="btn primary" data-tests>${icon('target')} Open special tests</button></article>
      <article class="card osce-circ"><div><h2 style="margin:0">${icon('clock')} Mock OSCE circuit</h2><p class="muted small" style="margin:6px 0 0">Three examinations picked at random, 5 minutes each, one after the other, like the exam's manned stations (block book: at least 3 manned stations, 5 minutes each). You see your total at the end.</p></div><button class="btn primary" data-circ>${icon('play')} Start the circuit</button></article>`);
  }
  const head = (x, mode) => html`<p><button class="btn ghost sm" data-home>${icon('left')} All examinations</button></p><div class="spread"><h1 style="margin:0">${x.name} examination</h1><span class="pill block">${circ && /station|Result/.test(mode) ? `Circuit · station ${circ.i + 1} of ${circ.ks.length}` : mode}</span></div>`;
  const phaseBar = (p) => html`<div class="phase osce-phase" style="margin:14px 0">${PHASES.map((n, i) => html`<div class="${i === p ? 'on' : ''}">${n}</div>`)}</div>`;
  // open = show the step's clips playing; otherwise a button per clip (none on a step still hidden in Recall)
  // why: 'open' = shown open, true = folded, false = left out
  const stepHTML = (s, i, cls = '', open = false, ex = '', why = true) => html`<div class="osce-step ${cls}" data-i="${i}" style="animation-delay:${Math.min(i, 8) * 40}ms"><span class="n">${i + 1}</span><div class="txt">${s.grp ? html`<span class="osce-grp">${s.grp}</span>` : ''}<b>${s.t}</b>${s.sub.length ? html`<ul class="small" style="margin:6px 0 0;padding-inline-start:18px">${s.sub.map((x) => html`<li>${x}</li>`)}</ul>` : ''}${s.links.map(safeLink).filter(Boolean).slice(0, 2).map((u) => html` <a class="small" href="${u}" target="_blank" rel="noopener noreferrer">Watch the technique ↗</a>`)}${!/hidden-text/.test(cls) ? html`${fixHTML(s, ex)}${why ? whyHTML(s, ex, why === 'open') : ''}` : ''}${s.clips && !/hidden-text/.test(cls) ? (open ? html`<div class="osce-clips">${s.clips.map(clipFig)}</div>` : html`<div class="row osce-cbtns">${clipBtns(s)}</div>`) : ''}</div><span class="muted small">${PHASES[s.ph] || s.sec}</span></div>`;
  const summaryHTML = (x) => { const sm = summary(x); return sm ? html`<section class="card section"><h2>Summary checklist</h2><ol>${sm.items.map((i) => html`<li>${i.t}</li>`)}</ol>${sm.why ? html`<p class="small muted"><span class="pill">Corrected</span> ${sm.why}</p>${srcHTML(sm.src, x.name)}` : ''}</section>` : ''; };
  // The standard: the frame every examination follows, what several share, and a side-by-side table
  function standard() {
    const C = GUIDE.common; const short = (t) => t.replace(/\s*\(.*$/, '').replace(/[:.].*$/, '').replace(/’/g, "'").trim();
    const testsOf = (x) => steps(x).filter((s) => s.ph === 4).map((s) => (/^Step \d/.test(s.t) && s.grp ? s.grp : /^Assess tendons/i.test(s.t) ? 'Tendon tests' : short(s.t))).filter((t, i, a) => t && a.indexOf(t) === i);
    const jab = (x) => (steps(x).find((s) => s.ph === 6)?.t || '').replace(/^Joint above and below:\s*(Assess|Evaluate)?\s*(the)?\s*/i, '').replace(/\s*for referred.*$/i, '');
    mount(el, html`<p><button class="btn ghost sm" data-home>${icon('left')} All examinations</button></p><h1>${C.title}</h1><p class="muted" style="max-width:70ch">${C.intro}</p>
      <article class="card section"><h2 style="margin-top:0">${icon('clock')} The exam itself</h2><p>${C.format.text}</p>${srcHTML(C.format.src)}</article>
      <h2 class="section">The frame of every examination</h2><p class="muted small">Tap a slide number to see the CDS slide it comes from.</p>
      <div class="osce-frame">${C.frame.map((f, i) => html`<article class="card"><p class="eyebrow">${i + 1} · ${f.k}</p><ul>${f.do.map((d) => html`<li>${d}</li>`)}</ul><p class="small muted">${f.why}</p>${srcHTML(f.src)}</article>`)}</div>
      <h2 class="section">What the examinations share</h2><p class="muted small">Learn a pattern once and you know it in every examination that uses it.</p>
      <div class="osce-pats">${C.patterns.map((p) => html`<article class="card"><h3 style="margin-top:0">${p.t}</h3><p class="row" style="gap:6px">${p.ex.map((n) => { const k = exams.findIndex((x) => x.name === n); return html`<button class="btn sm" data-m="guide:${k}">${n}</button>`; })}</p><p class="small">${p.text}</p>${srcHTML(p.src)}</article>`)}</div>
      <h2 class="section">Side by side</h2><p class="muted small">Position, special tests and the joints to examine next, taken from each checklist and its CDS slides.</p>
      <div class="tablewrap osce-cmp"><table><thead><tr><th>Examination</th><th>Position and exposure</th><th>Special tests</th><th>Joint above and below</th></tr></thead><tbody>${exams.map((x, k) => html`<tr><th><button class="btn sm" data-m="guide:${k}">${x.name}</button></th><td>${gx(x).position || ''}</td><td>${testsOf(x).join(' · ')}</td><td>${jab(x)}</td></tr>`)}</tbody></table></div>
      <h2 class="section">Normal ranges to quote</h2>
      <div class="osce-pats">${exams.filter((x) => gx(x).normals?.length).map((x) => html`<article class="card"><h3 style="margin-top:0">${x.name}</h3><table class="osce-norm"><tbody>${gx(x).normals.map((n) => html`<tr><td>${n[0]}</td><td><b>${n[1]}</b></td></tr>`)}</tbody></table>${srcHTML([...new Set(gx(x).normals.map((n) => n[2]))], '')}</article>`)}</div>
      <p class="muted small section">Built from the CDS session slides and the block book. The college's own mark sheet is not published, so this is the standard the CDS slides teach, not an official scoring key.</p>`);
  }
  // Special tests only: every special test of the eight examinations in one place, with a filter, a search and a quiz
  const allTests = () => exams.flatMap((x) => steps(x).map((s, i) => ({ s, i, x })).filter((o) => o.s.ph === 4));
  const testName = (s) => (/^Step \d/.test(s.t) && s.grp ? s.grp : s.t.replace(/:.*$/, '').replace(/\s*\([^)]*\)\s*$/, '').trim());
  let tf = 'all'; let tq = '';
  function tests() {
    stop(); const all = allTests();
    const pool = () => all.filter((o) => (tf === 'all' || o.x.name === tf) && (!tq || [o.s.t, ...o.s.sub, o.s.grp || '', o.s.why?.t || ''].join(' ').toLowerCase().includes(tq)));
    const listHTML = () => { const L = pool(); return html`${exams.map((x) => [x, L.filter((o) => o.x === x)]).filter(([, a]) => a.length).map(([x, a]) => html`<section class="section" data-fold="${x.name}"><h2>${x.name} <span class="count-pill">${a.length}</span></h2><div class="stack">${a.map((o, j) => stepHTML(o.s, j, '', false, x.name, true))}</div></section>`)}${L.length ? '' : html`<p class="muted section">No special test matches.</p>`}`; };
    const qbtn = () => html`${icon('play')} Quiz me (${pool().length})`;
    mount(el, html`<p><button class="btn ghost sm" data-home>${icon('left')} All examinations</button></p><h1>Special tests</h1>
      <p class="muted" style="max-width:70ch">All ${all.length} special tests of the eight OSCE examinations: how to do each one, what a positive test means, its clip, and the CDS slide it comes from. Corrections to the batch checklist are marked.</p>
      <div class="osce-tbar card"><div class="row" style="gap:6px">${['all', ...exams.map((x) => x.name)].map((n) => html`<button class="btn sm${tf === n ? ' primary' : ''}" data-tf="${n}" aria-pressed="${tf === n}">${n === 'all' ? `All (${all.length})` : `${n} (${all.filter((o) => o.x.name === n).length})`}</button>`)}</div>
        <div class="row" style="margin-top:10px"><input type="search" class="input" data-tq placeholder="Find a test: drawer, Tinel, meniscus, nerve…" value="${tq}" aria-label="Find a special test" style="flex:1;min-width:200px"><button class="btn primary" data-quiz>${qbtn()}</button></div></div>
      <div class="osce-tlist">${listHTML()}</div>`);
    const foldT = () => { const box = el.querySelector('.osce-tlist'); box.classList.toggle('fold-all', !!tq || tf !== 'all'); foldSections(box, { key: 'osce-tests' }); }; foldT();
    D.hydrate(el);
    const relist = () => { const box = el.querySelector('.osce-tlist'); mount(box, listHTML()); foldT(); D.hydrate(box); const q = el.querySelector('[data-quiz]'); if (q) q.innerHTML = qbtn().s; };
    el.oninput = (e) => { if (e.target.matches('[data-tq]')) { tq = e.target.value.trim().toLowerCase(); relist(); } };
    el.onclick = (e) => {
      const f = e.target.closest('[data-tf]'); if (f) { tf = f.dataset.tf; for (const b of el.querySelectorAll('[data-tf]')) { const on2 = b.dataset.tf === tf; b.classList.toggle('primary', on2); b.setAttribute('aria-pressed', on2); } relist(); }
      if (e.target.closest('[data-quiz]')) { const p = pool(); if (p.length) { el.onclick = el.oninput = null; tquiz(p); window.scrollTo({ top: 0 }); } }
    };
  }
  // Quiz: the test's name, say how to do it and what positive means, reveal, mark yourself
  function tquiz(pool) {
    const q = shuffle(pool.slice()); let i = 0; const res = [];
    function draw() {
      if (i >= q.length) {
        const got = res.filter(Boolean).length;
        store.update(`osce:${bid}`, {}, (m) => { const h = m['Special tests'] || { best: 0 }; h.best = Math.max(h.best, pct(got, q.length)); h.last = pct(got, q.length); m['Special tests'] = h; });
        mount(el, html`<p><button class="btn ghost sm" data-tests>${icon('left')} Special tests</button></p><h1>Special tests quiz</h1><div class="card" style="text-align:center"><div class="ring" style="--p:${pct(got, q.length)};margin:10px auto"><div>${pct(got, q.length)}%</div></div><p>You knew <b>${got}</b> of ${q.length} tests.</p><div class="row" style="justify-content:center"><button class="btn primary" data-qagain>${icon('refresh')} Again</button><button class="btn" data-tests>All special tests</button></div></div>
          ${got < q.length ? html`<h2 class="section">Tests to go over</h2><div class="stack">${q.map((o, j) => (res[j] ? '' : html`<p class="small muted" style="margin:10px 0 -4px">${o.x.name}</p>${stepHTML(o.s, j, 'miss', false, o.x.name, 'open')}`))}</div>` : ''}`);
        D.hydrate(el); return;
      }
      const o = q[i];
      mount(el, html`<p><button class="btn ghost sm" data-tests>${icon('left')} Special tests</button></p><div class="spread"><h1 style="margin:0">Special tests quiz</h1><span class="pill block">${i + 1} of ${q.length}</span></div>
        <article class="card section osce-qcard"><p class="eyebrow">${o.x.name} examination${o.s.grp ? ` · ${o.s.grp}` : ''}</p><h2 style="margin:4px 0 8px">${testName(o.s)}</h2><p class="muted" style="margin:0">Say how you do it and what a positive test means, then reveal.</p></article>
        <div class="osce-qans"></div><div class="row" style="margin-top:14px" data-qrow><button class="btn primary" data-qrev>${icon('eye')} Reveal</button></div>`);
    }
    draw();
    el.onclick = (e) => {
      if (e.target.closest('[data-qrev]')) { const box = el.querySelector('.osce-qans'); mount(box, stepHTML(q[i].s, i, '', true, q[i].x.name, 'open')); D.hydrate(box); el.querySelector('[data-qrow]').innerHTML = html`<button class="btn primary" data-qr="1">${icon('check')} I knew it</button><button class="btn" data-qr="0">I didn't</button>`.s; }
      const r = e.target.closest('[data-qr]'); if (r) { res[i] = r.dataset.qr === '1'; i++; draw(); window.scrollTo({ top: 0 }); }
      if (e.target.closest('[data-qagain]')) { i = 0; res.length = 0; q.splice(0, q.length, ...shuffle(q.slice())); draw(); }
    };
  }
  // Guide: one examination explained: what it is, how it is marked, normal values, traps, corrections, shared patterns, every step with its reason
  function guide(k) {
    const x = exams[k]; const G = gx(x); const st = steps(x); const fixes = st.flatMap((s) => (s.fix || []).map((f) => ({ f, s })));
    const pats = (GUIDE.common.patterns || []).filter((p) => p.ex.includes(x.name));
    mount(el, html`${head(x, 'Guide')}
      <article class="card section"><h2 style="margin-top:0">What this station is</h2><p>${G.about}</p>${srcHTML(G.aboutSrc, x.name)}<p style="margin-bottom:0"><b>Position:</b> ${G.position}</p>${srcHTML(G.positionSrc, x.name)}</article>
      <div class="osce-two section">
        <article class="card"><h2 style="margin-top:0">What the examiner looks for</h2><ol class="osce-marks">${(G.marks || []).map((m) => html`<li><b>${m[0]}.</b> ${m[1]} ${srcHTML(m[2], x.name)}</li>`)}</ol></article>
        <article class="card"><h2 style="margin-top:0">Normal values</h2><table class="osce-norm"><tbody>${(G.normals || []).map((n) => html`<tr><td>${n[0]}</td><td><b>${n[1]}</b></td></tr>`)}</tbody></table>${srcHTML([...new Set((G.normals || []).map((n) => n[2]))], x.name)}
          <h2>Traps</h2><ul class="osce-marks">${(G.pitfalls || []).map((p) => html`<li>${p[0]} ${srcHTML(p[1], x.name)}</li>`)}</ul></article>
      </div>
      ${pats.length ? html`<h2 class="section">Shared with other examinations</h2><div class="osce-pats">${pats.map((p) => html`<article class="card"><h3 style="margin-top:0">${p.t}</h3><p class="row" style="gap:6px">${p.ex.filter((n) => n !== x.name).map((n) => html`<button class="btn sm" data-m="guide:${exams.findIndex((y) => y.name === n)}">${n}</button>`)}</p><p class="small">${p.text}</p>${srcHTML(p.src, x.name)}</article>`)}</div>` : ''}
      ${fixes.length || G.summaryWhy ? html`<h2 class="section">Corrections to the batch checklist</h2><p class="muted small">The checklist is student-made. Where it disagrees with the CDS slides, the trainer now shows the slide version and marks the step "Corrected".</p><div class="stack">${fixes.map(({ f, s }) => html`<div class="card osce-fixcard"><p class="small" style="margin:0"><b>Step ${st.indexOf(s) + 1}.</b> <s>${f.find}</s> → <b>${f.to}</b></p><p class="small muted" style="margin:6px 0 0">${f.why}</p>${srcHTML(f.src, x.name)}</div>`)}${G.summaryWhy ? html`<div class="card osce-fixcard"><p class="small" style="margin:0"><b>Summary checklist.</b> ${G.summaryWhy}</p>${srcHTML(G.summarySrc, x.name)}</div>` : ''}</div>` : ''}
      <h2 class="section">Every step, with the reason</h2>
      <div class="stack">${st.map((s, i) => stepHTML(s, i, '', false, x.name, 'open'))}</div>
      ${summaryHTML(x)}
      <div class="row section"><button class="btn primary" data-m="learn:${k}">${icon('play')} Learn it step by step</button><button class="btn" data-m="station:${k}">${icon('clock')} 5-minute station</button>${cdsOf(x) ? html`<a class="btn" href="#/cds/${encodeURIComponent(cdsOf(x).title)}">${icon('present')} All the CDS slides</a>` : ''}</div>`);
    D.hydrate(el);
  }
  // Clips: every clip of one examination, in exam order
  function gallery(k) {
    const x = exams[k]; const st = steps(x);
    mount(el, html`${head(x, 'Clips')}<p class="muted">Short looping clips of each movement and special test, in the order of the checklist.</p>
      <div class="osce-gal section">${st.flatMap((s, i) => (s.clips || []).map((c) => html`<article class="card osce-gcard">${clipFig(c)}<p class="small muted" style="margin:8px 0 0">Step ${i + 1}: ${s.t.length > 140 ? s.t.slice(0, 140) + '…' : s.t}</p></article>`))}</div>
      <p class="muted small section">Clips made for this site from the CDS sessions' steps. A drawn model, not a real patient: follow your CDS tutor for hand placement.</p>
      <div class="row"><button class="btn primary" data-m="learn:${k}">${icon('play')} Learn the steps</button></div>`);
    D.hydrate(el);
  }

  // Learn: steps appear one by one (auto-play or tap)
  function learn(k) {
    const x = exams[k]; const st = steps(x); let n = 1; let playing = false;
    function draw() {
      mount(el, html`${head(x, 'Learn')}${phaseBar(st[Math.min(n, st.length) - 1].ph)}
        <div class="stack" style="margin-top:14px">${st.slice(0, n).map((s, i) => stepHTML(s, i, i === n - 1 ? '' : 'done', i === n - 1, x.name, i === n - 1 ? 'open' : true))}</div>
        ${n >= st.length ? summaryHTML(x) : ''}
        <div class="qbar osce-bar"><button class="btn" data-play>${playing ? icon('pause') : icon('play')} ${playing ? 'Pause' : 'Auto-play'}</button><button class="btn" data-all2 ${n >= st.length ? 'disabled' : ''}>Show all</button><span class="muted small">${n}/${st.length}</span>${n >= st.length ? html`<button class="btn primary" data-m="recall:${k}">Now recall it ${icon('right')}</button>` : html`<button class="btn primary" data-step>Next ${icon('right')}</button>`}</div>`);
      D.hydrate(el);
      if (n > 1) $$('.osce-step', el).at(-1)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    // auto-play: 3.5 s a step, longer when the step has clips so they play through once
    const wait = () => Math.max(3500, (st[n - 1]?.clips || []).reduce((a, c) => a + (c.dur || 4) * 1000, 0) + 1500);
    const tick = () => { clearTimeout(auto); auto = setTimeout(() => { next(); if (playing) tick(); }, wait()); };
    const next = () => { if (n < st.length) { n++; draw(); } else { playing = false; clearTimeout(auto); draw(); } };
    draw();
    el.onclick = (e) => {
      if (e.target.closest('[data-step]')) next();
      if (e.target.closest('[data-all2]')) { n = st.length; playing = false; clearTimeout(auto); draw(); }
      if (e.target.closest('[data-play]')) { playing = !playing; clearTimeout(auto); if (playing) tick(); draw(); }
    };
  }
  // Recall: blurred steps; say it, then reveal and mark
  const missOf = (x) => { const m = store.get(`osce:${bid}`, {})[x.name]?.miss; return Array.isArray(m) ? steps(x).map((s, i) => i).filter((i) => m.includes(sid(steps(x)[i]))) : []; };
  // the steps missed last time, kept by their text so a new checklist cannot point at the wrong step
  const saveMiss = (x, judged) => store.update(`osce:${bid}`, {}, (m) => { const h = m[x.name] || { best: 0 }; const all = steps(x); const old = new Set(h.miss || []); for (const [i, ok] of judged) { const id = sid(all[i]); if (ok) old.delete(id); else old.add(id); } h.miss = [...old]; m[x.name] = h; });
  function recall(k, only = null) {
    const x = exams[k]; const all = steps(x); const ix = only || all.map((s, i) => i); const st = ix.map((i) => all[i]); let i = 0; const res = [];
    function draw() {
      if (i >= st.length) {
        const got = res.filter(Boolean).length; saveMiss(x, st.map((s, j) => [ix[j], res[j]])); const left = missOf(x).length;
        mount(el, html`${head(x, 'Recall')}<div class="card" style="text-align:center"><div class="ring" style="--p:${pct(got, st.length)};margin:10px auto"><div>${pct(got, st.length)}%</div></div><p>You recalled <b>${got}</b> of ${st.length} steps.</p><div class="row" style="justify-content:center">${left ? html`<button class="btn primary" data-m="missed:${k}">${icon('refresh')} Only the ${left} missed</button>` : ''}<button class="btn ${left ? '' : 'primary'}" data-m="recall:${k}">All steps again</button><button class="btn" data-m="station:${k}">${icon('clock')} 5-min station</button></div></div>
          ${got < st.length ? html`<h2 class="section">Steps you missed</h2><div class="stack">${st.map((s, j) => (res[j] ? '' : stepHTML(s, ix[j], 'miss', false, x.name)))}</div>` : html`<p class="section muted">Nothing missed. Try the 5-minute station next.</p>`}`);
        window.scrollTo({ top: 0 }); return;
      }
      mount(el, html`${head(x, only ? 'Missed steps' : 'Recall')}${phaseBar(st[i].ph)}<p class="muted small" style="margin:0 0 10px">Say the next step out loud, then reveal it and be honest.</p>
        <div class="stack">${only ? '' : st.slice(Math.max(0, i - 1), i).map((s) => stepHTML(s, i - 1, res[i - 1] ? 'done' : 'miss', false, x.name, false))}${stepHTML(st[i], ix[i], 'hidden-text', false, x.name)}</div>
        <div class="qbar osce-bar"><span class="muted small">${i + 1}/${st.length}</span><button class="btn primary" data-rev>${icon('eye')} Reveal</button></div>`);
    }
    draw();
    el.onclick = (e) => {
      if (e.target.closest('[data-rev]')) {
        const hid = el.querySelector('.hidden-text'); if (hid) { hid.outerHTML = stepHTML(st[i], i, '', false, x.name, 'open').s; D.hydrate(el); }
        e.target.closest('.osce-bar').innerHTML = html`<span class="muted small">${i + 1}/${st.length}</span><button class="btn" data-r="0">${icon('x')} I missed it</button><button class="btn primary" data-r="1">${icon('check')} I said it</button>`.s;
      }
      const r = e.target.closest('[data-r]'); if (r) { res[i] = r.dataset.r === '1'; i++; draw(); if (i < st.length) window.scrollTo({ top: 0 }); }
    };
  }
  // Station: 5-minute timer, tick each step as you do it (like the examiner's sheet)
  function station(k) {
    const x = exams[k]; const st = steps(x); const done = new Set(); let left = 300; let started = false;
    function draw() {
      mount(el, html`${head(x, '5-minute station')}
        <p class="muted" style="margin:10px 0">Do each step on a friend (or say it), then tap it here. The examiner ticks the same kind of list.</p>
        <div class="simbar"><button class="btn primary sm" data-go2>${started ? icon('pause') : icon('play')} ${started ? 'Pause' : left < 300 ? 'Resume' : 'Start'}</button><div class="simclock" id="sbox"><span class="timer" id="sclock" role="timer">${fmtTime(left)}</span><span class="trk"><i style="width:${left / 3}%"></i></span></div><b class="small" id="scount">${done.size}/${st.length}</b><button class="btn sm" data-end>Finish</button></div>
        <div class="stack osce-ticks">${st.map((s, i) => html`${i === 0 || st[i - 1].ph !== s.ph ? html`<p class="eyebrow osce-ph">${PHASES[s.ph]}</p>` : ''}<button class="osce-step ${done.has(i) ? 'done' : ''}" data-tick="${i}" style="text-align:start;font:inherit;color:inherit;cursor:pointer;width:100%" aria-pressed="${done.has(i)}"><span class="n">${done.has(i) ? '✓' : i + 1}</span><span class="txt">${s.grp ? html`<span class="osce-grp">${s.grp}</span>` : ''}<b>${s.t}</b></span></button>`)}</div>`);
    }
    function end() {
      clearInterval(timer); const p = pct(done.size, st.length);
      store.update(`osce:${bid}`, {}, (m) => { const h = m[x.name] || { best: 0 }; h.best = Math.max(h.best, p); h.last = p; m[x.name] = h; });
      saveMiss(x, st.map((s, i) => [i, done.has(i)]));
      store.addResult(bid, { id: store.uid(), at: Date.now(), title: `OSCE · ${x.name}`, mode: 'osce', n: st.length, right: done.size, secs: 300 - left, byLec: [] });
      if (circ) circ.res[circ.i] = { name: x.name, p, n: done.size, of: st.length };
      const last = circ && circ.i >= circ.ks.length - 1; const tot = last ? Math.round(circ.res.reduce((a, r) => a + r.p, 0) / circ.res.length) : 0;
      mount(el, html`${head(x, 'Result')}${last ? html`<section class="card section osce-sum"><h2 style="margin:0 0 10px">Circuit done · ${tot}% overall</h2><div class="stack">${circ.res.map((r) => html`<div class="spread"><span>${r.name} examination</span><b>${r.n}/${r.of} · ${r.p}%</b></div>`)}</div></section>` : ''}<div class="card" style="text-align:center"><div class="ring" style="--p:${p};margin:10px auto"><div>${p}%</div></div><p>${done.size} of ${st.length} steps in ${fmtTime(300 - left)}.</p><div class="row" style="justify-content:center">${circ && !last ? html`<button class="btn primary" data-cnext>${icon('right')} Next station: ${exams[circ.ks[circ.i + 1]].name}</button>` : html`<button class="btn primary" data-m="station:${k}">Try again</button>${done.size < st.length ? html`<button class="btn" data-m="missed:${k}">${icon('eye')} Recall the ${st.length - done.size} missed</button>` : ''}`}<button class="btn" data-m="learn:${k}">Learn it</button>${last ? html`<button class="btn" data-circ>${icon('refresh')} New circuit</button>` : ''}</div></div>
        ${done.size < st.length ? html`<h2 class="section">Missed steps</h2><p class="muted small">Open "Why this step" to see what each one is for.</p><div class="stack">${st.map((s, i) => (done.has(i) ? '' : stepHTML(s, i, 'miss', false, x.name)))}</div>` : ''}`); window.scrollTo({ top: 0 });
    }
    draw();
    el.onclick = (e) => {
      const t = e.target.closest('[data-tick]'); if (t) { const i = +t.dataset.tick; done.has(i) ? done.delete(i) : done.add(i); t.classList.toggle('done'); t.setAttribute('aria-pressed', done.has(i)); t.querySelector('.n').textContent = done.has(i) ? '✓' : i + 1; const c = $('#scount', el); if (c) c.textContent = `${done.size}/${st.length}`; }
      if (e.target.closest('[data-go2]')) {
        started = !started; clearInterval(timer);
        if (started) timer = setInterval(() => { left--; const c = $('#sclock', el); if (c) { c.textContent = fmtTime(left); const b2 = $('#sbox', el); b2.classList.toggle('low', left <= 30); b2.querySelector('i').style.width = left / 3 + '%'; } if (left <= 0) { toast('Time! The examiner says “thank you”.'); end(); } }, 1000);
        const btn = e.target.closest('[data-go2]'); btn.innerHTML = html`${started ? icon('pause') : icon('play')} ${started ? 'Pause' : 'Resume'}`.s;
      }
      if (e.target.closest('[data-end]')) end();
    };
  }
  // Order it: put the shuffled steps (of one phase at a time) back in order
  function order(k) {
    const x = exams[k]; const st = steps(x).filter((s) => s.ph >= 1 && s.ph <= 3);
    let list = shuffle(st.map((s, i) => ({ ...s, i }))); let checked = false;
    function draw() {
      mount(el, html`${head(x, 'Order it')}<p class="muted">Put the Look → Feel → Move steps in exam order. Use the arrows (or drag on a computer), then check.</p>
        <ol class="stack osce-ord" style="list-style:none;padding:0">${list.map((s, j) => html`<li class="osce-step ${checked ? (s.i === j ? 'done' : 'miss') : ''}" draggable="true" data-j="${j}"><span class="n">${j + 1}</span><span class="txt"><b>${s.t}</b>${checked && s.i !== j ? html`<br><span class="small muted">should be #${s.i + 1}</span>` : ''}</span><span class="row" style="gap:4px"><button class="btn sm icon-btn" data-up="${j}" aria-label="Move up">↑</button><button class="btn sm icon-btn" data-dn="${j}" aria-label="Move down">↓</button></span></li>`)}</ol>
        <div class="row end"><button class="btn" data-m="order:${k}">${icon('shuffle')} Reshuffle</button><button class="btn primary" data-chk>${icon('check')} Check order</button></div>`);
    }
    draw(); let drag = null;
    el.onclick = (e) => {
      const u = e.target.closest('[data-up]'), d = e.target.closest('[data-dn]');
      const sw = (a, b2) => { if (b2 < 0 || b2 >= list.length) return; [list[a], list[b2]] = [list[b2], list[a]]; checked = false; draw(); el.querySelector(`[data-j="${b2}"] button`)?.focus(); };
      if (u) sw(+u.dataset.up, +u.dataset.up - 1); if (d) sw(+d.dataset.dn, +d.dataset.dn + 1);
      if (e.target.closest('[data-chk]')) { checked = true; draw(); const ok = list.filter((s, j) => s.i === j).length; toast(`${ok} of ${list.length} in the right place`); }
    };
    el.ondragstart = (e) => { drag = +e.target.closest('[data-j]')?.dataset.j; };
    el.ondragover = (e) => e.preventDefault();
    el.ondrop = (e) => { e.preventDefault(); const t = e.target.closest('[data-j]'); if (t == null || drag == null) return; const [m] = list.splice(drag, 1); list.splice(+t.dataset.j, 0, m); checked = false; draw(); };
  }
  const named = exams.findIndex((x) => x.name.toLowerCase() === String(params[0] || '').toLowerCase());
  if (params[0] === 'tests') tests(); else if (named >= 0) (GUIDE && gx(exams[named]).about ? guide : learn)(named); else home();
  el.addEventListener('click', (e) => {
    const sb = e.target.closest('[data-src]'); if (sb) { e.stopPropagation(); e.preventDefault(); openSrc(sb.dataset.src); return; }
    if (e.target.closest('[data-tests]')) { circ = null; el.onclick = el.oninput = el.ondragstart = el.ondrop = el.ondragover = null; tests(); window.scrollTo({ top: 0 }); return; }
    if (e.target.closest('[data-std]') && GUIDE) { stop(); circ = null; el.onclick = el.ondragstart = el.ondrop = el.ondragover = null; standard(); window.scrollTo({ top: 0 }); return; }
    const zf = (e.target.closest('[data-zoom]') || e.target.closest('.osce-clip img'))?.closest('.osce-clip');
    if (zf) { e.stopPropagation(); zoomClip(zf); return; }
    const cb = e.target.closest('[data-clip]');
    if (cb) {
      e.stopPropagation(); const c = clipById(cb.dataset.clip); if (!c) return;
      const box = cb.closest('.txt'); const fig = box.querySelector(`[data-fig="${c.id}"]`);
      if (fig) { fig.remove(); cb.setAttribute('aria-expanded', 'false'); return; }
      cb.closest('.osce-cbtns').insertAdjacentHTML('afterend', clipFig(c).s); cb.setAttribute('aria-expanded', 'true'); D.hydrate(box); return;
    }
    if (e.target.closest('[data-circ]')) { stop(); el.onclick = null; circ = { ks: shuffle(exams.map((x, i) => i)).slice(0, 3), i: 0, res: [] }; station(circ.ks[0]); window.scrollTo({ top: 0 }); return; }
    if (e.target.closest('[data-cnext]') && circ) { stop(); el.onclick = null; circ.i++; station(circ.ks[circ.i]); window.scrollTo({ top: 0 }); return; }
    const m = e.target.closest('[data-m]'); if (m) { stop(); circ = null; el.oninput = null; el.onclick = el.ondragstart = el.ondrop = el.ondragover = null; const [mode, k] = m.dataset.m.split(':'); ({ learn, recall, station, order, gallery, guide, missed: (n) => { const l = missOf(exams[n]); recall(n, l.length ? l : null); } })[mode](+k); window.scrollTo({ top: 0 }); }
    if (e.target.closest('[data-home]')) { el.oninput = null; el.onclick = el.ondragstart = el.ondrop = el.ondragover = null; home(); }
  }, true);
  return stop;
}
