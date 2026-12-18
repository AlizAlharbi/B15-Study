// 3D models: a set of small models built from the lectures. Every model has the same four tools:
// explore (tap a part), layers, step by step, and a quiz. The models themselves are data in ../lab3d/scenes.js.
import { html, mount, icon, on, $, $$, shuffle, rich } from '../ui.js';
import { createStage, loadBones, webglOK, KINDS, colorOf } from '../lab3d/engine.js';
import { SCENES, ZPARTS } from '../lab3d/scenes.js';
import { render as plexusPage } from './plexus3d.js';
import { BODY } from '../lab3d/body.js';

const LEGACY = { id: 'brachial-plexus', title: 'Brachial plexus', region: 'Upper limb', lec: '6.04', teaser: 'Roots, trunks, divisions, cords and branches. Build it level by level and see each injury.', n: 30 };
const ALL = () => [LEGACY, ...SCENES];
const REGIONS = ['Upper limb', 'Lower limb', 'Back'];

export async function render(el, params) {
  const id = params[0];
  if (id === LEGACY.id) { // the first model keeps its own page
    const box = document.createElement('div'); mount(el, html`<p><a href="#/3d">${icon('left')} All 3D models</a></p>`); el.append(box);
    return plexusPage(box);
  }
  const body = BODY.find((b) => b.id === id);
  if (body) return (await import('./dissect.js')).render(el, body);
  const sc = SCENES.find((s) => s.id === id);
  if (!sc) return hub(el);
  return scenePage(el, sc, sc.bones && webglOK() ? await loadBones(sc.id) : null);
}

