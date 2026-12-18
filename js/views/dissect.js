// Virtual dissection: a limb region with real scanned muscles, vessels and bones (BodyParts3D), the parts the scan lacks
// from the open atlas Z-Anatomy (GEO src 'z'), and nerves and a few arteries drawn along their course (src 'd').
// Explore (tap, remove, peel a layer, isolate a group), a tour group by group, and a quiz.
// What is said about a muscle comes from the lecture notes (../lab3d/body.info.js); the page adds nothing of its own.
import { html, mount, icon, on, $, $$, shuffle, rich } from '../ui.js';
import { createStage, loadBones, webglOK, KINDS } from '../lab3d/engine.js';
import { BODY } from '../lab3d/body.js';
import { GEO } from '../lab3d/body.geo.js';
import { INFO } from '../lab3d/body.info.js';

export const CREDIT = 'BodyParts3D, © The Database Center for Life Science, licensed under CC Attribution 4.0 International';
const tint = (i) => `hsl(${2 + ((i * 5) % 14)}, ${46 + ((i * 7) % 12)}%, ${43 + ((i * 11) % 15)}%)`;
export const CREDIT_Z = 'Z-Anatomy, the libre 3D atlas of anatomy, CC BY-SA 4.0';
const KCOL = { bone: KINDS.bone[1], artery: KINDS.artery[1], vein: KINDS.vein[1], lig: '#C9D3D8', nerve: KINDS.nerve[1] };
const KNAME = { bone: 'Bone', muscle: 'Muscle', artery: 'Artery', vein: 'Vein', lig: 'Ligament or fascia', nerve: 'Nerve' };
const LAYERS = [['muscle', 'Muscles'], ['nerve', 'Nerves'], ['artery', 'Arteries'], ['vein', 'Veins'], ['lig', 'Ligaments'], ['bone', 'Bones']];
const SRC = { z: ['Z-Anatomy', 'Not in the scan: a real model from the open atlas Z-Anatomy (CC BY-SA 4.0), fitted onto the scan'], d: ['drawn', 'Not in the scan: drawn along its course on the scanned parts'] };

export function bodyParts(r) {
  const info = INFO[r.id] || {};
  return Object.entries(GEO[r.id] || {}).map(([id, g], i) => {
    const ctx = g.group === 'ctx';
    return { id, name: r.names[id] || id, kind: g.kind, group: g.group, layer: g.layer || 0, mesh: id, shapes: [], info: info[id] || null, src: g.src || '',
      color: g.kind === 'muscle' ? (ctx ? '#8C7A76' : tint(i)) : KCOL[g.kind], opacity: ctx ? 0.28 : 1, pick: !ctx, ctx };
  });
}

