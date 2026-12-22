// Lab models in 3D (#/models): the anatomy-lab specimens (MC1 to MC13, MC9*, MC1*) rebuilt from a body scan.
// Each specimen opens on the same views as its lab photos, with a pin on every structure the photo labels.
// Data: spec.json (build/labspec, see the note at the bottom of each page for what is scanned and what is drawn).
// The labels are the labels of the lab photos; what is written about a part comes only from the lecture notes (body.info.js).
// Routes: #/models[/lab/<n>] · #/models/<id>[/<plate key>|explore|test|ospe[/<n>]|part/<part id>] · #/models/atlas[/<id>[/<key>]]
import * as D from '../data.js';
import * as store from '../store.js';
import { html, mount, icon, on, $, $$, shuffle, rich, dialog, toast } from '../ui.js';
import { webglOK } from '../lab3d/engine.js';
import { createSpecStage, colourOf, KNAME } from '../lab3d/specstage.js';
import { INFO } from '../lab3d/body.info.js';
import { ANAT, ANAT_SRC } from '../lab3d/partfacts.js';
import { uniqQs } from '../lab3d/specfind.js';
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
export { uniqQs };
const factsOf = (p) => { const [r, id] = String(p?.i || '').split('/'); return INFO[r]?.[id] || null; };
const light = (k) => k === 'muscle' || k === 'artery' || k === 'vein';
const labsOf = (s) => s.lab.map((n) => 'Lab ' + n).join(' and ');
// the student's own notes, synced with their other devices (map `learn`, keys mn:<specimen>:<what>; what = p:<part> | v:<view> | q:<question>)
const NKEY = (sid, what) => `mn:${sid}:${what}`;
const notesMap = () => store.getMap('learn', bid());
const noteOf = (sid, what) => notesMap()[NKEY(sid, what)]?.t || '';
const setNote = (sid, what, t) => store.setIn('learn', bid(), NKEY(sid, what), String(t || '').trim() ? { t: String(t).trim().slice(0, 4000), at: Date.now() } : null);
/** where the camera looks from, in words (anatomical yaw: 0 front, 90 lateral on a limb / the body's right on a two-sided specimen) */
function viewName(s, yaw, pitch) {
  if (pitch > 60) return 'from above'; if (pitch < -60) return 'from below';
  const a = ((((yaw % 360) + 540) % 360) - 180); const r = Math.abs(a);
  const side = s.both ? (a > 0 ? 'the right side' : 'the left side') : (a > 0 ? 'the lateral side' : 'the medial side');
  const base = r <= 22.5 ? 'the front' : r >= 157.5 ? 'the back' : r < 67.5 ? `the front and ${side}` : r > 112.5 ? `the back and ${side}` : side;
  return 'from ' + base + (pitch > 20 ? ', a little from above' : pitch < -20 ? ', a little from below' : '');
}

export async function render(el, params) {
  const data = await D.data('spec');
  if (!data?.specs) { mount(el, html`<h1>Lab models in 3D</h1><p class="muted">This section is not in this block yet.</p>`); return undefined; }
  const specs = data.specs;
  if (params[0] === 'atlas') return atlasPage(el, specs, params[1], params[2]);
  if (params[0] === 'lab') return hub(el, specs, +params[1] || 0);
  const s = specs.find((x) => x.id === params[0]);
  if (!s) return hub(el, specs, 0);
  return specPage(el, specs, s, params[1], params[2]);
}

// ---------------------------------------------------------------- hub
function hub(el, specs, lab) {
  const labs = [...new Set(specs.flatMap((s) => s.lab))].sort((a, b) => a - b);
  const list = lab ? specs.filter((s) => s.lab.includes(lab)) : specs;
  const regions = [...new Set(list.map((s) => s.region))];
  const tot = { pl: specs.reduce((a, s) => a + s.plates.length, 0), pins: specs.reduce((a, s) => a + nPins(s), 0) };
  const nNotes = (s) => Object.keys(notesMap()).filter((k) => k.startsWith(`mn:${s.id}:`)).length;
  mount(el, html`<header class="phead"><h1>Lab models in 3D</h1><p class="muted" style="max-width:74ch">The ${specs.length} specimens of the anatomy lab, rebuilt in 3D. Each one opens on the same ${tot.pl} views as the lab photos, with a pin on every structure they label (${tot.pins.toLocaleString('en')} pins). Turn it, take it apart, test yourself on the pins, and see what past OSPEs asked on its structures.</p>
      <div class="row" style="margin-top:14px"><a class="btn primary" href="#/models/atlas">${icon('image')} Atlas of the models</a><a class="btn" href="#/atlas">${icon('pin')} The lab photos</a><a class="btn" href="#/3d">${icon('cube')} Other 3D models</a></div></header>
    <nav class="chips wrap section" aria-label="Show the models of one lab"><a class="chip ${!lab ? 'on' : ''}" href="#/models">All labs</a>${labs.map((n) => html`<a class="chip ${lab === n ? 'on' : ''}" href="#/models/lab/${n}">Lab ${n} <span class="muted small">· ${specs.filter((s) => s.lab.includes(n)).length}</span></a>`)}</nav>
    ${regions.map((r) => html`<section class="section"><h2>${r} <span class="count-pill">${list.filter((s) => s.region === r).length}</span></h2>
      <div class="grid m3d">${list.filter((s) => s.region === r).map((s) => { const b = best(s.id); const q = uniqQs(s).length; const nn = nNotes(s); return html`<a class="card link deck spc" href="#/models/${s.id}"><img data-img="t_${s.plates[0].img}" alt="" loading="lazy"><span class="deckt"><span class="labtags">${s.lab.map((n) => html`<span class="pill labpill">Lab ${n}</span>`)}</span><b>${s.code} · ${s.title}</b><span class="muted small">${s.teaser}</span>
        <span class="small m3d-l">${s.plates.length} lab views · ${nPins(s)} labels${q ? ` · ${q} OSPE questions` : ''}${b != null ? ` · best ${b}%` : ''}${nn ? ` · ${nn} note${nn > 1 ? 's' : ''}` : ''}</span></span></a>`; })}</div></section>`)}
    <p class="small muted section" style="max-width:80ch">The lab numbers are the anatomy labs where the specimen is used, from the lab photos and the OSPE banks. Bones, muscles, arteries and veins are real: they come from a scan of a human body (${CREDIT}), cut the way each specimen is cut. The scan lacks a few muscles and most ligaments: latissimus dorsi, the abdominal wall muscles, quadratus lumborum, the menisci, the cruciate ligaments, the pelvic ligaments and a few more come from the open atlas ${CREDIT_Z}, fitted onto the scan and marked “Z-Anatomy”. Nerves and the remaining ligaments are drawn along their course and marked “drawn”.</p>`);
  D.hydrate(el);
  return undefined;
}