function hub(el) {
  const all = ALL();
  mount(el, html`<header class="phead"><h1>3D models</h1><p class="muted" style="max-width:70ch">Turn each model, tap a part to see what it is, then let it walk you through step by step or quiz you. The bones are real: they come from a scanned human skeleton. The muscles, nerves, vessels and ligaments are drawn over them from the lecture each model belongs to, so their positions and relations are right but their shapes are simplified. The virtual dissection is different: its muscles and vessels are real scans, with real joints, ligaments and menisci from the open atlas Z-Anatomy and the nerves drawn along their course.</p></header>
    <a class="card link" href="#/models" style="display:block;margin-top:18px"><b>${icon('cube')} Lab models in 3D</b><br><span class="muted small">The 15 specimens of the anatomy lab rebuilt in 3D, with a pin on every structure the lab photos label, a spot test, past OSPE questions and an atlas.</span></a>
    <nav class="chips section" aria-label="Jump to"><a class="chip" href="#m3-dissect" data-m3j="dissect">Virtual dissection <small>${BODY.length}</small></a>${REGIONS.filter((r) => all.some((s) => s.region === r)).map((r, i) => html`<a class="chip" href="#m3-${i}" data-m3j="${i}">${r} <small>${all.filter((s) => s.region === r).length}</small></a>`)}</nav>
    <section class="section" id="m3-dissect"><h2>Virtual dissection <span class="count-pill">${BODY.length}</span></h2><p class="muted" style="max-width:70ch;margin-top:-4px">Real scanned muscles, arteries and veins on the real bones, now with the nerves, latissimus dorsi, the joint capsules, ligaments and menisci. Take a muscle off to see what lies under it, peel layer by layer, and get quizzed on names, nerves and actions.</p>
      <div class="grid m3d">${BODY.map((s) => html`<a class="card link deck" href="#/3d/${s.id}"><img src="icons/3d/${s.id}.webp" alt="" loading="lazy"><span class="deckt"><b>${s.title}</b><span class="muted small">${s.teaser}</span><span class="small m3d-l">Lectures ${s.lecs.join(', ')}</span></span></a>`)}</div></section>
    ${REGIONS.filter((r) => all.some((s) => s.region === r)).map((r, i) => html`<section class="section" id="m3-${i}"><h2>${r} <span class="count-pill">${all.filter((s) => s.region === r).length}</span></h2>
      <div class="grid m3d">${all.filter((s) => s.region === r).map((s) => html`<a class="card link deck" href="#/3d/${s.id}"><img src="icons/3d/${s.id}.webp" alt="" loading="lazy"><span class="deckt"><b>${s.title}</b><span class="muted small">${s.teaser}</span><span class="small m3d-l">Lecture ${s.lec}</span></span></a>`)}</div></section>`)}`);
  el.addEventListener('click', (e) => { const t = e.target.closest('[data-m3j]'); if (!t) return; e.preventDefault(); el.querySelector('#m3-' + t.dataset.m3j)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  for (const im of $$('.m3d img', el)) im.addEventListener('error', () => { im.replaceWith(Object.assign(document.createElement('span'), { className: 'm3d-ph' })); });
}

function scenePage(el, sc, bones) {
  const all = ALL(); const k = all.findIndex((s) => s.id === sc.id);
  const kinds = [...new Set(sc.parts.map((p) => p.kind))].filter((x) => KINDS[x]);
  const listed = sc.parts.filter((p) => p.list !== false && (p.shapes.length || bones));
  const views = sc.views || [['Front', 0, 0], ['Side', 0, 1.35], ['Back', 0, Math.PI], ['Top', 1.2, 0]];
  mount(el, html`<p><a href="#/3d">${icon('left')} All 3D models</a></p>
    <div class="spread"><div><h1 style="margin-bottom:.2em">${sc.title}</h1><p class="muted" style="margin:0;max-width:74ch">${sc.side} Drag to turn, pinch or scroll to zoom, tap a part.</p></div></div>
    <div class="seg" role="group" aria-label="Mode" id="modes" style="margin-top:16px"><button data-m="explore" aria-pressed="true">Explore</button>${sc.steps?.length ? html`<button data-m="steps" aria-pressed="false">Step by step</button>` : ''}<button data-m="quiz" aria-pressed="false">Quiz me</button></div>
    <div class="split3d">
      <div><div class="three" id="stage" role="application" aria-label="3D model: ${sc.title}. The list of parts below gives the same information without the picture.">
        <div class="hint" id="hint">Tap a part</div>
        <div class="vbtns">${views.map(([t], i) => html`<button class="btn sm" data-v="${i}">${t}</button>`)}<button class="btn sm" id="vLbl" aria-pressed="true">Labels</button></div>
      </div>
      <div class="chips wrap" id="layers" role="group" aria-label="Layers" style="margin-top:10px">${kinds.map((x) => html`<button class="chip" data-k="${x}" aria-pressed="true"><i class="dot" style="background:${KINDS[x][1]}"></i>${KINDS[x][0]}</button>`)}</div></div>
      <aside class="card" id="panel" aria-live="polite"></aside>
    </div>
    <section class="section"><h2>Every part</h2><div class="chips wrap" id="list">${listed.map((p) => html`<button class="chip" data-n="${p.id}"><i class="dot" style="background:${colorOf(p)}"></i>${p.name}</button>`)}</div>
      ${sc.hy ? html`<div class="note info" style="margin-top:14px"><b>High-yield:</b> ${rich(sc.hy)}</div>` : ''}
      <p class="small muted" style="margin-top:12px">Built from ${sc.src}. ${bones ? 'The bones are real scans (BodyParts3D, © The Database Center for Life Science, licensed under CC Attribution 4.0 International). ' + (ZPARTS[sc.id] ? `The ${ZPARTS[sc.id].map((id) => sc.parts.find((x) => x.id === id)?.name.toLowerCase()).filter(Boolean).join(', ')} are real models from the open atlas Z-Anatomy (CC BY-SA 4.0), fitted onto the scanned bones; this model is shared under CC BY-SA 4.0. The other soft parts are drawn.` : 'The soft parts are drawn, not scanned.') : 'A drawing in 3D, not to scale.'}</p></section>
    <div class="spread section">${k > 0 ? html`<a class="btn" href="#/3d/${all[k - 1].id}">${icon('left')} ${all[k - 1].title}</a>` : html`<span></span>`}${k < all.length - 1 ? html`<a class="btn" href="#/3d/${all[k + 1].id}">${all[k + 1].title} ${icon('right')}</a>` : ''}</div>`);

  const stageEl = $('#stage', el); const panel = $('#panel', el); const hint = $('#hint', el);
  const byId = new Map(sc.parts.map((p) => [p.id, p]));
  let st = null;
  if (webglOK()) { try { st = createStage(stageEl, sc, { onPick: (pid) => onPick(pid), bones }); } catch (e) { console.warn(e); } }
  if (!st) stageEl.insertAdjacentHTML('afterbegin', '<p style="color:#fff;padding:20px">3D is not available on this browser. Use the list of parts below.</p>');
  const off = new Set(); // hidden layers
  const applyLayers = () => st?.show((p) => !off.has(p.kind));

  const infoHTML = (p) => html`<h2 style="margin-top:0">${p.name}</h2><span class="pill" style="background:${colorOf(p)};color:#111">${p.tag || KINDS[p.kind]?.[0].replace(/s$/, '').replace(/ie$/, 'y') || ''}</span>
    <dl style="margin:12px 0 0">${(p.info || []).map(([h, t]) => html`<dt class="small muted">${h}</dt><dd style="margin:0 0 8px">${rich(t)}</dd>`)}</dl>${p.note ? html`<p class="small">${rich(p.note)}</p>` : ''}`;

  let mode = 'explore'; let quiz = null; let stepT = 0; const score = { r: 0, n: 0 };
  function onPick(pid) {
    const p = byId.get(pid); if (!p) return;
    if (mode === 'quiz') return answer(pid);
    if (mode === 'steps') return;
    st?.paint((x) => (x.id === pid ? 2 : 1)); hint.textContent = p.name; mount(panel, infoHTML(p));
  }
  function setMode(m) {
    mode = m; clearTimeout(stepT); quiz = null; $$('#modes button', el).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.m === m)));
    $('#layers', el).hidden = m !== 'explore'; st?.labelsFor(() => true); st?.paint(() => 1);
    if (m === 'explore') { applyLayers(); hint.textContent = 'Tap a part'; mount(panel, html`<h2 style="margin-top:0">Explore</h2><p>${rich(sc.intro)}</p><p class="small muted">Tap any part in the model or in the list below. Use the coloured buttons under the model to hide a layer, for example the muscles, and see what lies under it.</p>`); }
    if (m === 'steps') step(0);
    if (m === 'quiz') { st?.show(() => true); nextQ(); }
  }
  function step(i) {
    const S = sc.steps; const s = S[i]; clearTimeout(stepT);
    const show = s.show ? new Set(s.show) : null; const hi = new Set(s.hi || []);
    st?.show((p) => !show || show.has(p.id) || hi.has(p.id));
    st?.paint((p) => (hi.has(p.id) ? (s.red ? 3 : 2) : s.fade && hi.size ? 0 : 1));
    st?.labelsFor((p) => !hi.size || hi.has(p.id));
    if (s.view && st) st.view(s.view[0], s.view[1], s.view[2] ? st.home.dist * s.view[2] : st.home.dist);
    hint.textContent = s.t;
    mount(panel, html`<p class="eyebrow" style="margin:0">Step ${i + 1} of ${S.length}</p><h2 style="margin-top:4px">${s.t}</h2><p>${rich(s.text)}</p>
      <div class="row"><button class="btn" data-s="${i - 1}" ${i === 0 ? 'disabled' : ''}>${icon('left')} Back</button><button class="btn primary" data-s="${i + 1}" ${i === S.length - 1 ? 'disabled' : ''}>Next ${icon('right')}</button>${i === 0 ? html`<button class="btn ghost" data-auto>${icon('play')} Play all</button>` : ''}</div>`);
  }
  const pool = sc.parts.filter((p) => p.quiz !== false && p.kind !== 'space');
  function nextQ() {
    const t = shuffle(pool)[0]; const type = st && Math.random() < 0.5 ? 'tap' : 'name'; quiz = { t, type };
    st?.labelsFor(() => false); st?.paint((p) => (type === 'name' && p.id === t.id ? 2 : 1));
    if (type === 'tap') { mount(panel, html`<h2 style="margin-top:0">Quiz · ${score.r}/${score.n}</h2><p>Tap the <b>${t.name}</b> in the model.</p><button class="btn ghost sm" id="skip">Show me</button>`); hint.textContent = `Tap the ${t.name}`; }
    else {
      const same = pool.filter((p) => p.id !== t.id && p.kind === t.kind); const others = pool.filter((p) => p.id !== t.id && p.kind !== t.kind);
      const opts = shuffle([t, ...[...shuffle(same), ...shuffle(others)].slice(0, 3)]);
      mount(panel, html`<h2 style="margin-top:0">Quiz · ${score.r}/${score.n}</h2><p>${st ? 'What is the glowing part?' : `Which of these is described: ${(t.info?.[0]?.[1] || '').replace(/\*\*/g, '')}`}</p><div style="display:grid;gap:8px">${opts.map((o) => html`<button class="btn" style="justify-content:flex-start;text-align:start" data-qa="${o.id}">${o.name}</button>`)}</div>`);
      hint.textContent = 'Name the glowing part';
    }
    $('#skip', el)?.addEventListener('click', () => answer(null));
  }
  function answer(pid) {
    if (!quiz) return; const ok = pid === quiz.t.id; score.n++; if (ok) score.r++;
    st?.labelsFor((p) => p.id === quiz.t.id || p.id === pid); st?.paint((p) => (p.id === quiz.t.id ? 2 : p.id === pid ? 3 : 1));
    mount(panel, html`<p class="pill ${ok ? 'ok' : 'bad'}" style="margin:0">${ok ? 'Correct' : pid ? `Not quite: that is the ${byId.get(pid).name}` : 'Here it is'} · ${score.r}/${score.n}</p>${infoHTML(quiz.t)}<button class="btn primary" id="nq" style="margin-top:10px">Next ${icon('right')}</button>`);
    quiz = null; $('#nq', el).addEventListener('click', nextQ);
  }

  on(el, 'click', '[data-m]', (e, t) => setMode(t.dataset.m));
  on(el, 'click', '[data-s]', (e, t) => step(Number(t.dataset.s)));
  on(el, 'click', '[data-auto]', () => { let i = 0; const go = () => { step(i); if (++i < sc.steps.length) stepT = setTimeout(go, 5200); }; go(); });
  on(el, 'click', '[data-qa]', (e, t) => answer(t.dataset.qa));
  on(el, 'click', '[data-v]', (e, t) => { const v = views[+t.dataset.v]; st?.view(v[1], v[2]); });
  on(el, 'click', '#vLbl', (e, t) => { const now = t.getAttribute('aria-pressed') !== 'true'; t.setAttribute('aria-pressed', String(now)); st?.setLabels(now); });
  on(el, 'click', '[data-k]', (e, t) => { const x = t.dataset.k; if (off.has(x)) off.delete(x); else off.add(x); t.setAttribute('aria-pressed', String(!off.has(x))); applyLayers(); });
  on(el, 'click', '[data-n]', (e, t) => { if (mode !== 'explore') setMode('explore'); const p = byId.get(t.dataset.n); if (off.has(p.kind)) { off.delete(p.kind); $(`[data-k="${p.kind}"]`, el)?.setAttribute('aria-pressed', 'true'); applyLayers(); } onPick(p.id); stageEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); });
  setMode('explore');
  // for the thumbnail maker and tests
  el.__stage = st;
  return () => { clearTimeout(stepT); st?.destroy(); };
}