export async function render(el, r) {
  const k = BODY.findIndex((x) => x.id === r.id);
  const parts = bodyParts(r); const byId = new Map(parts.map((p) => [p.id, p]));
  const listed = parts.filter((p) => !p.ctx); const muscles = listed.filter((p) => p.kind === 'muscle');
  const maxLayer = Math.max(1, ...muscles.map((p) => p.layer));
  const groups = r.groups.filter(([g]) => listed.some((p) => p.group === g)); const gname = Object.fromEntries(r.groups);
  const kinds = LAYERS.filter(([x]) => parts.some((p) => p.kind === x));
  const axisBones = Object.entries(GEO[r.id]).filter(([id, g]) => g.kind === 'bone' && !['ribs', 'spine', 'sacrum'].includes(id)).map(([, g]) => g.c);
  const mid = [0, 2].map((i) => axisBones.reduce((a, c) => a + c[i], 0) / Math.max(1, axisBones.length));
  const walled = r.id === 'shoulder-arm'; // the chest wall closes the inner side: look at a part near the trunk from the front or the back, not through the ribs
  const facing = (id) => { const c = GEO[r.id][id]?.c; if (!c) return 0; let dx = c[0] - mid[0]; const dz = c[2] - mid[1]; if (walled && dx > 0) dx *= 0.2; return -Math.atan2(dx, dz || 1e-3); }; // turn of the model that brings this part to the front
  const turnTo = (id) => { st?.view(-0.05, facing(id), undefined); };
  mount(el, html`<p><a href="#/3d">${icon('left')} All 3D models</a></p>
    <div><p class="deyebrow">Virtual dissection</p><h1 style="margin:.1em 0 .2em">${r.title}</h1><p class="muted" style="margin:0;max-width:74ch">${r.side} Drag to turn, pinch or scroll to zoom, drag with two fingers to move it.</p></div>
    <div class="seg" role="group" aria-label="Mode" id="modes" style="margin-top:16px"><button data-m="explore" aria-pressed="true">Dissect</button><button data-m="tour" aria-pressed="false">Group by group</button><button data-m="quiz" aria-pressed="false">Quiz me</button></div>
    <div class="split3d dis">
      <div><div class="three tall" id="stage" role="application" aria-label="3D model: ${r.title}. The list of parts below gives the same information without the picture.">
        <div class="hint" id="hint">Loading the model…</div>
        <div class="vbtns">${r.views.map(([t], i) => html`<button class="btn sm" data-v="${i}">${t}</button>`)}</div>
      </div>
      <div id="tools">
        <div class="peel"><button class="btn" id="peel">${icon('cube')} Peel a layer</button><button class="btn ghost" id="unpeel" disabled>Put it back</button><span class="small muted" id="peelT"></span></div>
        <div class="chips wrap" id="layers" role="group" aria-label="Show or hide" style="margin-top:10px">${kinds.map(([x, t]) => html`<button class="chip" data-k="${x}" aria-pressed="true"><i class="dot" style="background:${x === 'muscle' ? KINDS.muscle[1] : KCOL[x]}"></i>${t}</button>`)}</div>
      </div></div>
      <aside class="card" id="panel" aria-live="polite"></aside>
    </div>
    <section class="section"><div class="spread"><h2 style="margin:0">Every part</h2><label class="search" style="flex:1;max-width:340px">${icon('search')}<input type="search" id="find" placeholder="Find a muscle, nerve, artery, bone…" aria-label="Find a part"></label></div>
      <div id="list" style="margin-top:12px">${groups.map(([g, t]) => html`<div class="dgroup" data-g="${g}"><div class="dgh"><b>${t}</b><button class="btn ghost sm" data-iso="${g}" aria-pressed="false">Only these</button></div><div class="chips wrap">${listed.filter((p) => p.group === g).map((p) => html`<button class="chip" data-n="${p.id}"><i class="dot" style="background:${p.color}"></i>${p.name}</button>`)}</div></div>`)}</div>
      <p class="small muted" style="margin-top:14px">The muscles, vessels and bones are real: they come from a scan of a human body (${CREDIT}; the meshes were cut to the region and simplified). The scan does not hold every structure. The parts tagged “Z-Anatomy” are real models from the open atlas ${CREDIT_Z}, fitted onto the scan. The nerves and the arteries tagged “drawn” are not in the scan: they are drawn along their course on the scanned parts. This model is shared under CC BY-SA 4.0. What is written about each muscle comes from lectures ${r.lecs.join(' and ')}.</p></section>
    <div class="spread section">${k > 0 ? html`<a class="btn" href="#/3d/${BODY[k - 1].id}">${icon('left')} ${BODY[k - 1].title}</a>` : html`<span></span>`}${k < BODY.length - 1 ? html`<a class="btn" href="#/3d/${BODY[k + 1].id}">${BODY[k + 1].title} ${icon('right')}</a>` : ''}</div>`);

  const stageEl = $('#stage', el); const panel = $('#panel', el); const hint = $('#hint', el);
  const pack = webglOK() ? await loadBones(r.id, 'body') : null;
  if (!stageEl.isConnected) return undefined; // the student left while the model was loading
  let st = null;
  if (pack) { try { st = createStage(stageEl, { parts, glow: '#7CF2D6', view: { near: 0.25, ...r.view } }, { onPick: (pid) => onPick(pid), bones: pack }); } catch (e) { console.warn(e); } }
  if (!st) { hint.textContent = ''; stageEl.insertAdjacentHTML('afterbegin', `<p style="color:#fff;padding:20px">${webglOK() ? 'The model could not be loaded. Check your connection and open the page again.' : '3D is not available on this browser.'} The list of parts below still works.</p>`); }

  // what is shown: layers (kinds), peeled muscle layers, parts removed one by one, and an optional single group
  const off = new Set(); const removed = new Set(); let cut = 0; let iso = null; let sel = null; let ghost = false; // ghost: the other muscles go see-through so a deep one chosen from the list can be seen
  let mode = 'explore'; let quiz = null; const score = { r: 0, n: 0 };
  const vis = (p) => !off.has(p.kind) && !removed.has(p.id) && !(p.kind === 'muscle' && !p.ctx && p.layer <= cut) && !(p.ctx && cut > 0);
  function apply() {
    st?.show(vis);
    st?.paint((p) => (p.id === sel ? 2 : iso && p.group !== iso && p.kind !== 'bone' ? 0 : ghost && (p.kind === 'muscle' || p.kind === 'lig') ? 4 : 1));
    st?.labelsFor((p) => p.id === sel);
    $('#unpeel', el).disabled = cut === 0; $('#peel', el).disabled = cut >= maxLayer;
    $('#peelT', el).textContent = cut === 0 ? '' : cut >= maxLayer ? 'All muscles removed' : `${cut} ${cut === 1 ? 'layer' : 'layers'} removed`;
    for (const b of $$('[data-n]', el)) { const p = byId.get(b.dataset.n); b.classList.toggle('gone', !vis(p)); b.setAttribute('aria-pressed', String(p.id === sel)); }
    for (const b of $$('[data-iso]', el)) b.setAttribute('aria-pressed', String(b.dataset.iso === iso));
  }
  const srcLine = (p) => (p.info?.lec ? html`<p class="small" style="margin:10px 0 0"><a href="#/lecture/${p.info.lec}">Lecture ${p.info.lec}${p.info.s ? `, slide ${p.info.s}` : ''}</a></p>` : '');
  const infoHTML = (p) => html`<h2 style="margin-top:0">${p.name}</h2><span class="pill" style="background:${p.color};color:${p.kind === 'muscle' || p.kind === 'artery' || p.kind === 'vein' ? '#fff' : '#111'}">${p.kind === 'muscle' ? gname[p.group] : KNAME[p.kind]}</span>${SRC[p.src] ? html` <span class="pill" title="${SRC[p.src][1]}">${SRC[p.src][0]}</span>` : ''}
    ${p.info?.rows?.length ? html`<dl style="margin:12px 0 0">${p.info.rows.map(([h, t]) => html`<dt class="small muted">${h}</dt><dd style="margin:0 0 8px">${rich(t)}</dd>`)}</dl>` : ''}${p.info?.note ? html`<p class="small" style="margin:8px 0 0">${rich(p.info.note)}</p>` : ''}${srcLine(p)}`;
  const removedHTML = () => (removed.size ? html`<div style="margin-top:14px"><p class="small muted" style="margin:0 0 6px">Removed (${removed.size})</p><div class="chips wrap">${[...removed].map((id) => html`<button class="chip" data-back="${id}">${icon('plus')} ${byId.get(id).name}</button>`)}</div></div>` : '');
  function home() {
    mount(panel, html`<h2 style="margin-top:0">Dissect it yourself</h2>
      <ul class="tips"><li><b>Tap</b> a muscle, nerve, vessel or bone to see what it is.</li><li><b>Remove</b> it to see what lies under it, or use <b>Peel a layer</b> to take off everything on the surface at once.</li><li><b>Only these</b> in the list below shows one group on the bones.</li></ul>
      ${removed.size || cut || iso || off.size ? html`<button class="btn" data-act="reset">${icon('refresh')} Put everything back</button>` : ''}${removedHTML()}`);
  }
  function select(id, fly) {
    sel = id; const p = byId.get(id); ghost = !!(fly && p && p.kind !== 'bone'); if (!p) { sel = null; apply(); return home(); }
    if (!vis(p)) { removed.delete(id); off.delete(p.kind); $(`[data-k="${p.kind}"]`, el)?.setAttribute('aria-pressed', 'true'); if (p.kind === 'muscle' && p.layer <= cut) cut = p.layer - 1; }
    if (iso && p.group !== iso && p.kind !== 'bone') iso = null;
    apply(); hint.textContent = p.name; if (fly) { turnTo(id); setTimeout(() => { if (sel === id) st?.focus(id); }, 520); }
    mount(panel, html`${infoHTML(p)}<div class="row" style="margin-top:14px">${p.kind !== 'bone' ? html`<button class="btn primary" data-act="remove">${icon('x')} Remove</button>` : ''}<button class="btn" data-act="iso">${iso === p.group ? 'Show the rest' : `Only ${p.kind === 'muscle' ? 'this group' : (gname[p.group] || '').toLowerCase()}`}</button><button class="btn ghost" data-act="close">Close</button></div>${removedHTML()}`);
  }
  function onPick(pid) {
    if (mode === 'quiz') return answer(pid);
    if (mode === 'tour') return tourPick(pid);
    select(pid === sel ? null : pid, false);
  }
  function setMode(m) {
    mode = m; quiz = null; sel = null; ghost = false; $$('#modes button', el).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.m === m)));
    $('#tools', el).hidden = m !== 'explore';
    if (m === 'explore') { apply(); st?.focus(null); hint.textContent = st ? 'Tap a part' : ''; home(); }
    if (m === 'tour') tour(0);
    if (m === 'quiz') nextQ();
  }

  // ---- group by group
  const stops = groups.filter(([g]) => g !== 'bones');
  let ti = 0; let tsel = null;
  function tour(i) {
    ti = i; tsel = null; const [g, t] = stops[i]; const mine = listed.filter((p) => p.group === g);
    st?.show((p) => p.kind === 'bone' || p.group === g); st?.paint(() => 1); st?.labelsFor(() => false); st?.focus(null); hint.textContent = t;
    if (st && mine.some((p) => p.kind === 'muscle')) { const ys = mine.map((p) => facing(p.id)); st.view(-0.05, Math.atan2(ys.reduce((a, y) => a + Math.sin(y), 0), ys.reduce((a, y) => a + Math.cos(y), 0))); } else st?.view();
    mount(panel, html`<p class="deyebrow">Group ${i + 1} of ${stops.length}</p><h2 style="margin-top:4px">${t}</h2>
      <div class="tlist">${mine.map((p) => html`<button class="titem" data-t="${p.id}"><i class="dot" style="background:${p.color}"></i><span><b>${p.name}</b>${brief(p) ? html`<span class="small muted">${rich(brief(p))}</span>` : ''}</span></button>`)}</div>
      <div class="row" style="margin-top:12px"><button class="btn" data-ts="${i - 1}" ${i === 0 ? 'disabled' : ''}>${icon('left')} Back</button><button class="btn primary" data-ts="${i + 1}" ${i === stops.length - 1 ? 'disabled' : ''}>Next ${icon('right')}</button></div>`);
  }
  const row = (p, h) => p.info?.rows?.find(([x]) => x === h)?.[1] || '';
  const brief = (p) => [row(p, 'Nerve') && `Nerve: ${row(p, 'Nerve')}`, row(p, 'Action') && `Action: ${row(p, 'Action')}`].filter(Boolean).join(' · ');
  function tourPick(pid) {
    const p = byId.get(pid); if (!p || p.group !== stops[ti][0]) return;
    tsel = tsel === pid ? null : pid; st?.paint((x) => (x.id === tsel ? 2 : 1)); st?.labelsFor((x) => x.id === tsel); hint.textContent = tsel ? p.name : stops[ti][1];
    for (const b of $$('[data-t]', el)) b.setAttribute('aria-pressed', String(b.dataset.t === tsel));
  }

  // ---- quiz: find it, name it, its nerve, its action
  const pool = listed.filter((p) => p.kind === 'muscle' || (p.kind !== 'vein' && !/cut\)|Other|branches|around/.test(p.name)));
  const facts = (h) => muscles.filter((p) => row(p, h));
  function showFor(t) { st?.show((p) => p.id === t.id || p.kind === 'bone' || (!p.ctx && p.kind === 'muscle' && p.layer >= (t.kind === 'muscle' ? t.layer : 99)) || (t.kind !== 'muscle' && p.kind === t.kind)); }
  function nextQ() {
    const types = ['tap', 'name', 'name']; if (facts('Nerve').length >= 4) types.push('Nerve', 'Nerve'); if (facts('Action').length >= 4) types.push('Action');
    let type = shuffle(types)[0]; if (!st && (type === 'tap' || type === 'name')) type = facts('Nerve').length >= 4 ? 'Nerve' : 'name';
    const t = shuffle(type === 'Nerve' || type === 'Action' ? facts(type) : pool)[0]; quiz = { t, type }; sel = null;
    showFor(t); st?.labelsFor(() => false); st?.paint((p) => (type !== 'tap' && p.id === t.id ? 2 : 1)); if (type === 'tap') { st?.focus(null); } else { turnTo(t.id); setTimeout(() => { if (quiz?.t === t) st?.focus(t.id, 0.62); }, 520); }
    const head = html`<h2 style="margin-top:0">Quiz · ${score.r}/${score.n}</h2>`;
    if (type === 'tap') { mount(panel, html`${head}<p>Tap the <b>${t.name}</b> in the model. Turn it if you need to.</p><button class="btn ghost sm" id="skip">Show me</button>`); hint.textContent = `Tap the ${t.name}`; }
    else if (type === 'name') {
      const same = pool.filter((p) => p.id !== t.id && p.kind === t.kind && p.group === t.group); const near = pool.filter((p) => p.id !== t.id && p.kind === t.kind && p.group !== t.group); const far = pool.filter((p) => p.kind !== t.kind);
      const opts = shuffle([t, ...[...shuffle(same), ...shuffle(near), ...shuffle(far)].slice(0, 3)]);
      mount(panel, html`${head}<p>${st ? 'What is the glowing part?' : 'Which one is this?'}</p><div class="qopts">${opts.map((o) => html`<button class="btn" data-qa="${o.id}">${o.name}</button>`)}</div>`); hint.textContent = 'Name the glowing part';
    } else {
      const right = row(t, type); const others = [...new Set(facts(type).map((p) => row(p, type)).filter((x) => x !== right))];
      const opts = shuffle([right, ...shuffle(others).slice(0, 3)]); quiz.right = right;
      mount(panel, html`${head}<p>${type === 'Nerve' ? html`Which nerve supplies <b>${t.name}</b>?` : html`What is the action of <b>${t.name}</b>?`}</p><div class="qopts">${opts.map((o, i) => html`<button class="btn" data-qf="${i}">${rich(o)}</button>`)}</div>`); quiz.opts = opts; hint.textContent = t.name;
    }
    $('#skip', el)?.addEventListener('click', () => answer(null));
  }
  function answer(pid, fact) {
    if (!quiz) return; const { t, type } = quiz; if ((type === 'Nerve' || type === 'Action') && fact === undefined) return;
    const ok = fact !== undefined ? fact === quiz.right : pid === t.id; score.n++; if (ok) score.r++;
    showFor(t); if (pid && byId.get(pid)) st?.show((p) => p.id === pid || p.id === t.id || p.kind === 'bone' || (!p.ctx && p.kind === 'muscle' && p.layer >= t.layer));
    st?.labelsFor((p) => p.id === t.id || p.id === pid); st?.paint((p) => (p.id === t.id ? 2 : p.id === pid ? 3 : 1)); turnTo(t.id); setTimeout(() => st?.focus(t.id, 0.62), 520);
    const wrong = fact !== undefined ? 'Not quite' : pid ? `Not quite: that is ${byId.get(pid).name}` : 'Here it is';
    mount(panel, html`<p class="pill ${ok ? 'ok' : 'bad'}" style="margin:0 0 10px">${ok ? 'Correct' : wrong} · ${score.r}/${score.n}</p>${infoHTML(t)}<button class="btn primary" id="nq" style="margin-top:12px">Next ${icon('right')}</button>`);
    quiz = null; hint.textContent = t.name; $('#nq', el).addEventListener('click', nextQ);
  }

  on(el, 'click', '[data-m]', (e, t) => setMode(t.dataset.m));
  on(el, 'click', '[data-v]', (e, t) => { const v = r.views[+t.dataset.v]; st?.focus(null); st?.view(v[1], v[2]); });
  on(el, 'click', '[data-k]', (e, t) => { const x = t.dataset.k; if (off.has(x)) off.delete(x); else off.add(x); t.setAttribute('aria-pressed', String(!off.has(x))); if (sel && !vis(byId.get(sel))) { sel = null; home(); } apply(); });
  on(el, 'click', '#peel', () => { cut = Math.min(maxLayer, cut + 1); if (sel && !vis(byId.get(sel))) sel = null; apply(); if (!sel) home(); });
  on(el, 'click', '#unpeel', () => { cut = Math.max(0, cut - 1); apply(); if (!sel) home(); });
  on(el, 'click', '[data-n]', (e, t) => { if (mode !== 'explore') setMode('explore'); select(t.dataset.n, true); stageEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); });
  on(el, 'click', '[data-iso]', (e, t) => { if (mode !== 'explore') setMode('explore'); iso = iso === t.dataset.iso ? null : t.dataset.iso; sel = null; apply(); home(); stageEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); });
  on(el, 'click', '[data-back]', (e, t) => { removed.delete(t.dataset.back); apply(); if (sel) select(sel, false); else home(); });
  on(el, 'click', '[data-act]', (e, t) => {
    const a = t.dataset.act; const p = byId.get(sel);
    if (a === 'remove' && p) { removed.add(p.id); sel = null; ghost = false; apply(); home(); hint.textContent = `${p.name} removed`; }
    if (a === 'iso' && p) { iso = iso === p.group ? null : p.group; select(p.id, false); }
    if (a === 'close') { sel = null; ghost = false; apply(); home(); hint.textContent = 'Tap a part'; }
    if (a === 'reset') { removed.clear(); off.clear(); cut = 0; iso = null; sel = null; ghost = false; $$('[data-k]', el).forEach((b) => b.setAttribute('aria-pressed', 'true')); apply(); st?.focus(null); home(); }
  });
  on(el, 'click', '[data-ts]', (e, t) => tour(Number(t.dataset.ts)));
  on(el, 'click', '[data-t]', (e, t) => { tourPick(t.dataset.t); if (tsel) st?.focus(tsel); else st?.focus(null); });
  on(el, 'click', '[data-qa]', (e, t) => answer(t.dataset.qa));
  on(el, 'click', '[data-qf]', (e, t) => answer(null, quiz?.opts?.[+t.dataset.qf]));
  $('#find', el).addEventListener('input', (e) => { const q = e.target.value.trim().toLowerCase(); for (const g of $$('.dgroup', el)) { let any = false; for (const b of $$('[data-n]', g)) { const hit = !q || b.textContent.toLowerCase().includes(q); b.hidden = !hit; any ||= hit; } g.hidden = !any; } });
  setMode('explore');
  el.__stage = st; // for the thumbnail maker and tests
  return () => { st?.destroy(); };
}
