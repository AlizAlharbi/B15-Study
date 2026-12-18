// Lab models in 3D (#/models): the anatomy-lab specimens (MC1 to MC13, MC9*, MC1*) rebuilt from a body scan.
// Each specimen opens on the same views as its lab photos, with a pin on every structure the photo labels.
// Data: spec.json (build/labspec, see the note at the bottom of each page for what is scanned and what is drawn).
// The labels are the labels of the lab photos; what is written about a part comes only from the lecture notes (body.info.js).
import * as D from '../data.js';
import * as store from '../store.js';
import { html, mount, icon, on, $, $$, shuffle, rich } from '../ui.js';
import { webglOK } from '../lab3d/engine.js';
import { createSpecStage, colourOf, KNAME } from '../lab3d/specstage.js';
import { INFO } from '../lab3d/body.info.js';
import { openViewer } from './viewer.js';

export const CREDIT = 'BodyParts3D, © The Database Center for Life Science, licensed under CC Attribution 4.0 International';
export const CREDIT_Z = 'Z-Anatomy, the libre 3D atlas of anatomy, CC BY-SA 4.0';
const GROUPS = [['pect', 'Front: trunk to limb'], ['back', 'Back'], ['neck', 'Neck'], ['chest', 'Chest wall'], ['cuff', 'Rotator cuff'], ['shoulder', 'Scapula to humerus'], ['arm-ant', 'Arm, anterior compartment'], ['arm-post', 'Arm, posterior compartment'],
  ['fa-ant-s', 'Forearm front: superficial'], ['fa-ant-i', 'Forearm front: intermediate'], ['fa-ant-d', 'Forearm front: deep'], ['fa-post-s', 'Forearm back: superficial'], ['fa-post-d', 'Forearm back: deep'], ['thenar', 'Thenar muscles'], ['hypo', 'Hypothenar muscles'], ['hand-deep', 'Hand: adductor, lumbricals, interossei'],
  ['abdo', 'Abdominal wall'], ['pelvis', 'Pelvic floor'], ['glut', 'Gluteal region'], ['rot', 'Short lateral rotators'], ['th-ant', 'Thigh, anterior compartment'], ['th-med', 'Thigh, medial compartment'], ['th-post', 'Thigh, posterior compartment (hamstrings)'],
  ['leg-ant', 'Leg, anterior compartment'], ['leg-lat', 'Leg, lateral compartment'], ['leg-post-s', 'Leg, posterior: superficial'], ['leg-post-d', 'Leg, posterior: deep'], ['foot-dorsum', 'Dorsum of the foot'], ['sole', 'Sole of the foot'],
  ['nerve', 'Nerves'], ['art', 'Arteries'], ['vein', 'Veins'], ['lig', 'Ligaments, capsules, fascia and membranes'], ['bones', 'Bones'], ['organ', 'Organs']];
const GNAME = Object.fromEntries(GROUPS);
const KONE = { bone: 'Bone', muscle: 'Muscle', nerve: 'Nerve', artery: 'Artery', vein: 'Vein', lig: 'Ligament or fascia', organ: 'Organ', cart: 'Cartilage' };
const SIDE = { L: 'A left specimen.', R: 'A right specimen.' };
const bid = () => D.currentBlockId();
const best = (id) => store.getMap('learn', bid())['sp:' + id]?.best ?? null;
const nPins = (s) => s.plates.reduce((a, p) => a + p.pins.length, 0);
const uniqQs = (s) => { const seen = new Map(); for (const q of s.qs || []) { const k = q.q + '|' + q.a + '|' + q.p.join(); if (seen.has(k)) seen.get(k).more.push(q); else seen.set(k, { ...q, more: [] }); } return [...seen.values()]; };
const factsOf = (p) => { const [r, id] = String(p?.i || '').split('/'); return INFO[r]?.[id] || null; };
const light = (k) => k === 'muscle' || k === 'artery' || k === 'vein';

export async function render(el, params) {
  const data = await D.data('spec');
  if (!data?.specs) { mount(el, html`<h1>Lab models in 3D</h1><p class="muted">This section is not in this block yet.</p>`); return undefined; }
  const specs = data.specs;
  if (params[0] === 'atlas') return atlasPage(el, specs, params[1], params[2]);
  const s = specs.find((x) => x.id === params[0]);
  if (!s) return hub(el, specs);
  return specPage(el, specs, s, params[1]);
}