// ---------------------------------------------------------------- one specimen
async function specPage(el, specs, s, start, arg) {
  const k = specs.indexOf(s); const P = s.parts; const ids = Object.keys(P);
  const qs = uniqQs(s); const kinds = Object.keys(KNAME).filter((x) => ids.some((id) => P[id].k === x));
  const groups = GROUPS.filter(([g]) => ids.some((id) => P[id].g === g));
  const modes = [['views', 'Lab views'], ['explore', 'Explore'], ['test', 'Spot test'], ...(qs.length ? [['ospe', `Asked in OSPE (${qs.length})`]] : [])];
  let mode = start === 'part' ? 'explore' : modes.some((m) => m[0] === start) ? start : 'views';
  let pi = Math.max(0, s.plates.findIndex((p) => p.key === start)); let selPin = -1; let hideNames = !!store.get('ui:specHide', false); const shown = new Set();
  const off = new Set(); const removed = []; let iso = null; let sel = null; let ghost = false; let showHidden = false;
  let quiz = null; let score = { r: 0, n: 0 }; let qi = start === 'ospe' && arg ? Math.min(qs.length - 1, Math.max(0, +arg - 1 || 0)) : 0; let showA = false;
  const asked = new Map(); qs.forEach((q, i) => { for (const id of new Set(q.p)) { if (!asked.has(id)) asked.set(id, []); asked.get(id).push(i); } });
  const OSPE = html`<span class="pill ospe" title="Asked in a past OSPE">OSPE</span>`;

  mount(el, html`<p><a href="#/models">${icon('left')} All lab models</a></p>
    <div><p class="deyebrow">Lab model ${s.code}</p><div class="labtags" style="margin:6px 0 2px">${s.lab.map((n) => html`<a class="pill labpill" href="#/models/lab/${n}" title="Every model of Lab ${n}">Lab ${n}</a>`)}<a class="pill" href="#/ospe">OSPE stations</a></div><h1 style="margin:.15em 0 .2em">${s.title}</h1><p class="muted specintro" style="margin:0;max-width:76ch">${s.teaser} ${s.both ? 'Both sides.' : SIDE[s.side]} Used in ${labsOf(s)}. Drag to turn, pinch or scroll to zoom, drag with two fingers to move it.</p></div>
    <div class="seg" role="group" aria-label="Mode" id="modes" style="margin-top:16px">${modes.map(([m, t]) => html`<button data-m="${m}" aria-pressed="false">${t}</button>`)}</div>
    <div class="split3d dis spx" id="spx">
      <div class="spx-l">
        <div class="sfind" id="sfind"><label class="search">${icon('search')}<input type="search" id="pfind" role="combobox" placeholder="Go to a part: a muscle, nerve, vessel, bone or label…" aria-label="Go to a part of this model" autocomplete="off" spellcheck="false" aria-controls="pfl" aria-expanded="false" aria-autocomplete="list"></label><div class="pfl" id="pfl" role="listbox" aria-label="Parts found" hidden></div></div>
        <div class="three tall spec" id="stage" role="application" aria-label="3D model: ${s.title}. The lists beside and below it give the same information without the picture.">
          <div class="hint" id="hint">Loading the model…</div>
          <div class="vbtns"><button class="btn sm" data-v="0">Front</button><button class="btn sm" data-v="180">Back</button><button class="btn sm" data-v="90">${s.both ? 'Right' : 'Lateral'}</button><button class="btn sm" data-v="-90">${s.both ? 'Left' : 'Medial'}</button><button class="btn sm" data-v="top">Top</button></div>
          <div class="sctl"><button type="button" data-z="0.8" aria-label="Zoom in">${icon('plus')}</button><button type="button" data-z="1.25" aria-label="Zoom out"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18"><path d="M5 12h14"/></svg></button><button type="button" data-act="fitv" aria-label="Whole model">${icon('target')}</button><button type="button" data-act="big" id="bigb" aria-label="Bigger" aria-pressed="false" title="Bigger">${icon('zoom')}</button></div>
          <div class="sbar" id="sbar"></div>
        </div>
        <div id="tools" style="margin-top:10px"></div>
      </div>
      <aside class="card spanel" id="panel"><div class="sph" id="phead"></div><div class="spb" id="pbody"></div></aside>
    </div>
    <section class="section"><div class="spread"><h2 style="margin:0">Every part <span class="count-pill">${ids.length}</span></h2><span class="small muted">Tap a name: the model turns to it. ${asked.size ? html`${OSPE} = asked in a past OSPE.` : ''}</span></div>
      <div id="list" style="margin-top:12px">${groups.map(([g, t]) => html`<div class="dgroup" data-g="${g}"><div class="dgh"><b>${t}</b><button class="btn ghost sm" data-iso="${g}" aria-pressed="false">Only these</button></div><div class="chips wrap">${ids.filter((id) => P[id].g === g).map((id) => html`<button class="chip" data-n="${id}"><i class="dot" style="background:${colourOf(P[id])}"></i>${P[id].n}${asked.has(id) ? html` <span class="ospe-dot" title="Asked in a past OSPE">OSPE</span>` : ''}</button>`)}</div></div>`)}</div></section>
    <section class="section" id="mynotes"></section>
    <p class="small muted section" style="max-width:86ch">Bones, muscles, arteries and veins are real: they come from a scan of a human body (${CREDIT}); the meshes were cut the way this specimen is cut and simplified. The scan lacks a few muscles and most ligaments. The parts marked “Z-Anatomy” (latissimus dorsi, the abdominal wall muscles, quadratus lumborum, extensor digitorum brevis, the menisci, the cruciate ligaments, pelvic ligaments, the shoulder capsule and a few more) are real models from the open atlas ${CREDIT_Z}, fitted onto the scanned bones and muscles. The nerves and the remaining ligaments, retinacula and aponeuroses are drawn along their course; each of them is marked “drawn”. The 3D files of these lab models and the atlas plates made from them are shared under CC BY-SA 4.0. The pin labels are the labels written on the lab photos. What is written about a muscle comes from the lectures.</p>
    <div class="spread section">${k > 0 ? html`<a class="btn" href="#/models/${specs[k - 1].id}">${icon('left')} ${specs[k - 1].code}</a>` : html`<span></span>`}${k < specs.length - 1 ? html`<a class="btn" href="#/models/${specs[k + 1].id}">${specs[k + 1].code} ${icon('right')}</a>` : ''}</div>`);

  const stageEl = $('#stage', el); const phead = $('#phead', el); const pbody = $('#pbody', el); const hint = $('#hint', el); const tools = $('#tools', el); const sbar = $('#sbar', el); const spx = $('#spx', el);
  let st = null;
  if (webglOK()) { try { st = await createSpecStage(stageEl, s, { onPick: (id) => onPick(id), onPin: (i) => onPin(i) }); } catch (e) { console.warn(e); } }
  if (!stageEl.isConnected) { st?.destroy(); return undefined; } // the student left while the model was loading
  if (!st) { hint.textContent = ''; stageEl.insertAdjacentHTML('afterbegin', `<p style="color:#fff;padding:20px">${webglOK() ? 'The model could not be loaded. Check your connection and open the page again.' : '3D is not available on this browser.'} The <a href="#/models/atlas/${s.id}" style="color:#9fe">atlas plates</a> of this model work without 3D.</p>`); }
  const photos = D.data('atlas').catch(() => null);

  // ---- shared pieces
  const pill = (p) => html`<span class="pill" style="background:${colourOf(p)};color:${light(p.k) ? '#fff' : '#111'}">${p.k === 'muscle' ? (GNAME[p.g] || 'Muscle') : KONE[p.k]}</span>${p.dr ? html` <span class="pill" title="Not in the scan: drawn along its course on the scanned parts">drawn</span>` : ''}${p.za ? html` <span class="pill" title="Not in the scan: a real model from the open atlas Z-Anatomy (CC BY-SA 4.0), fitted onto the scan">Z-Anatomy</span>` : ''}`;
  // what the lecture says first, then the anatomy rows (course, nerve and roots, blood supply, clinical) from the block's references
  const idOf = new Map(Object.entries(P).map(([k, v]) => [v, k]));
  const SHORT = ['Nerve (roots)', 'Course', 'Action', 'Arises from', 'Attachments', 'Function', 'Supplies', 'Ends in', 'Parts and landmarks', 'Position and parts'];
  const anatRows = (p, f) => { const a = ANAT[idOf.get(p)] || []; const have = new Set((f?.rows || []).map((r) => r[0])); return a.filter(([h]) => !have.has(h)); };
  const dl = (rows) => html`<dl class="sfacts">${rows.map(([h, t]) => html`<dt>${h}</dt><dd>${rich(t)}</dd>`)}</dl>`;
  const factsHTML = (p, short = false) => {
    const f = factsOf(p); const a = anatRows(p, f);
    if (short) { const rows = (f?.rows || []).slice(0, 2); const more = rows.length ? [] : SHORT.map((h) => a.find((r) => r[0] === h)).filter(Boolean).slice(0, 2); return rows.length || more.length ? dl([...rows, ...more]) : ''; }
    return html`${f ? html`${a.length ? html`<h3 class="sfacts-h">From the lecture</h3>` : ''}${f.rows?.length ? dl(f.rows) : ''}${f.note ? html`<p class="small" style="margin:8px 0 0">${rich(f.note)}</p>` : ''}${f.lec ? html`<p class="small" style="margin:10px 0 0"><a href="#/lecture/${f.lec}${f.s ? '/' + f.s : ''}">Lecture ${f.lec}${f.s ? `, slide ${f.s}` : ''}</a></p>` : ''}` : ''}
      ${a.length ? html`<h3 class="sfacts-h">${f ? 'More anatomy' : 'Anatomy'}</h3>${dl(a)}<p class="small muted" style="margin:6px 0 0">From ${ANAT_SRC}.${f ? ' Where they differ, go by the lecture.' : ''}</p>` : ''}`;
  };
  const noteLine = (what) => { const t = noteOf(s.id, what); return t ? html`<div class="mnote"><span class="small muted">${icon('note')} My note</span><p>${t}</p></div>` : ''; };
  const partBlock = (id, label) => { const p = P[id]; return html`<div class="spart">${label !== false && p.n !== label ? html`<p class="small" style="margin:6px 0 4px"><b>${p.n}</b></p>` : ''}${pill(p)}${asked.has(id) ? html` ${OSPE}` : ''}${factsHTML(p, true)}${noteLine('p:' + id)}
    <div class="row" style="margin-top:8px;gap:6px"><button class="btn sm" data-more="${id}">${icon('info')} More info</button><button class="btn sm ghost" data-note="p:${id}">${icon('note')} ${noteOf(s.id, 'p:' + id) ? 'Edit note' : 'Add a note'}</button></div></div>`; };
  const markList = () => { for (const b of $$('[data-n]', el)) { b.setAttribute('aria-pressed', String(b.dataset.n === sel)); b.classList.toggle('gone', mode === 'explore' && !vis(b.dataset.n)); } for (const b of $$('[data-iso]', el)) b.setAttribute('aria-pressed', String(b.dataset.iso === iso)); };
  async function openPhoto(idx) {
    const a = (await photos)?.[idx]; if (!a) { toast('The lab photo could not be loaded. Check your connection and try again.'); return; }
    openViewer([{ src: () => D.imgURL(a.img), key: a.img, cap: `Model ${a.model} (${a.part}) · ${a.view}`, alt: `${a.region}, ${a.view}` }], { covers: true, title: 'Lab photo' });
  }
  /** the panel: a fixed head and a body; in Lab views and OSPE the body is an info box over a list, each with its own scroll, so nothing moves when you tap */
  function panel(head, body, split = false) { mount(phead, head); mount(pbody, body); pbody.classList.toggle('split', split); pbody.scrollTop = 0; }
  const keepInView = (box, item) => { if (!box || !item) return; const t = item.offsetTop - box.offsetTop; if (t < box.scrollTop) box.scrollTop = t - 6; else if (t + item.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = t + item.offsetHeight - box.clientHeight + 6; };

  // ---- the bar on the model: what you can do with what is picked or taken away, right where you look
  function drawBar() {
    const b = [];
    if (mode === 'explore') {
      if (sel) b.push(html`<button class="btn sm" data-act="remove">${icon('x')} Remove ${P[sel].n.length > 22 ? 'it' : P[sel].n}</button>`);
      if (removed.length) b.push(html`<button class="btn sm" data-act="undo" title="Put back the last part you removed">${icon('redo')} Bring back ${P[removed[removed.length - 1]].n.length > 22 ? 'the last part' : P[removed[removed.length - 1]].n}</button>`);
      if (removed.length > 1 || iso || off.size) b.push(html`<button class="btn sm" data-act="reset">${icon('refresh')} Put everything back</button>`);
    }
    if (mode === 'views' && plate().hide.length) b.push(html`<button class="btn sm" data-act="hidden" aria-pressed="${showHidden}">${icon('layers')} ${showHidden ? 'Take off' : 'Put back'} the ${plate().hide.length} part${plate().hide.length > 1 ? 's' : ''} removed for this view</button>`);
    mount(sbar, html`${b}`);
  }

  // ---- lab views: one plate per lab photo, a numbered pin for every label on it
  const plate = () => s.plates[pi];
  const showPlate = () => { const pl = plate(); st?.show((id) => showHidden || !pl.hide.includes(id)); };
  function drawViews(animate = true) {
    const pl = plate(); selPin = -1; shown.clear();
    mount(tools, html`<div class="chips scroll" role="group" aria-label="Lab views">${s.plates.map((p, i) => html`<button class="chip" data-pl="${i}" aria-pressed="${i === pi}"><b>${i + 1}</b> ${p.t}</button>`)}</div>`);
    const cur = tools.querySelector('[aria-pressed="true"]'); if (cur) cur.parentElement.scrollLeft = cur.offsetLeft - 40;
    showPlate(); st?.paint(() => 1); st?.plate(pl, animate);
    st?.setPins(pl.pins.map((q, i) => ({ n: i + 1, at: q[2], pids: q[4], cls: q[3] ? '' : 'deep', title: hideNames ? `Pin ${i + 1}` : q[0] })));
    hint.textContent = st ? `${pl.t} · ${pl.pins.length} pins` : ''; drawBar();
    panel(html`<div class="spread" style="gap:6px;flex-wrap:nowrap"><h2 style="margin:0;font-size:1.05rem;min-width:0">${pl.t}</h2><span class="row" style="gap:2px;flex:none"><button class="btn sm ghost icon-btn" data-act="prev" ${pi === 0 ? 'disabled' : ''} aria-label="Previous view">${icon('left')}</button><span class="small muted">${pi + 1}/${s.plates.length}</span><button class="btn sm ghost icon-btn" data-act="next" ${pi === s.plates.length - 1 ? 'disabled' : ''} aria-label="Next view">${icon('right')}</button></span></div>
      <div class="row" style="margin-top:8px;gap:6px"><button class="btn sm" data-act="names" aria-pressed="${hideNames}">${icon('eye')} ${hideNames ? 'Show names' : 'Hide names'}</button><button class="btn sm" data-act="photo">${icon('image')} Lab photo</button></div>`,
    html`<div class="spi" id="pinfo"></div><div class="spl" id="plist"><ol class="skeys">${pl.pins.map((x, i) => html`<li><button class="skey${hideNames ? ' mask' : ''}" data-pin="${i}"><b>${i + 1}</b><span>${x[0]}</span>${x[4].some((id) => asked.has(id)) ? html`<i class="ospe-dot" title="Asked in a past OSPE">OSPE</i>` : x[3] ? '' : html`<i class="small muted">deep</i>`}</button></li>`)}</ol></div>`, true);
    pinInfo();
  }
  function pinInfo() {
    const pl = plate(); const q = pl.pins[selPin]; const box = $('#pinfo', el); if (!box) return; const tgt = q ? [...new Set(q[4])].filter((id) => P[id]) : [];
    mount(box, q ? html`<p class="small muted" style="margin:0 0 4px">Pin ${selPin + 1}${q[3] ? '' : ' · deep: the parts over it are see-through'}</p><h3 style="margin:0 0 4px">${q[0]}</h3>${tgt.map((id) => partBlock(id, q[0]))}${!tgt.length ? html`<p class="small muted">A place, not a single part.</p>` : ''}`
      : html`<p class="small muted" style="margin:0">${hideNames ? 'Names are hidden: name each pin, then tap it to check.' : 'Tap a pin on the model or a name in the list. The labels are the ones written on the lab photo.'}</p>${noteLine('v:' + pl.key)}<div class="row" style="margin-top:10px;gap:6px"><a class="btn sm ghost" href="#/models/atlas/${s.id}/${pl.key}">${icon('image')} Atlas plate</a><button class="btn sm ghost" data-note="v:${pl.key}">${icon('note')} ${noteOf(s.id, 'v:' + pl.key) ? 'Edit my note on this view' : 'Note on this view'}</button></div>`);
    box.scrollTop = 0;
    for (const b of $$('[data-pin]', el)) { const i = +b.dataset.pin; b.classList.toggle('sel', i === selPin); b.classList.toggle('mask', hideNames && !shown.has(i)); }
  }
  function onPin(i) {
    if (mode !== 'views') return;
    const pl = plate(); selPin = i === selPin ? -1 : i; if (selPin >= 0) shown.add(selPin); const q = pl.pins[selPin];
    st?.paint((id, p) => (q && q[4].includes(id) ? 2 : q && !q[3] && p.k !== 'bone' ? 0 : 1));
    pl.pins.forEach((_, j) => st?.pinClass(j, 'sel', j === selPin));
    hint.textContent = q ? (hideNames && !shown.has(selPin) ? `Pin ${selPin + 1}` : q[0]) : `${pl.t} · ${pl.pins.length} pins`; pinInfo();
    if (selPin >= 0) keepInView($('#plist', el), $(`[data-pin="${selPin}"]`, el)?.parentElement);
  }

  // ---- explore: every part, tap to see, remove (and bring back), isolate
  const vis = (id) => !off.has(P[id].k) && !removed.includes(id);
  function applyExplore() {
    st?.show((id) => vis(id)); st?.paint((id, p) => (id === sel ? 2 : iso && p.g !== iso && p.k !== 'bone' ? 0 : ghost && p.k !== 'bone' ? 0 : 1));
    markList(); drawBar();
  }
  function drawExplore() {
    mount(tools, html`<div class="chips wrap" role="group" aria-label="Show or hide">${kinds.map((x) => html`<button class="chip" data-k="${x}" aria-pressed="${!off.has(x)}"><i class="dot" style="background:${colourOf({ k: x })}"></i>${KNAME[x]}</button>`)}</div>`);
    st?.setPins([]); applyExplore(); hint.textContent = st ? 'Tap a part' : ''; explorePanel();
  }
  const removedHTML = () => (removed.length ? html`<div class="sremoved"><p class="small muted" style="margin:0 0 6px">Removed (${removed.length}): tap one to put it back</p><div class="chips wrap">${removed.map((id) => html`<button class="chip" data-back="${id}">${icon('plus')} ${P[id].n}</button>`)}</div>${removed.length > 1 ? html`<button class="btn sm" data-act="reset" style="margin-top:8px">${icon('refresh')} Put them all back</button>` : ''}</div>` : '');
  function explorePanel() {
    if (sel && P[sel]) { const p = P[sel]; panel(html`<h2 style="margin:0 0 6px;font-size:1.1rem">${p.n}</h2>${pill(p)}${asked.has(sel) ? html` ${OSPE}` : ''}<div class="row" style="margin-top:10px;gap:6px"><button class="btn sm primary" data-act="remove">${icon('x')} Remove</button><button class="btn sm" data-act="iso">${iso === p.g ? 'Show the rest' : 'Only its group'}</button><button class="btn sm" data-more="${sel}">${icon('info')} More info</button><button class="btn sm ghost" data-act="close" aria-label="Close">${icon('x')}</button></div>`,
      html`${factsHTML(p)}${noteLine('p:' + sel)}<p style="margin:12px 0 0"><button class="btn sm ghost" data-note="p:${sel}">${icon('note')} ${noteOf(s.id, 'p:' + sel) ? 'Edit my note' : 'Add a note'}</button></p>${removedHTML()}`); return; }
    panel(html`<h2 style="margin:0;font-size:1.1rem">Take it apart</h2>`, html`<ul class="tips"><li><b>Tap</b> any part to see its name${ids.some((id) => factsOf(P[id]) || ANAT[id]) ? ', its course, nerve supply and the rest (More info has everything)' : ''}.</li><li><b>Remove</b> it to see what lies under it. Everything you remove stays listed here and on the model’s bar: tap it to put it back.</li><li>Switch a whole layer off with the buttons under the model, or type a name in the box above the model to go straight to it.</li></ul>${removedHTML()}`);
  }
  function select(id, fly) {
    sel = id && P[id] ? id : null; ghost = !!(fly && sel && P[sel].k !== 'bone');
    if (sel) { const r = removed.indexOf(sel); if (r >= 0) removed.splice(r, 1); off.delete(P[sel].k); $(`[data-k="${P[sel].k}"]`, el)?.setAttribute('aria-pressed', 'true'); if (iso && P[sel].g !== iso && P[sel].k !== 'bone') iso = null; }
    applyExplore(); hint.textContent = sel ? P[sel].n : st ? 'Tap a part' : ''; if (sel && fly) st?.focus([sel]); explorePanel();
  }
  function onPick(id) {
    if (mode === 'views') { if (!id) return onPin(selPin); const pl = plate(); const i = pl.pins.findIndex((q) => q[1] === id); const j = i >= 0 ? i : pl.pins.findIndex((q) => q[4].includes(id)); if (j >= 0) { if (j !== selPin) onPin(j); } else hint.textContent = `${P[id].n} · not labelled on this lab photo`; return undefined; }
    if (mode === 'explore') return select(id === sel ? null : id, false);
    if (mode === 'ospe' && id && showA) hint.textContent = P[id].n;
    return undefined;
  }

  // ---- spot test: one pin, four names. The pin is shown from a side where it can be seen.
  const pool = []; s.plates.forEach((pl, a) => pl.pins.forEach((q, b) => { const pids = q[4].filter((id) => P[id]); if (!q[3] || !pids.length || /^(L\d|S\d|Tom)|labels$|absent|^area|region$/i.test(q[0])) return; pool.push({ a, b, lab: q[0], pids, k: P[q[1]]?.k || P[pids[0]].k, g: P[q[1]]?.g || P[pids[0]].g }); }));
  const words = (x) => new Set(x.toLowerCase().replace(/\(.*?\)/g, ' ').split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !['the', 'and', 'muscle', 'tendon', 'tendons', 'cut', 'of', 'nerve', 'artery', 'vein'].includes(w)));
  /** two labels that name the same thing, or one inside the other (Palmaris longus / Palmaris longus tendon): never both among the choices */
  const same = (x, y) => { const a = x.toLowerCase(); const b = y.toLowerCase(); if (a === b || a.includes(b) || b.includes(a)) return true; const A = words(x); const B = words(y); if (!A.size || !B.size) return false; let n = 0; for (const w of A) if (B.has(w)) n++; return n >= Math.min(A.size, B.size); };
  function pickView(c) {
    const pl = s.plates[c.a]; const at = pl.pins[c.b][2]; if (!st) return { yaw: pl.yaw, pitch: pl.pitch, plate: true };
    const wy = pl.yaw * st.mx;
    if (st.seenOnPlate(at, c.pids, pl) || st.sees(at, c.pids, wy, pl.pitch)) return { yaw: pl.yaw, pitch: pl.pitch, wy, plate: true };
    const v = st.bestView(c.pids, at, { prefer: wy }); return v ? { yaw: v.yaw * st.mx, pitch: v.pitch, wy: v.yaw, plate: false } : null;
  }
  function nextQ() {
    if (score.n >= 10) return testDone();
    const used = quiz?.used || new Set(); let c = null; let v = null;
    for (const x of shuffle(pool.filter((y) => !used.has(y.lab.toLowerCase()))).slice(0, 24)) { const pl = s.plates[x.a]; st?.show((id) => !pl.hide.includes(id)); st?.paint(() => 1); v = pickView(x); if (v) { c = x; break; } }
    if (!c) { c = shuffle(pool)[0]; v = null; } used.add(c.lab.toLowerCase());
    const others = shuffle(pool.filter((x) => !same(x.lab, c.lab) && !x.pids.some((p) => c.pids.includes(p)))); const opts = [c.lab];
    for (const o of [...others.filter((x) => x.k === c.k && x.g === c.g), ...others.filter((x) => x.k === c.k), ...others]) { if (opts.length >= 4) break; if (!opts.some((t) => same(t, o.lab))) opts.push(o.lab); }
    quiz = { c, v, opts: shuffle(opts), done: null, used }; pi = c.a; const pl = plate(); const at = pl.pins[c.b][2];
    showPlate(); st?.paint(() => 1);
    if (st) st.look(at, v ? v.wy : pl.yaw * st.mx, v ? v.pitch : pl.pitch, Math.min(pl.half * 0.55, st.R * 0.3)); // close on the pin, the rest of the view round it
    st?.setPins([{ n: '?', at, pids: c.pids, cls: 'ask' }]);
    const where = v ? viewName(s, v.yaw, v.pitch) : '';
    hint.textContent = st ? `Seen ${where}` : ''; mount(tools, html`<p class="small muted" style="margin:0">Question ${score.n + 1} of 10 · seen ${where}${v && !v.plate ? ` (turned from the lab view “${pl.t}”, where this pin is hidden)` : ` · lab view “${pl.t}”`}. You may turn the model.</p>`); drawBar(); testPanel();
    return undefined;
  }
  function testPanel() {
    const { c, opts, done } = quiz; const tgt = [...new Set(c.pids)];
    panel(html`<div class="spread"><h2 style="margin:0;font-size:1.05rem">What is the pin on?</h2><span class="pill">${score.r} / ${score.n}</span></div>${st ? '' : html`<p class="small muted">3D is not available here, so the pin cannot be shown.</p>`}`,
      html`<div class="sopts" style="margin-top:0">${opts.map((t) => html`<button class="sopt${done ? (t === c.lab ? ' ok' : t === done ? ' bad' : '') : ''}" data-ans="${t}" ${done ? 'disabled' : ''}>${t}</button>`)}</div>
      ${done ? html`<p style="margin:12px 0 6px"><b>${done === c.lab ? 'Right.' : 'Not this one.'}</b> ${done === c.lab ? '' : html`It is <b>${c.lab}</b>.`}</p>${tgt.slice(0, 2).map((id) => partBlock(id, c.lab))}<button class="btn primary" data-act="nextq" style="margin-top:12px">${score.n >= 10 ? 'See the result' : 'Next pin'} ${icon('right')}</button>` : ''}`);
  }
  function answer(t) {
    if (!quiz || quiz.done) return; quiz.done = t; score.n++; const ok = t === quiz.c.lab; if (ok) score.r++;
    st?.pinClass(0, ok ? 'ok' : 'bad', true); st?.pinClass(0, 'ask', false); st?.pinText(0, ok ? '✓' : '!'); st?.paint((id) => (quiz.c.pids.includes(id) ? 2 : 1)); hint.textContent = quiz.c.lab; testPanel();
  }
  function testDone() {
    const p0 = Math.round((100 * score.r) / score.n); const o = best(s.id); if (o == null || p0 > o) store.setIn('learn', bid(), 'sp:' + s.id, { best: p0, at: Date.now() });
    st?.setPins([]); st?.paint(() => 1); mount(tools, ''); quiz = null;
    panel(html`<h2 style="margin:0">${score.r} of ${score.n} right</h2>`, html`<p class="muted" style="margin-top:0">${p0 >= 90 ? 'You know this model.' : p0 >= 60 ? 'Good. Go through the lab views you missed once more.' : 'Open Lab views, hide the names and go pin by pin, then come back.'} Best on this model: ${Math.max(p0, o ?? 0)}%.</p><div class="row"><button class="btn primary" data-act="again">${icon('refresh')} Ten more pins</button><button class="btn" data-m2="views">Lab views</button></div>`);
  }

  // ---- asked in OSPE: past questions on structures this specimen has, shown in place and from the side where they can be seen
  function drawOspe() {
    const q = qs[qi]; showA = false; const landmark = !!q.at; const tg = [...new Set(q.p)].filter((id) => P[id]);
    mount(tools, html`<p class="small muted" style="margin:0">Past OSPE questions on structures of this model. The lit structure${landmark ? ' and the pin A show' : ' shows'} where it is here; in the exam it was on the lab specimen or a photo of it.</p>`);
    st?.show(() => true); st?.paint((id) => (tg.includes(id) && !(landmark && P[id].k === 'bone') ? 2 : 1)); st?.setPins(q.at ? [{ n: 'A', at: q.at, pids: q.p, cls: 'ask' }] : []);
    let v = st?.bestView(tg, q.at, {});
    if (st && (!v || v.frac < 0.6)) { st.paint((id, p) => (tg.includes(id) ? (landmark && p.k === 'bone' ? 1 : 2) : p.k === 'bone' ? 1 : 0)); v = st.bestView(tg, q.at, {}); } // still hidden: what lies over it becomes see-through
    st?.focus(tg, q.at); hint.textContent = st ? `Seen ${v ? viewName(s, v.yaw * st.mx, v.pitch) : ''}` : ''; drawBar(); ospePanel(true);
  }
  function ospePanel(fresh) {
    const q = qs[qi]; const src = [q, ...q.more].map((x) => `Lab ${x.lab} · ${x.src || x.st}`); const key = `q:${q.lab}~${q.id}~${q.q.slice(0, 40)}`;
    const info = html`<p class="small muted" style="margin:0 0 8px">${[...new Set(src)].join(' · also ')}</p><p style="margin:0 0 12px;font-weight:650">${q.q}</p>
      ${showA ? html`<div class="note info"><b>${rich(q.a)}</b>${q.why ? html`<p class="small" style="margin:8px 0 0">${rich(q.why)}</p>` : ''}</div>${[...new Set(q.p)].filter((id) => P[id]).slice(0, 3).map((id) => partBlock(id))}` : html`<button class="btn primary" data-act="showa">${icon('eye')} Show the answer</button>`}
      ${noteLine(key)}<p style="margin:10px 0 0"><button class="btn sm ghost" data-note="${key}">${icon('note')} ${noteOf(s.id, key) ? 'Edit my note' : 'Add a note'}</button></p>`;
    if (!fresh && $('#pinfo', el)) { mount($('#pinfo', el), info); return; }
    panel(html`<div class="spread"><h2 style="margin:0;font-size:1.05rem">Asked in OSPE</h2><span class="small muted">${qi + 1} / ${qs.length}</span></div><div class="row" style="margin-top:8px;gap:6px"><button class="btn sm" data-act="qprev" ${qi === 0 ? 'disabled' : ''}>${icon('left')} Previous</button><button class="btn sm" data-act="qnext" ${qi === qs.length - 1 ? 'disabled' : ''}>Next ${icon('right')}</button></div>`,
      html`<div class="spi" id="pinfo">${info}</div><div class="spl" id="plist"><ol class="skeys">${qs.map((x, i) => html`<li><button class="skey${i === qi ? ' sel' : ''}" data-q="${i}"><b>${i + 1}</b><span>${x.q}</span></button></li>`)}</ol></div>`, true);
    keepInView($('#plist', el), $(`[data-q="${qi}"]`, el)?.parentElement);
  }

  // ---- more info on a part: everything the site has on it, in one place
  function moreInfo(id) {
    const p = P[id]; if (!p) return; const f = factsOf(p);
    const where = []; s.plates.forEach((pl, a) => pl.pins.forEach((q, b) => { if (q[4].includes(id)) where.push({ a, b, t: `${pl.t} · pin ${b + 1}${q[0] !== p.n ? ` (“${q[0]}”)` : ''}` }); }));
    const elsewhere = specs.filter((x) => x !== s && x.parts[id]);
    const qn = asked.get(id) || [];
    const d = dialog(html`<div class="spread"><h2 style="margin:0">${p.n}</h2><button class="btn ghost icon-btn" data-x aria-label="Close">${icon('x')}</button></div>
      <p style="margin:8px 0 0">${pill(p)}${qn.length ? html` ${OSPE}` : ''}</p>
      ${f || ANAT[id] ? factsHTML(p) : html`<p class="small muted">Nothing more is written about this part yet.</p>`}
      ${!f?.lec && p.k === 'nerve' ? html`<div class="row" style="margin-top:12px;gap:6px"><a class="btn sm" href="#/nerves">${icon('nerve')} Nerve injuries</a></div>` : ''}
      ${f?.lec ? html`<div class="row" style="margin-top:12px;gap:6px"><a class="btn sm" href="#/lecture/${f.lec}${f.s ? '/' + f.s : ''}">${icon('book')} The slide</a><a class="btn sm" href="#/teach/${f.lec}${f.s ? '/' + f.s : ''}">${icon('present')} Teach me this</a>${D.aiUsable() ? html`<a class="btn sm" href="#/ai/${encodeURIComponent(f.lec)}/${encodeURIComponent(`Explain the ${p.n} simply in a few short points (where it is, what it does, its nerve and what happens if it is hurt). Use only what the lecture says.`)}">${icon('spark')} Ask B15 AI</a>` : ''}${p.k === 'nerve' ? html`<a class="btn sm" href="#/nerves">${icon('nerve')} Nerve injuries</a>` : ''}${p.k === 'muscle' ? html`<a class="btn sm" href="#/muscles">${icon('muscle')} Muscle drill</a>` : ''}</div>` : ''}
      ${where.length ? html`<h3 class="small muted" style="margin:16px 0 6px">Labelled on the lab views of ${s.code} (${where.length})</h3><div class="chips wrap">${where.slice(0, 12).map((w) => html`<button class="chip" data-go="${w.a}:${w.b}">${w.t}</button>`)}</div>` : html`<p class="small muted" style="margin-top:14px">Not labelled on the lab photos of ${s.code}.</p>`}
      ${qn.length ? html`<h3 class="small muted" style="margin:16px 0 6px">Asked in past OSPEs (${qn.length})</h3><div class="chips wrap">${qn.map((i) => html`<button class="chip" data-goq="${i}">${qs[i].q.length > 70 ? qs[i].q.slice(0, 68) + '…' : qs[i].q}</button>`)}</div>` : ''}
      ${elsewhere.length ? html`<h3 class="small muted" style="margin:16px 0 6px">In other lab models</h3><div class="chips wrap">${elsewhere.map((x) => html`<a class="chip" href="#/models/${x.id}/part/${encodeURIComponent(id)}">${x.code} · ${x.title}</a>`)}</div>` : ''}
      <h3 class="small muted" style="margin:16px 0 6px">My note</h3><textarea class="mnote-ed" id="mned" rows="3" maxlength="4000" placeholder="Anything you want to remember about it: what the doctor said, a mnemonic, where it was in the exam…">${noteOf(s.id, 'p:' + id)}</textarea>
      <div class="row end" style="margin-top:8px"><button class="btn primary" data-x>Done</button></div>`, { className: 'mdlg' });
    const ta = d.querySelector('#mned'); let t0 = 0; ta.addEventListener('input', () => { clearTimeout(t0); t0 = setTimeout(() => setNote(s.id, 'p:' + id, ta.value), 400); });
    d.addEventListener('close', () => { clearTimeout(t0); setNote(s.id, 'p:' + id, ta.value); refreshAfterNote(); });
    d.addEventListener('click', (e) => {
      const t = e.target.closest('[data-x],[data-go],[data-goq],a'); if (!t) return;
      if (t.matches('[data-go]')) { const [a, b] = t.dataset.go.split(':').map(Number); d.close(); if (mode !== 'views' || pi !== a) { pi = a; setMode('views'); } onPin(b); return; }
      if (t.matches('[data-goq]')) { d.close(); qi = +t.dataset.goq; setMode('ospe'); return; }
      d.close();
    });
  }
  // ---- notes on anything: a part, a lab view, an OSPE question
  function noteTitle(what) { const [kind, x] = [what.slice(0, 1), what.slice(2)]; if (kind === 'p') return P[x]?.n || x; if (kind === 'v') return 'Lab view: ' + (s.plates.find((p) => p.key === x)?.t || x); return 'OSPE question'; }
  function editNote(what) {
    const d = dialog(html`<div class="spread"><h2 style="margin:0">My note</h2><button class="btn ghost icon-btn" data-x aria-label="Close">${icon('x')}</button></div><p class="small muted" style="margin:4px 0 10px">${s.code} · ${noteTitle(what)}</p>
      <textarea class="mnote-ed" id="mned" rows="5" maxlength="4000" placeholder="Write anything: what the doctor said, a mnemonic, a mistake you made…">${noteOf(s.id, what)}</textarea>
      <p class="small muted" style="margin:6px 0 0">Saved on this device and synced to your other devices. Notes on this model are listed under the model.</p>
      <div class="row end" style="margin-top:10px">${noteOf(s.id, what) ? html`<button class="btn ghost danger" data-del>Delete</button>` : ''}<button class="btn primary" data-x>Save</button></div>`, { className: 'mdlg' });
    const ta = d.querySelector('#mned'); ta.focus(); let del = false;
    d.addEventListener('click', (e) => { if (e.target.closest('[data-del]')) { del = true; d.close(); } else if (e.target.closest('[data-x]')) d.close(); });
    d.addEventListener('close', () => { setNote(s.id, what, del ? '' : ta.value); refreshAfterNote(); });
  }
  function drawNotes() {
    const box = $('#mynotes', el); if (!box) return; const pre = `mn:${s.id}:`; const m = notesMap();
    const list = Object.keys(m).filter((x) => x.startsWith(pre) && m[x]?.t).map((x) => ({ what: x.slice(pre.length), ...m[x] })).sort((a, b) => b.at - a.at);
    mount(box, list.length ? html`<h2 style="margin:0 0 10px">My notes on ${s.code} <span class="count-pill">${list.length}</span></h2><div class="mnotes">${list.map((n) => html`<article class="card mncard"><div class="spread"><b class="small">${noteTitle(n.what)}</b><span class="row" style="gap:4px">${n.what.startsWith('p:') && P[n.what.slice(2)] ? html`<button class="btn sm ghost" data-gopart="${n.what.slice(2)}">Show</button>` : ''}${n.what.startsWith('v:') ? html`<button class="btn sm ghost" data-goview="${n.what.slice(2)}">Show</button>` : ''}<button class="btn sm ghost" data-note="${n.what}">Edit</button></span></div><p>${n.t}</p></article>`)}</div>` : '');
  }
  function refreshAfterNote() {
    drawNotes();
    if (mode === 'views') pinInfo(); else if (mode === 'explore') explorePanel(); else if (mode === 'ospe') ospePanel(false); else if (mode === 'test' && quiz?.done) testPanel();
  }

  // ---- the part finder over the model: type, pick, the model goes there
  const finds = []; { const seen = new Set(); for (const id of ids) { finds.push({ t: P[id].n, sub: P[id].k === 'muscle' ? GNAME[P[id].g] || 'Muscle' : KONE[P[id].k] || '', id }); seen.add(P[id].n.toLowerCase()); }
    s.plates.forEach((pl, a) => pl.pins.forEach((q, b) => { const l = q[0].toLowerCase(); if (seen.has(l)) return; seen.add(l); finds.push({ t: q[0], sub: `Label · ${pl.t}`, a, b }); })); }
  const fin = $('#pfind', el); const fl = $('#pfl', el); let fsel = 0; let fres = [];
  const norm = (x) => x.toLowerCase().replace(/[^a-z0-9 ]/g, ' ');
  function findDraw() {
    const q = norm(fin.value).split(/\s+/).filter(Boolean);
    if (!q.length) { fl.hidden = true; fin.setAttribute('aria-expanded', 'false'); return; }
    fres = finds.map((f) => { const n = norm(f.t); if (!q.every((w) => n.includes(w))) return null; return { f, r: (n.startsWith(q[0]) ? 0 : 1) + (f.id ? 0 : 0.5) + n.length / 400 }; }).filter(Boolean).sort((a, b) => a.r - b.r).slice(0, 10).map((x) => x.f);
    fsel = 0; fl.hidden = false; fin.setAttribute('aria-expanded', 'true');
    mount(fl, fres.length ? html`${fres.map((f, i) => html`<button type="button" role="option" class="pfo${i === fsel ? ' on' : ''}" data-fi="${i}" aria-selected="${i === fsel}">${f.id ? html`<i class="dot" style="background:${colourOf(P[f.id])}"></i>` : html`<b class="pfpin">${f.b + 1}</b>`}<span>${f.t}<small class="muted">${f.sub}</small></span>${f.id && asked.has(f.id) ? html`<i class="ospe-dot">OSPE</i>` : ''}</button>`)}` : html`<p class="small muted" style="margin:6px 10px">Not on this model.</p>`);
  }
  function findGo(f) {
    if (!f) return; fin.value = ''; fl.hidden = true; fin.setAttribute('aria-expanded', 'false'); fin.blur();
    if (f.id) { if (mode !== 'explore') setMode('explore', false); select(f.id, true); } else { if (mode !== 'views' || pi !== f.a) { pi = f.a; setMode('views'); } onPin(f.b); }
  }
  fin.addEventListener('input', findDraw); fin.addEventListener('focus', findDraw);
  fin.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!fres.length) return; fsel = (fsel + (e.key === 'ArrowDown' ? 1 : -1) + fres.length) % fres.length; for (const b of $$('.pfo', fl)) { const on2 = +b.dataset.fi === fsel; b.classList.toggle('on', on2); b.setAttribute('aria-selected', String(on2)); } }
    else if (e.key === 'Enter') { e.preventDefault(); findGo(fres[fsel]); } else if (e.key === 'Escape') { fin.value = ''; findDraw(); }
  });
  fl.addEventListener('pointerdown', (e) => e.preventDefault()); // keep the box focused until the pick lands
  fl.addEventListener('click', (e) => { const b = e.target.closest('[data-fi]'); if (b) findGo(fres[+b.dataset.fi]); });
  const offFind = (e) => { if (!e.target.closest?.('#sfind')) { fl.hidden = true; fin.setAttribute('aria-expanded', 'false'); } };
  document.addEventListener('pointerdown', offFind);

  // ---- bigger: the model and its panel fill the screen
  let big = false;
  function setBig(on2) { big = on2; spx.classList.toggle('sbig', big); document.body.classList.toggle('sbig-on', big); const b = $('#bigb', el); b.setAttribute('aria-pressed', String(big)); b.setAttribute('aria-label', big ? 'Back to the page' : 'Bigger'); b.title = big ? 'Back to the page' : 'Bigger'; mount(b, icon(big ? 'x' : 'zoom')); }
  const onKey = (e) => {
    if (e.target.matches?.('input,textarea') || document.querySelector('dialog[open], .viewer')) return;
    if (e.key === 'Escape' && big) setBig(false);
    else if (mode === 'explore' && (e.key === 'Delete' || e.key === 'Backspace') && sel) { e.preventDefault(); act('remove'); }
    else if (mode === 'explore' && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && removed.length) { e.preventDefault(); act('undo'); }
  };
  document.addEventListener('keydown', onKey);

  function setMode(m, animate = true) {
    mode = m; $$('#modes button', el).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.m === m)));
    sel = null; ghost = false; markList();
    if (m === 'views') drawViews(animate);
    if (m === 'explore') { drawExplore(); st?.fit(animate, st.view().yaw, 0); }
    if (m === 'test') { score = { r: 0, n: 0 }; quiz = null; nextQ(); }
    if (m === 'ospe') drawOspe();
  }
  function act(a, t) {
    if (a === 'names') { hideNames = !hideNames; store.set('ui:specHide', hideNames); drawViews(false); }
    if (a === 'photo') openPhoto(plate().idx);
    if (a === 'prev' && pi > 0) { pi--; drawViews(); }
    if (a === 'next' && pi < s.plates.length - 1) { pi++; drawViews(); }
    if (a === 'hidden') { showHidden = !showHidden; showPlate(); drawBar(); }
    if (a === 'remove' && sel) { removed.push(sel); sel = null; ghost = false; applyExplore(); explorePanel(); hint.textContent = 'Removed. Tap “Bring back” to put it back.'; }
    if (a === 'undo' && removed.length) { const id = removed.pop(); applyExplore(); explorePanel(); hint.textContent = `${P[id].n} is back`; }
    if (a === 'iso' && sel) { iso = iso === P[sel].g ? null : P[sel].g; ghost = false; applyExplore(); explorePanel(); }
    if (a === 'close') select(null);
    if (a === 'reset') { removed.length = 0; off.clear(); iso = null; sel = null; ghost = false; drawExplore(); }
    if (a === 'nextq') nextQ();
    if (a === 'again') { score = { r: 0, n: 0 }; quiz = null; nextQ(); }
    if (a === 'showa') { showA = true; ospePanel(false); }
    if (a === 'qprev' && qi > 0) { qi--; drawOspe(); }
    if (a === 'qnext' && qi < qs.length - 1) { qi++; drawOspe(); }
    if (a === 'fitv') { if (mode === 'views') st?.plate(plate()); else st?.fit(true, st.view().yaw, 0); }
    if (a === 'big') setBig(!big);
    return t;
  }

  on(el, 'click', '#modes [data-m]', (e, t) => setMode(t.dataset.m));
  on(el, 'click', '[data-m2]', (e, t) => setMode(t.dataset.m2));
  on(el, 'click', '[data-v]', (e, t) => { if (t.dataset.v === 'top') st?.turn(0, 89.5); else st?.turn(+t.dataset.v, 0); });
  on(el, 'click', '[data-z]', (e, t) => st?.zoom(+t.dataset.z));
  on(el, 'click', '[data-pl]', (e, t) => { pi = +t.dataset.pl; drawViews(); });
  on(el, 'click', '[data-pin]', (e, t) => onPin(+t.dataset.pin));
  on(el, 'click', '[data-ans]', (e, t) => answer(t.dataset.ans));
  on(el, 'click', '[data-q]', (e, t) => { qi = +t.dataset.q; drawOspe(); });
  on(el, 'click', '[data-k]', (e, t) => { const x = t.dataset.k; if (off.has(x)) off.delete(x); else off.add(x); t.setAttribute('aria-pressed', String(!off.has(x))); if (sel && off.has(P[sel].k)) sel = null; applyExplore(); explorePanel(); });
  on(el, 'click', '[data-n]', (e, t) => { if (mode !== 'explore') setMode('explore', false); select(t.dataset.n, true); stageEl.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }); });
  on(el, 'click', '[data-iso]', (e, t) => { if (mode !== 'explore') setMode('explore', false); iso = iso === t.dataset.iso ? null : t.dataset.iso; sel = null; ghost = false; applyExplore(); explorePanel(); if (iso) st?.focus(ids.filter((id) => P[id].g === iso), null, { keepView: true }); });
  on(el, 'click', '[data-back]', (e, t) => { const r = removed.indexOf(t.dataset.back); if (r >= 0) removed.splice(r, 1); applyExplore(); explorePanel(); });
  on(el, 'click', '[data-more]', (e, t) => moreInfo(t.dataset.more));
  on(el, 'click', '[data-note]', (e, t) => editNote(t.dataset.note));
  on(el, 'click', '[data-gopart]', (e, t) => { if (mode !== 'explore') setMode('explore', false); select(t.dataset.gopart, true); stageEl.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }); });
  on(el, 'click', '[data-goview]', (e, t) => { pi = Math.max(0, s.plates.findIndex((p) => p.key === t.dataset.goview)); setMode('views'); stageEl.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }); });
  on(el, 'click', '[data-act]', (e, t) => act(t.dataset.act, t));
  setMode(mode, false);
  if (start === 'part' && arg && P[decodeURIComponent(arg)]) select(decodeURIComponent(arg), true);
  drawNotes();
  el.__stage = st; // for tests
  return () => { st?.destroy(); document.removeEventListener('pointerdown', offFind); document.removeEventListener('keydown', onKey); document.body.classList.remove('sbig-on'); };
}