// ---------------------------------------------------------------- hub
function hub(el, specs) {
  const regions = [...new Set(specs.map((s) => s.region))];
  const tot = { pl: specs.reduce((a, s) => a + s.plates.length, 0), pins: specs.reduce((a, s) => a + nPins(s), 0) };
  mount(el, html`<header class="phead"><h1>Lab models in 3D</h1><p class="muted" style="max-width:74ch">The ${specs.length} specimens of the anatomy lab, rebuilt in 3D. Each one opens on the same ${tot.pl} views as the lab photos, with a pin on every structure they label (${tot.pins.toLocaleString('en')} pins). Turn it, take it apart, test yourself on the pins, and see what past OSPEs asked on its structures.</p>
      <div class="row" style="margin-top:14px"><a class="btn primary" href="#/models/atlas">${icon('image')} Atlas of the models</a><a class="btn" href="#/atlas">${icon('pin')} The lab photos</a><a class="btn" href="#/3d">${icon('cube')} Other 3D models</a></div></header>
    ${regions.map((r) => html`<section class="section"><h2>${r} <span class="count-pill">${specs.filter((s) => s.region === r).length}</span></h2>
      <div class="grid m3d">${specs.filter((s) => s.region === r).map((s) => { const b = best(s.id); const q = uniqQs(s).length; return html`<a class="card link deck spc" href="#/models/${s.id}"><img data-img="t_${s.plates[0].img}" alt="" loading="lazy"><span class="deckt"><b>${s.code} · ${s.title}</b><span class="muted small">${s.teaser}</span>
        <span class="small m3d-l">${s.plates.length} lab views · ${nPins(s)} labels${q ? ` · ${q} OSPE questions` : ''}${b != null ? ` · best ${b}%` : ''}</span></span></a>`; })}</div></section>`)}
    <p class="small muted section" style="max-width:80ch">Bones, muscles, arteries and veins are real: they come from a scan of a human body (${CREDIT}), cut the way each specimen is cut. The scan lacks a few muscles and most ligaments: latissimus dorsi, the abdominal wall muscles, quadratus lumborum, the menisci, the cruciate ligaments, the pelvic ligaments and a few more come from the open atlas ${CREDIT_Z}, fitted onto the scan and marked “Z-Anatomy”. Nerves and the remaining ligaments are drawn along their course and marked “drawn”.</p>`);
  D.hydrate(el);
  return undefined;
}

// ---------------------------------------------------------------- one specimen
async function specPage(el, specs, s, start) {
  const k = specs.indexOf(s); const P = s.parts; const ids = Object.keys(P);
  const qs = uniqQs(s); const kinds = Object.keys(KNAME).filter((x) => ids.some((id) => P[id].k === x));
  const groups = GROUPS.filter(([g]) => ids.some((id) => P[id].g === g));
  const modes = [['views', 'Lab views'], ['explore', 'Explore'], ['test', 'Spot test'], ...(qs.length ? [['ospe', `Asked in OSPE (${qs.length})`]] : [])];
  let mode = modes.some((m) => m[0] === start) ? start : 'views';
  let pi = Math.max(0, s.plates.findIndex((p) => p.key === start)); let selPin = -1; let hideNames = !!store.get('ui:specHide', false); const shown = new Set();
  const off = new Set(); const removed = new Set(); let iso = null; let sel = null; let ghost = false;
  let quiz = null; let score = { r: 0, n: 0 }; let qi = 0; let showA = false;

  mount(el, html`<p><a href="#/models">${icon('left')} All lab models</a></p>
    <div><p class="deyebrow">Lab model ${s.code} · ${s.lab.map((n) => 'Lab ' + n).join(' and ')}</p><h1 style="margin:.1em 0 .2em">${s.title}</h1><p class="muted" style="margin:0;max-width:76ch">${s.teaser} ${s.both ? 'Both sides.' : SIDE[s.side]} Drag to turn, pinch or scroll to zoom, drag with two fingers to move it.</p></div>
    <div class="seg" role="group" aria-label="Mode" id="modes" style="margin-top:16px">${modes.map(([m, t]) => html`<button data-m="${m}" aria-pressed="false">${t}</button>`)}</div>
    <div class="split3d dis">
      <div><div class="three tall spec" id="stage" role="application" aria-label="3D model: ${s.title}. The lists beside and below it give the same information without the picture.">
        <div class="hint" id="hint">Loading the model…</div>
        <div class="vbtns"><button class="btn sm" data-v="0">Front</button><button class="btn sm" data-v="180">Back</button><button class="btn sm" data-v="90">Lateral</button><button class="btn sm" data-v="-90">Medial</button><button class="btn sm" data-v="top">Top</button></div>
      </div><div id="tools" style="margin-top:10px"></div></div>
      <aside class="card" id="panel" aria-live="polite"></aside>
    </div>
    <section class="section"><div class="spread"><h2 style="margin:0">Every part <span class="count-pill">${ids.length}</span></h2><label class="search" style="flex:1;max-width:340px">${icon('search')}<input type="search" id="find" placeholder="Find a muscle, nerve, artery, bone…" aria-label="Find a part"></label></div>
      <div id="list" style="margin-top:12px">${groups.map(([g, t]) => html`<div class="dgroup" data-g="${g}"><div class="dgh"><b>${t}</b><button class="btn ghost sm" data-iso="${g}" aria-pressed="false">Only these</button></div><div class="chips wrap">${ids.filter((id) => P[id].g === g).map((id) => html`<button class="chip" data-n="${id}"><i class="dot" style="background:${colourOf(P[id])}"></i>${P[id].n}</button>`)}</div></div>`)}</div>
      <p class="small muted" style="margin-top:14px;max-width:86ch">Bones, muscles, arteries and veins are real: they come from a scan of a human body (${CREDIT}); the meshes were cut the way this specimen is cut and simplified. The scan lacks a few muscles and most ligaments. The parts marked “Z-Anatomy” (latissimus dorsi, the abdominal wall muscles, quadratus lumborum, extensor digitorum brevis, the menisci, the cruciate ligaments, pelvic ligaments, the shoulder capsule and a few more) are real models from the open atlas ${CREDIT_Z}, fitted onto the scanned bones and muscles. The nerves and the remaining ligaments, retinacula and aponeuroses are drawn along their course; each of them is marked “drawn”. The 3D files of these lab models and the atlas plates made from them are shared under CC BY-SA 4.0. The pin labels are the labels written on the lab photos. What is written about a muscle comes from the lectures.</p></section>
    <div class="spread section">${k > 0 ? html`<a class="btn" href="#/models/${specs[k - 1].id}">${icon('left')} ${specs[k - 1].code}</a>` : html`<span></span>`}${k < specs.length - 1 ? html`<a class="btn" href="#/models/${specs[k + 1].id}">${specs[k + 1].code} ${icon('right')}</a>` : ''}</div>`);

  const stageEl = $('#stage', el); const panel = $('#panel', el); const hint = $('#hint', el); const tools = $('#tools', el);
  let st = null;
  if (webglOK()) { try { st = await createSpecStage(stageEl, s, { onPick: (id) => onPick(id), onPin: (i) => onPin(i) }); } catch (e) { console.warn(e); } }
  if (!stageEl.isConnected) { st?.destroy(); return undefined; } // the student left while the model was loading
  if (!st) { hint.textContent = ''; stageEl.insertAdjacentHTML('afterbegin', `<p style="color:#fff;padding:20px">${webglOK() ? 'The model could not be loaded. Check your connection and open the page again.' : '3D is not available on this browser.'} The <a href="#/models/atlas/${s.id}" style="color:#9fe">atlas plates</a> of this model work without 3D.</p>`); }
  let photos = null; D.data('atlas').then((a) => { photos = a; }).catch(() => {});

  // ---- shared pieces
  const pill = (p) => html`<span class="pill" style="background:${colourOf(p)};color:${light(p.k) ? '#fff' : '#111'}">${p.k === 'muscle' ? (GNAME[p.g] || 'Muscle') : KONE[p.k]}</span>${p.dr ? html` <span class="pill" title="Not in the scan: drawn along its course on the scanned parts">drawn</span>` : ''}${p.za ? html` <span class="pill" title="Not in the scan: a real model from the open atlas Z-Anatomy (CC BY-SA 4.0), fitted onto the scan">Z-Anatomy</span>` : ''}`;
  const factsHTML = (p) => { const f = factsOf(p); if (!f) return ''; return html`${f.rows?.length ? html`<dl style="margin:12px 0 0">${f.rows.map(([h, t]) => html`<dt class="small muted">${h}</dt><dd style="margin:0 0 8px">${rich(t)}</dd>`)}</dl>` : ''}${f.note ? html`<p class="small" style="margin:8px 0 0">${rich(f.note)}</p>` : ''}${f.lec ? html`<p class="small" style="margin:10px 0 0"><a href="#/lecture/${f.lec}${f.s ? '/' + f.s : ''}">Lecture ${f.lec}${f.s ? `, slide ${f.s}` : ''}</a></p>` : ''}`; };
  const partHTML = (id, head = 'h2') => { const p = P[id]; return html`<${head === 'h2' ? 'h2' : 'h3'} style="margin:0 0 6px">${p.n}</${head === 'h2' ? 'h2' : 'h3'}>${pill(p)}${factsHTML(p)}`; };
  const markList = () => { for (const b of $$('[data-n]', el)) b.setAttribute('aria-pressed', String(b.dataset.n === sel)); for (const b of $$('[data-iso]', el)) b.setAttribute('aria-pressed', String(b.dataset.iso === iso)); };
  function openPhoto(idx) { const a = photos?.[idx]; if (!a) return; openViewer([{ src: D.imgURL(a.img), cap: `Model ${a.model} (${a.part}) · ${a.view}`, alt: `${a.region}, ${a.view}` }], { covers: true, title: 'Lab photo' }); }

  // ---- lab views: one plate per lab photo, a numbered pin for every label on it
  const plate = () => s.plates[pi];
  function drawViews(animate = true) {
    const pl = plate(); selPin = -1; shown.clear();
    mount(tools, html`<div class="chips scroll" role="group" aria-label="Lab views">${s.plates.map((p, i) => html`<button class="chip" data-pl="${i}" aria-pressed="${i === pi}"><b>${i + 1}</b> ${p.t}</button>`)}</div>`);
    tools.querySelector('[aria-pressed="true"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    st?.show((id) => !pl.hide.includes(id)); st?.paint(() => 1); st?.plate(pl, animate);
    st?.setPins(pl.pins.map((q, i) => ({ n: i + 1, at: q[2], pids: q[4], cls: q[3] ? '' : 'deep', title: hideNames ? `Pin ${i + 1}` : q[0] })));
    hint.textContent = st ? `${pl.t} · ${pl.pins.length} pins` : ''; viewsPanel();
  }
  function viewsPanel() {
    const pl = plate(); const q = pl.pins[selPin]; const tgt = q ? [...new Set(q[4])] : [];
    mount(panel, html`<div class="spread" style="gap:8px"><h2 style="margin:0;font-size:1.05rem">${pl.t}</h2><span class="small muted">${pi + 1} / ${s.plates.length}</span></div>
      <div class="row" style="margin:10px 0;gap:6px"><button class="btn sm" data-act="names" aria-pressed="${hideNames}">${icon('eye')} ${hideNames ? 'Show names' : 'Hide names'}</button><button class="btn sm" data-act="photo">${icon('image')} Lab photo</button><a class="btn sm ghost" href="#/models/atlas/${s.id}/${pl.key}">Atlas plate</a></div>
      ${q ? html`<div class="spinfo"><p class="small muted" style="margin:0 0 4px">Pin ${selPin + 1}${q[3] ? '' : ' · deep: the parts over it are see-through'}</p><h3 style="margin:0 0 6px">${q[0]}</h3>
          ${tgt.map((id) => html`<div class="spart">${P[id].n !== q[0] ? html`<p class="small" style="margin:6px 0 4px"><b>${P[id].n}</b></p>` : ''}${pill(P[id])}${factsHTML(P[id])}</div>`)}</div>`
    : html`<p class="small muted" style="margin:0 0 8px">${hideNames ? 'Names are hidden: name each pin, then tap it to check.' : 'Tap a pin or a name. The labels are the ones written on the lab photo.'}</p>`}
      <ol class="skeys">${pl.pins.map((x, i) => html`<li><button class="skey${i === selPin ? ' sel' : ''}${hideNames && !shown.has(i) ? ' mask' : ''}" data-pin="${i}"><b>${i + 1}</b><span>${x[0]}</span>${x[3] ? '' : html`<i class="small muted">deep</i>`}</button></li>`)}</ol>
      <div class="spread" style="margin-top:12px"><button class="btn sm" data-act="prev" ${pi === 0 ? 'disabled' : ''}>${icon('left')} Previous view</button><button class="btn sm" data-act="next" ${pi === s.plates.length - 1 ? 'disabled' : ''}>Next view ${icon('right')}</button></div>`);
  }
  function onPin(i) {
    if (mode === 'ospe' || mode === 'test') return;
    if (mode !== 'views') return;
    const pl = plate(); selPin = i === selPin ? -1 : i; if (selPin >= 0) shown.add(selPin); const q = pl.pins[selPin];
    st?.paint((id, p) => (q && q[4].includes(id) ? 2 : q && !q[3] && p.k !== 'bone' ? 0 : 1));
    pl.pins.forEach((_, j) => st?.pinClass(j, 'sel', j === selPin));
    hint.textContent = q ? (hideNames && !shown.has(selPin) ? `Pin ${selPin + 1}` : q[0]) : `${pl.t} · ${pl.pins.length} pins`; viewsPanel();
    if (selPin >= 0) panel.querySelector('.spinfo')?.scrollIntoView?.({ block: 'nearest' });
  }

  // ---- explore: every part, tap to see, remove, isolate
  const vis = (id) => !off.has(P[id].k) && !removed.has(id);
  function applyExplore() {
    st?.show((id) => vis(id)); st?.paint((id, p) => (id === sel ? 2 : iso && p.g !== iso && p.k !== 'bone' ? 0 : ghost && p.k !== 'bone' ? 0 : 1));
    for (const b of $$('[data-n]', el)) b.classList.toggle('gone', !vis(b.dataset.n)); markList();
  }
  function drawExplore() {
    mount(tools, html`<div class="chips wrap" role="group" aria-label="Show or hide">${kinds.map((x) => html`<button class="chip" data-k="${x}" aria-pressed="${!off.has(x)}"><i class="dot" style="background:${colourOf({ k: x })}"></i>${KNAME[x]}</button>`)}</div>`);
    st?.setPins([]); applyExplore(); hint.textContent = st ? 'Tap a part' : ''; explorePanel();
  }
  function explorePanel() {
    if (sel && P[sel]) { const p = P[sel]; mount(panel, html`${partHTML(sel)}<div class="row" style="margin-top:14px">${p.k !== 'bone' ? html`<button class="btn primary" data-act="remove">${icon('x')} Remove</button>` : ''}<button class="btn" data-act="iso">${iso === p.g ? 'Show the rest' : 'Only its group'}</button><button class="btn ghost" data-act="close">Close</button></div>${removedHTML()}`); return; }
    mount(panel, html`<h2 style="margin-top:0">Take it apart</h2><ul class="tips"><li><b>Tap</b> any part to see its name${ids.some((id) => factsOf(P[id])) ? ' and what the lectures say about it' : ''}.</li><li><b>Remove</b> it to see what lies under it, or switch a whole layer off with the buttons under the model.</li><li>The list below finds any part: tap its name and the model turns to it.</li></ul>
      ${removed.size || iso || off.size ? html`<button class="btn" data-act="reset">${icon('refresh')} Put everything back</button>` : ''}${removedHTML()}`);
  }
  const removedHTML = () => (removed.size ? html`<div style="margin-top:14px"><p class="small muted" style="margin:0 0 6px">Removed (${removed.size})</p><div class="chips wrap">${[...removed].map((id) => html`<button class="chip" data-back="${id}">${icon('plus')} ${P[id].n}</button>`)}</div></div>` : '');
  function select(id, fly) {
    sel = id && P[id] ? id : null; ghost = !!(fly && sel && P[sel].k !== 'bone');
    if (sel) { removed.delete(sel); off.delete(P[sel].k); $(`[data-k="${P[sel].k}"]`, el)?.setAttribute('aria-pressed', 'true'); if (iso && P[sel].g !== iso && P[sel].k !== 'bone') iso = null; }
    applyExplore(); hint.textContent = sel ? P[sel].n : st ? 'Tap a part' : ''; if (sel && fly) st?.focus([sel]); explorePanel();
  }
  function onPick(id) {
    if (mode === 'views') { if (!id) return onPin(selPin); const pl = plate(); const i = pl.pins.findIndex((q) => q[1] === id); const j = i >= 0 ? i : pl.pins.findIndex((q) => q[4].includes(id)); if (j >= 0) { if (j !== selPin) onPin(j); } else hint.textContent = `${P[id].n} · not labelled on this lab photo`; return; }
    if (mode === 'explore') return select(id === sel ? null : id, false);
    if (mode === 'ospe' && id) hint.textContent = showA ? P[id].n : hint.textContent;
  }

  // ---- spot test: one pin, four names
  const pool = []; { const seen = new Set(); s.plates.forEach((pl, a) => pl.pins.forEach((q, b) => { if (!q[3]) return; pool.push({ a, b, lab: q[0], pids: q[4], k: P[q[1]]?.k }); seen.add(q[0]); })); }
  function nextQ() {
    if (score.n >= 10) return testDone();
    const used = quiz?.used || new Set(); let c = shuffle(pool.filter((x) => !used.has(x.lab)))[0] || shuffle(pool)[0]; used.add(c.lab);
    const others = shuffle(pool.filter((x) => x.lab.toLowerCase() !== c.lab.toLowerCase() && !x.pids.some((p) => c.pids.includes(p)))); const opts = [c.lab];
    for (const o of [...others.filter((x) => x.k === c.k), ...others]) { if (opts.length >= 4) break; if (!opts.some((t) => t.toLowerCase() === o.lab.toLowerCase())) opts.push(o.lab); }
    quiz = { c, opts: shuffle(opts), done: null, used }; pi = c.a; const pl = plate();
    st?.show((id) => !pl.hide.includes(id)); st?.paint(() => 1); st?.plate(pl); st?.setPins([{ n: '?', at: pl.pins[c.b][2], pids: c.pids, cls: 'ask' }]);
    hint.textContent = st ? pl.t : ''; mount(tools, html`<p class="small muted" style="margin:0">Question ${score.n + 1} of 10 · ${pl.t}</p>`); testPanel();
  }
  function testPanel() {
    const { c, opts, done } = quiz; const tgt = [...new Set(c.pids)];
    mount(panel, html`<div class="spread"><h2 style="margin:0;font-size:1.05rem">What is the pin on?</h2><span class="pill">${score.r} / ${score.n}</span></div>
      ${st ? '' : html`<p class="small muted">3D is not available here, so the pin cannot be shown.</p>`}
      <div class="sopts">${opts.map((t) => html`<button class="sopt${done ? (t === c.lab ? ' ok' : t === done ? ' bad' : '') : ''}" data-ans="${t}" ${done ? 'disabled' : ''}>${t}</button>`)}</div>
      ${done ? html`<p style="margin:12px 0 6px"><b>${done === c.lab ? 'Right.' : 'Not this one.'}</b> ${done === c.lab ? '' : html`It is <b>${c.lab}</b>.`}</p>${tgt.slice(0, 2).map((id) => html`<div class="spart">${pill(P[id])}${factsHTML(P[id])}</div>`)}<button class="btn primary" data-act="nextq" style="margin-top:12px">${score.n >= 10 ? 'See the result' : 'Next pin'} ${icon('right')}</button>` : ''}`);
  }
  function answer(t) {
    if (!quiz || quiz.done) return; quiz.done = t; score.n++; const ok = t === quiz.c.lab; if (ok) score.r++;
    st?.pinClass(0, ok ? 'ok' : 'bad', true); st?.pinClass(0, 'ask', false); st?.pinText(0, ok ? '✓' : '!'); st?.paint((id) => (quiz.c.pids.includes(id) ? 2 : 1)); hint.textContent = quiz.c.lab; testPanel();
  }
  function testDone() {
    const p0 = Math.round((100 * score.r) / score.n); const o = best(s.id); if (o == null || p0 > o) store.setIn('learn', bid(), 'sp:' + s.id, { best: p0, at: Date.now() });
    st?.setPins([]); st?.paint(() => 1); mount(tools, ''); quiz = null;
    mount(panel, html`<h2 style="margin-top:0">${score.r} of ${score.n} right</h2><p class="muted">${p0 >= 90 ? 'You know this model.' : p0 >= 60 ? 'Good. Go through the lab views you missed once more.' : 'Open Lab views, hide the names and go pin by pin, then come back.'} Best on this model: ${Math.max(p0, o ?? 0)}%.</p><div class="row"><button class="btn primary" data-act="again">${icon('refresh')} Ten more pins</button><button class="btn" data-m2="views">Lab views</button></div>`);
  }

  // ---- asked in OSPE: past questions on structures this specimen has
  function drawOspe() {
    const q = qs[qi]; showA = false; mount(tools, html`<p class="small muted" style="margin:0">Past OSPE questions on structures of this model. The pin shows where the structure is here; in the exam it was on the lab specimen or a photo of it.</p>`);
    st?.show(() => true); const landmark = !!q.at;
    st?.paint((id, p) => (q.p.includes(id) ? (landmark && p.k === 'bone' ? 1 : 2) : p.k === 'bone' ? 1 : 0));
    st?.setPins(q.at ? [{ n: 'A', at: q.at, pids: q.p, cls: 'ask' }] : []); st?.focus(q.p, q.at); hint.textContent = st ? 'The lit structure is the one asked about' : ''; ospePanel();
  }
  function ospePanel() {
    const q = qs[qi]; const src = [q, ...q.more].map((x) => `Lab ${x.lab} · ${x.src || x.st}`);
    mount(panel, html`<div class="spread"><h2 style="margin:0;font-size:1.05rem">Asked in OSPE</h2><span class="small muted">${qi + 1} / ${qs.length}</span></div>
      <p class="small muted" style="margin:8px 0 10px">${[...new Set(src)].join(' · also ')}</p>
      <p style="margin:0 0 12px;font-weight:650">${q.q}</p>
      ${showA ? html`<div class="note info"><b>${rich(q.a)}</b>${q.why ? html`<p class="small" style="margin:8px 0 0">${rich(q.why)}</p>` : ''}</div>${[...new Set(q.p)].slice(0, 3).map((id) => html`<div class="spart" style="margin-top:10px"><p class="small" style="margin:0 0 4px"><b>${P[id].n}</b></p>${pill(P[id])}${factsHTML(P[id])}</div>`)}` : html`<button class="btn primary" data-act="showa">${icon('eye')} Show the answer</button>`}
      <div class="spread" style="margin-top:14px"><button class="btn sm" data-act="qprev" ${qi === 0 ? 'disabled' : ''}>${icon('left')} Previous</button><button class="btn sm" data-act="qnext" ${qi === qs.length - 1 ? 'disabled' : ''}>Next ${icon('right')}</button></div>
      <ol class="skeys" style="margin-top:14px">${qs.map((x, i) => html`<li><button class="skey${i === qi ? ' sel' : ''}" data-q="${i}"><b>${i + 1}</b><span>${x.q}</span></button></li>`)}</ol>`);
  }

  function setMode(m, animate = true) {
    mode = m; $$('#modes button', el).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.m === m)));
    sel = null; ghost = false; markList();
    if (m === 'views') drawViews(animate);
    if (m === 'explore') { drawExplore(); st?.fit(animate, st.view().yaw, 0); }
    if (m === 'test') { score = { r: 0, n: 0 }; quiz = null; nextQ(); }
    if (m === 'ospe') drawOspe();
  }

  on(el, 'click', '#modes [data-m]', (e, t) => setMode(t.dataset.m));
  on(el, 'click', '[data-m2]', (e, t) => setMode(t.dataset.m2));
  on(el, 'click', '[data-v]', (e, t) => { if (t.dataset.v === 'top') st?.turn(0, 89.5); else st?.turn(+t.dataset.v, 0); });
  on(el, 'click', '[data-pl]', (e, t) => { pi = +t.dataset.pl; drawViews(); });
  on(el, 'click', '[data-pin]', (e, t) => onPin(+t.dataset.pin));
  on(el, 'click', '[data-ans]', (e, t) => answer(t.dataset.ans));
  on(el, 'click', '[data-q]', (e, t) => { qi = +t.dataset.q; drawOspe(); });
  on(el, 'click', '[data-k]', (e, t) => { const x = t.dataset.k; if (off.has(x)) off.delete(x); else off.add(x); t.setAttribute('aria-pressed', String(!off.has(x))); if (sel && off.has(P[sel].k)) sel = null; applyExplore(); explorePanel(); });
  on(el, 'click', '[data-n]', (e, t) => { if (mode !== 'explore') setMode('explore', false); select(t.dataset.n, true); stageEl.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }); });
  on(el, 'click', '[data-iso]', (e, t) => { if (mode !== 'explore') setMode('explore', false); iso = iso === t.dataset.iso ? null : t.dataset.iso; sel = null; ghost = false; applyExplore(); explorePanel(); if (iso) st?.focus(ids.filter((id) => P[id].g === iso), null, { keepView: true }); });
  on(el, 'click', '[data-back]', (e, t) => { removed.delete(t.dataset.back); applyExplore(); explorePanel(); });
  on(el, 'click', '[data-act]', (e, t) => {
    const a = t.dataset.act;
    if (a === 'names') { hideNames = !hideNames; store.set('ui:specHide', hideNames); shown.clear(); selPin = -1; drawViews(false); }
    if (a === 'photo') openPhoto(plate().idx);
    if (a === 'prev' && pi > 0) { pi--; drawViews(); }
    if (a === 'next' && pi < s.plates.length - 1) { pi++; drawViews(); }
    if (a === 'remove' && sel) { removed.add(sel); sel = null; ghost = false; applyExplore(); explorePanel(); hint.textContent = 'Tap a part'; }
    if (a === 'iso' && sel) { iso = iso === P[sel].g ? null : P[sel].g; ghost = false; applyExplore(); explorePanel(); }
    if (a === 'close') select(null);
    if (a === 'reset') { removed.clear(); off.clear(); iso = null; sel = null; ghost = false; drawExplore(); }
    if (a === 'nextq') nextQ();
    if (a === 'again') { score = { r: 0, n: 0 }; quiz = null; nextQ(); }
    if (a === 'showa') { showA = true; ospePanel(); }
    if (a === 'qprev' && qi > 0) { qi--; drawOspe(); }
    if (a === 'qnext' && qi < qs.length - 1) { qi++; drawOspe(); }
  });
  $('#find', el).addEventListener('input', (e) => { const q = e.target.value.trim().toLowerCase(); for (const g of $$('.dgroup', el)) { let any = false; for (const b of $$('[data-n]', g)) { const hit = !q || b.textContent.toLowerCase().includes(q); b.hidden = !hit; any ||= hit; } g.hidden = !any; } });
  setMode(mode, false);
  el.__stage = st; // for tests
  return () => { st?.destroy(); };
}