// ---------------------------------------------------------------- the atlas made from the models
async function atlasPage(el, specs, sid, key) {
  const s = specs.find((x) => x.id === sid) || specs[0]; let hide = !!store.get('ui:specHide', false);
  const photos = D.data('atlas').catch(() => null);
  const tot = specs.reduce((a, x) => a + x.plates.length, 0);
  mount(el, html`<p><a href="#/models">${icon('left')} All lab models</a></p>
    <header class="phead"><h1>Atlas of the lab models</h1><p class="muted" style="max-width:76ch">${tot} plates drawn from the 3D models, one for each lab photo, with the same labels in the same view. Use it beside the lab photos: hide the names, name each number, then tap it to check. Every plate opens in 3D.</p></header>
    <nav class="chips wrap" aria-label="Model">${specs.map((x) => html`<a class="chip" href="#/models/atlas/${x.id}" ${x === s ? 'aria-current="page"' : ''}>${x.code}</a>`)}</nav>
    <div class="spread section" style="align-items:flex-end"><div><p class="deyebrow">Lab model ${s.code}</p><h2 style="margin:.1em 0 0">${s.title}</h2></div><div class="row"><button class="btn" id="names" aria-pressed="${hide}">${icon('eye')} ${hide ? 'Show names' : 'Hide names'}</button><a class="btn primary" href="#/models/${s.id}">${icon('cube')} Open in 3D</a></div></div>
    <div id="plates" class="${hide ? 'hide' : ''}">${s.plates.map((pl, i) => html`<article class="card aplate" id="pl-${pl.key}">
      <div class="spread"><h3 style="margin:0">${i + 1}. ${pl.t}</h3><div class="row" style="gap:6px"><a class="btn sm" href="#/models/${s.id}/${pl.key}">${icon('cube')} In 3D</a><button class="btn sm ghost" data-photo="${pl.idx}">${icon('image')} Lab photo</button></div></div>
      <div class="aplate-g"><div><div class="aplate-im" data-big="${i}" title="Open big"><img data-img="${pl.img}" alt="${s.title}, ${pl.t}: plate drawn from the 3D model" loading="lazy">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${pl.xy.map((p, j) => { const b = pl.bxy[j]; return Math.hypot(p[0] - b[0], p[1] - b[1]) > 0.012 ? html`<line x1="${p[0] * 100}" y1="${p[1] * 100}" x2="${b[0] * 100}" y2="${b[1] * 100}"/>` : ''; })}</svg>
        ${pl.xy.map((p, j) => html`<i class="adot" style="left:${p[0] * 100}%;top:${p[1] * 100}%"></i>`)}${pl.bxy.map((b, j) => html`<button class="apin${pl.pins[j][3] ? '' : ' deep'}" style="left:${b[0] * 100}%;top:${b[1] * 100}%" data-ap="${j}" aria-label="Number ${j + 1}">${j + 1}</button>`)}<span class="aplate-big" aria-hidden="true">${icon('plus')}</span></div>
        <div class="aplate-sel" aria-live="polite"><span class="muted small">Tap a number to see its name, or tap the plate to open it big and zoom.</span></div></div>
        <ol class="skeys akey">${pl.pins.map((q, j) => html`<li><button class="skey mask" data-ap="${j}"><b>${j + 1}</b><span>${q[0]}</span>${q[3] ? '' : html`<i class="small muted">deep</i>`}</button></li>`)}</ol></div>
    </article>`)}</div>
    <p class="small muted section" style="max-width:86ch">Drawn from the 3D lab models. Bones, muscles, arteries and veins come from a scan of a human body (${CREDIT}); the muscles and ligaments the scan lacks come from ${CREDIT_Z}; nerves and the remaining ligaments and fascia are drawn along their course. These plates are shared under CC BY-SA 4.0. The labels are the ones written on the lab photos; “deep” marks a structure that lies under what the plate shows. A left specimen is shown as a left specimen.</p>`);
  D.hydrate(el);
  on(el, 'click', '#names', (e, t) => { hide = !hide; store.set('ui:specHide', hide); $('#plates', el).classList.toggle('hide', hide); t.setAttribute('aria-pressed', String(hide)); t.lastChild.textContent = hide ? ' Show names' : ' Hide names'; for (const b of $$('.skey.open', el)) b.classList.remove('open'); for (const a of $$('.aplate', el)) { for (const x of $$('.sel', a)) x.classList.remove('sel'); selName(a, null); } });
  const plateItems = () => s.plates.map((pl) => ({ src: () => D.imgURL(pl.img), cap: `${s.code} · ${pl.t}`, alt: `${s.title}, ${pl.t}: plate drawn from the 3D model`,
    pins: pl.bxy.map((b, j) => ({ x: b[0], y: b[1], n: j + 1, name: pl.pins[j][0], deep: !pl.pins[j][3] })),
    lines: pl.xy.map((p, j) => [p[0], p[1], pl.bxy[j][0], pl.bxy[j][1]]).filter((l) => Math.hypot(l[0] - l[2], l[1] - l[3]) > 0.012) }));
  on(el, 'click', '[data-big]', (e, t) => { if (e.target.closest('.apin')) return; openViewer(plateItems(), { start: +t.dataset.big, names: !hide, title: `Atlas · ${s.code}` }); });
  const selName = (art, j) => { const box = art.querySelector('.aplate-sel'); const pl = s.plates[[...art.parentNode.children].indexOf(art)]; if (!box || !pl) return; if (j == null) { mount(box, html`<span class="muted small">Tap a number to see its name, or tap the plate to open it big and zoom.</span>`); return; } const q = pl.pins[+j]; mount(box, html`<b class="aplate-n">${+j + 1}</b> ${hide ? html`<button class="btn sm" data-reveal="${j}">Show the name</button>` : html`<span>${q[0]}</span>${q[3] ? '' : html` <i class="small muted">deep</i>`}`}`); };
  on(el, 'click', '[data-reveal]', (e, t) => { const art = t.closest('.aplate'); const pl = s.plates[[...art.parentNode.children].indexOf(art)]; const q = pl.pins[+t.dataset.reveal]; mount(t.parentNode, html`<b class="aplate-n">${+t.dataset.reveal + 1}</b> <span>${q[0]}</span>${q[3] ? '' : html` <i class="small muted">deep</i>`}`); art.querySelector(`.skey[data-ap="${t.dataset.reveal}"]`)?.classList.add('open'); });
  on(el, 'click', '[data-ap]', (e, t) => { e.stopPropagation(); const art = t.closest('.aplate'); const j = t.dataset.ap; const was = art.querySelector(`.apin[data-ap="${j}"]`).classList.contains('sel'); for (const x of $$('.sel', art)) x.classList.remove('sel'); for (const x of $$('.skey.open', art)) x.classList.remove('open'); selName(art, was ? null : j); if (was) return; for (const x of $$(`[data-ap="${j}"]`, art)) { x.classList.add('sel'); if (x.classList.contains('skey') && (!hide || t.classList.contains('skey'))) x.classList.add('open'); } });
  on(el, 'click', '[data-photo]', async (e, t) => { const a = (await photos)?.[+t.dataset.photo]; if (!a) { toast('The lab photo could not be loaded. Check your connection and try again.'); return; } openViewer([{ src: () => D.imgURL(a.img), key: a.img, cap: `Model ${a.model} (${a.part}) · ${a.view}`, alt: `${a.region}, ${a.view}` }], { covers: true, title: 'Lab photo' }); });
  if (key) setTimeout(() => el.querySelector('#pl-' + CSS.escape(key))?.scrollIntoView({ block: 'start' }), 60);
  return undefined;
}