// ---------------------------------------------------------------- the atlas made from the models
async function atlasPage(el, specs, sid, key) {
  const s = specs.find((x) => x.id === sid) || specs[0]; let hide = !!store.get('ui:specHide', false);
  let photos = null; D.data('atlas').then((a) => { photos = a; }).catch(() => {});
  const tot = specs.reduce((a, x) => a + x.plates.length, 0);
  mount(el, html`<p><a href="#/models">${icon('left')} All lab models</a></p>
    <header class="phead"><h1>Atlas of the lab models</h1><p class="muted" style="max-width:76ch">${tot} plates drawn from the 3D models, one for each lab photo, with the same labels in the same view. Use it beside the lab photos: hide the names, name each number, then tap it to check. Every plate opens in 3D.</p></header>
    <nav class="chips wrap" aria-label="Model">${specs.map((x) => html`<a class="chip" href="#/models/atlas/${x.id}" aria-pressed="${x === s}" ${x === s ? 'aria-current="page"' : ''}>${x.code}</a>`)}</nav>
    <div class="spread section" style="align-items:flex-end"><div><p class="deyebrow">Lab model ${s.code}</p><h2 style="margin:.1em 0 0">${s.title}</h2></div><div class="row"><button class="btn" id="names" aria-pressed="${hide}">${icon('eye')} ${hide ? 'Show names' : 'Hide names'}</button><a class="btn primary" href="#/models/${s.id}">${icon('cube')} Open in 3D</a></div></div>
    <div id="plates" class="${hide ? 'hide' : ''}">${s.plates.map((pl, i) => html`<article class="card aplate" id="pl-${pl.key}">
      <div class="spread"><h3 style="margin:0">${i + 1}. ${pl.t}</h3><div class="row" style="gap:6px"><a class="btn sm" href="#/models/${s.id}/${pl.key}">${icon('cube')} In 3D</a><button class="btn sm ghost" data-photo="${pl.idx}">${icon('image')} Lab photo</button></div></div>
      <div class="aplate-g"><div class="aplate-im"><img data-img="${pl.img}" alt="${s.title}, ${pl.t}: plate drawn from the 3D model" loading="lazy">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${pl.xy.map((p, j) => { const b = pl.bxy[j]; return Math.hypot(p[0] - b[0], p[1] - b[1]) > 0.012 ? html`<line x1="${p[0] * 100}" y1="${p[1] * 100}" x2="${b[0] * 100}" y2="${b[1] * 100}"/>` : ''; })}</svg>
        ${pl.xy.map((p, j) => html`<i class="adot" style="left:${p[0] * 100}%;top:${p[1] * 100}%"></i>`)}${pl.bxy.map((b, j) => html`<button class="apin${pl.pins[j][3] ? '' : ' deep'}" style="left:${b[0] * 100}%;top:${b[1] * 100}%" data-ap="${j}" aria-label="Number ${j + 1}">${j + 1}</button>`)}</div>
        <ol class="skeys akey">${pl.pins.map((q, j) => html`<li><button class="skey mask" data-ap="${j}"><b>${j + 1}</b><span>${q[0]}</span>${q[3] ? '' : html`<i class="small muted">deep</i>`}</button></li>`)}</ol></div>
    </article>`)}</div>
    <p class="small muted section" style="max-width:86ch">Drawn from the 3D lab models. Bones, muscles, arteries and veins come from a scan of a human body (${CREDIT}); the muscles and ligaments the scan lacks come from ${CREDIT_Z}; nerves and the remaining ligaments and fascia are drawn along their course. These plates are shared under CC BY-SA 4.0. The labels are the ones written on the lab photos; “deep” marks a structure that lies under what the plate shows. A left specimen is shown as a left specimen.</p>`);
  D.hydrate(el);
  on(el, 'click', '#names', (e, t) => { hide = !hide; store.set('ui:specHide', hide); $('#plates', el).classList.toggle('hide', hide); t.setAttribute('aria-pressed', String(hide)); t.lastChild.textContent = hide ? ' Show names' : ' Hide names'; for (const b of $$('.skey.open', el)) b.classList.remove('open'); });
  on(el, 'click', '[data-ap]', (e, t) => { const art = t.closest('.aplate'); const j = t.dataset.ap; const was = art.querySelector(`.apin[data-ap="${j}"]`).classList.contains('sel'); for (const x of $$('.sel', art)) x.classList.remove('sel'); if (was) return; for (const x of $$(`[data-ap="${j}"]`, art)) { x.classList.add('sel'); if (x.classList.contains('skey')) { x.classList.add('open'); if (t.classList.contains('apin')) x.scrollIntoView?.({ block: 'nearest' }); } } });
  on(el, 'click', '[data-photo]', (e, t) => { const a = photos?.[+t.dataset.photo]; if (a) openViewer([{ src: D.imgURL(a.img), cap: `Model ${a.model} (${a.part}) · ${a.view}`, alt: `${a.region}, ${a.view}` }], { covers: true, title: 'Lab photo' }); });
  if (key) setTimeout(() => el.querySelector('#pl-' + CSS.escape(key))?.scrollIntoView({ block: 'start' }), 60);
  return undefined;
}
