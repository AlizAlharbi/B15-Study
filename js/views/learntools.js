// Learn tools, each built from the lecture notes with the lecture and slide shown on every item:
//   nerves     - nerve injury trainer (nerves.json): course, muscles, skin, injury site → sign; quiz both ways
//   muscles    - muscle drill (muscles.json): origin, insertion, nerve, action, asked one field at a time
//   dermatomes - dermatomes, myotomes and reflexes (derm.json), with a quiz both ways
//   labvalues  - normal ranges and key numbers (labvalues.json)
//   pathways   - step-through pathways (pathways.json)
//   compare    - "Tell them apart": every comparison table in the notes, in one place, with hide-and-reveal
//   mindmap    - one map per lecture from its notes (sections → slides → one line)
import * as store from '../store.js';
import { html, mount, icon, on, shuffle, rich, esc, pct, raw } from '../ui.js';
import { foldSections } from '../fold.js';
import { block } from './common.js';
import * as D from '../data.js';
import { link3D } from '../lab3d/specfind.js';

export const src = (lec, s, title) => html`<a class="src" href="#/lecture/${encodeURIComponent(lec)}/${s}" title="${title || ''}">${lec} · slide ${s}</a>`;
const srcs = (refs) => html`<span class="srcs">${refs.map((r) => src(r.lec, r.s))}</span>`;
const plain = (s) => String(s || '').replace(/\*\*/g, '');
const pick = (a) => a[Math.floor(Math.random() * a.length)];

export async function render(el, rest, ctx) {
  const v = ctx.view; const b = await block(); const bid = b.block.id;
  const title = (c) => b.lectures.find((l) => l.code === c)?.title || c;
  if (v === 'nerves') return nerves(el, await D.need('nerves'), bid);
  if (v === 'muscles') return muscles(el, await D.need('muscles'), bid);
  if (v === 'dermatomes') return derm(el, await D.need('derm'), await D.data('dermmap').catch(() => null), bid);
  if (v === 'labvalues') return labs(el, await D.need('labvalues'));
  if (v === 'pathways') return pathways(el, await D.need('pathways'), rest?.[0], bid);
  if (v === 'compare') return compare(el, await D.need('notes'), b, title);
  if (v === 'mindmap') return mindmap(el, await D.need('notes'), b, rest?.[0]);
}

// ------------------------------------------------------------------ nerves
// Master–detail: pick a nerve on the left; on the right its roots, course, the muscles and skin it supplies, and
// "where it can be hurt" drawn as a line from proximal to distal (tap a point for the sign and what is lost),
// with the slide pictures it comes from. Three ways to practise: the sign wall (sign → which nerve), clinic cases
// (cause + sign → nerve, then where) and a mixed quiz.
const slideImg = (lec, s) => { const m = D.manifest()?.img || {}; const c = lec.replace(/\./g, '-'); return [`ai_${c}_${s}.webp`, `sl_${c}_${s}.webp`].find((n) => m[n]) || null; };
const NCOL = ['#3D7EA6', '#C0713B', '#4A6650', '#7B5EA7', '#B8505B', '#3E8E7E', '#A88A2C', '#5C6F91'];
function nerves(el, N, bid) {
  let limb = store.get('ui:nvLimb', 'upper'); let sel = null; let pt = 0; let f = '';
  const key = 'nv:' + bid; const seenSigns = () => store.get(key, {});
  const L = () => N.filter((n) => n.limb === limb);
  const real = (x) => x && x !== '—';
  const detail = (n) => {
    const inj = n.injuries; const i0 = inj[pt] || inj[0]; const col = NCOL[N.indexOf(n) % NCOL.length];
    const pics = [...new Map(n.refs.map((r) => [r.lec + r.s, r])).values()].map((r) => ({ ...r, im: slideImg(r.lec, r.s) })).filter((r) => r.im).slice(0, 3);
    return html`<article class="nvd" style="--k:${col}"><div class="spread"><div><h2 style="margin:0">${n.name}</h2><p class="muted small" style="margin:4px 0 0">${n.origin}</p></div><span class="nvroots">${n.roots}</span></div>
      <div class="nvgrid section"><section><h3>Course</h3><p>${n.course}</p></section>
        <section><h3>Muscles it moves</h3><div class="nvchips">${n.motor.map((m) => html`<span>${m}</span>`)}</div></section>
        <section><h3>Skin it feels</h3><p>${n.skin}</p></section></div>
      ${inj.length ? html`<section class="section"><h3>Where it can be hurt</h3><p class="small muted" style="margin-top:0">From the top of the nerve down. Tap a point.</p>
        <div class="nvline" role="tablist">${inj.map((x, k) => html`<button role="tab" class="nvpt ${k === pt ? 'on' : ''}" data-pt="${k}" aria-selected="${k === pt}"><i></i><b>${x.site.replace(/\s*\(.*\)$/, '')}</b>${real(x.sign) ? html`<small>${x.sign}</small>` : ''}</button>`)}</div>
        <div class="nvinj card"><p class="small muted" style="margin:0">${i0.site}</p>${real(i0.sign) ? html`<p class="nvsign">${i0.sign}</p>` : ''}
          <dl><div><dt>Cause</dt><dd>${i0.causes}</dd></div><div><dt>What is lost</dt><dd>${i0.loss}</dd></div></dl></div></section>` : html`<p class="note small section">The lecture names no injury pattern for this nerve.</p>`}
      ${n.hack ? html`<div class="hack section"><b>Memory hack:</b> ${n.hack}</div>` : ''}
      <p class="row section"><a class="btn sm" href="#/muscles">${icon('muscle')} Its muscles in the drill</a>${n.limb === 'upper' ? html`<a class="btn sm" href="#/3d/brachial-plexus">${icon('cube')} Brachial plexus in 3D</a>` : html`<a class="btn sm" href="#/3d">${icon('cube')} Lower limb in 3D</a>`}<a class="btn sm" href="#/dermatomes">${icon('map')} Dermatomes</a><span data-m3d="${n.name}" data-label="On the lab model"></span></p>
      ${pics.length ? html`<section class="section"><h3>On the slides</h3><div class="nvpics">${pics.map((r) => html`<a href="#/lecture/${encodeURIComponent(r.lec)}/${r.s}"><img data-img="${r.im}" alt="Slide ${r.s} of ${r.lec}"><span class="small muted">${r.lec} · slide ${r.s}</span></a>`)}</div></section>` : html`<p class="small section">From ${srcs(n.refs)}</p>`}</article>`;
  };
  function list() {
    const ns = L().filter((n) => !f || (n.name + ' ' + n.roots + ' ' + n.motor.join(' ') + ' ' + n.injuries.map((i) => i.sign + ' ' + i.causes).join(' ')).toLowerCase().includes(f));
    if (!sel || sel.limb !== limb) sel = ns[0] || L()[0];
    mount(el, html`<div class="phead"><h1>Nerve injuries</h1><p class="muted">Pick a nerve: where it runs, what it moves and feels, and the sign you see when it is hurt at each point. Every line is from the slides shown.</p></div>
      <div class="spread"><div class="seg" role="group" aria-label="Limb"><button data-limb="upper" aria-pressed="${limb === 'upper'}">Upper limb</button><button data-limb="lower" aria-pressed="${limb === 'lower'}">Lower limb</button></div>
        <span class="row"><button class="btn" data-mode="wall">${icon('cards')} Sign wall</button><button class="btn" data-mode="clinic">${icon('steth')} Clinic cases</button><button class="btn primary" data-quiz>${icon('play')} Quiz me (10)</button></span></div>
      <div class="nvwrap section"><aside class="nvlist"><label class="field" style="margin:0 0 8px"><span class="sr">Find</span><input id="nvf" type="search" placeholder="Find a nerve, muscle or sign…" value="${f}" autocomplete="off"></label>
        ${ns.map((n) => html`<button class="nvitem ${n === sel ? 'on' : ''}" data-nv="${n.id}" style="--k:${NCOL[N.indexOf(n) % NCOL.length]}"><b>${n.name}</b><small>${n.roots}${n.injuries.filter((i) => real(i.sign)).length ? ' · ' + [...new Set(n.injuries.filter((i) => real(i.sign)).map((i) => i.sign.replace(/\s*\(.*\)$/, '')))].join(', ') : ''}</small></button>`)}
        ${!ns.length ? html`<p class="small muted">Nothing matches.</p>` : ''}</aside>
        <div id="nvd">${sel ? detail(sel) : ''}</div></div>`);
    D.hydrate(el); link3D(el);
  }
  // sign wall: every sign as a card; say the nerve and the site, tap to check
  function wall() {
    const signs = N.flatMap((n) => n.injuries.filter((i) => real(i.sign)).map((i) => ({ n, i })));
    mount(el, html`<p><button class="btn ghost sm" data-back>${icon('left')} Nerve injuries</button></p><div class="phead"><h1>Sign wall</h1><p class="muted">Each card is a sign from the lectures. Say the nerve and where it was hurt, then tap to check.</p></div>
      <div class="nvwall">${signs.map(({ n, i }) => html`<button class="nvsc" data-flip style="--k:${NCOL[N.indexOf(n) % NCOL.length]}"><b>${i.sign}</b><span class="ans"><span>${n.name}</span><small>${i.site}</small></span></button>`)}</div>`);
  }
  // clinic cases: the cause and the sign → which nerve; then → where along it
  function clinic() {
    const cases = shuffle(N.flatMap((n) => n.injuries.filter((i) => real(i.sign) && real(i.causes)).map((i) => ({ n, i })))).slice(0, 8);
    let k = 0; let right = 0; let total = 0; let stage = 0; let pick = null;
    const draw = () => {
      if (k >= cases.length) { mount(el, html`<p><button class="btn ghost sm" data-back>${icon('left')} Nerve injuries</button></p><div class="card" style="text-align:center"><h1>${right} / ${total}</h1><p class="muted">One mark for the nerve, one for the site when the lecture gives more than one.</p><div class="row" style="justify-content:center"><button class="btn primary" data-mode="clinic">${icon('redo')} New cases</button><button class="btn" data-back>Back</button></div></div>`); return; }
      const { n, i } = cases[k]; const others = N.filter((x) => x.limb === n.limb && x !== n && !x.injuries.some((j) => j.sign === i.sign));
      const nch = cases[k].nch ||= shuffle([n.name, ...shuffle(others).slice(0, 3).map((o) => o.name)]);
      const sites = n.injuries.map((x) => x.site);
      mount(el, html`<p><button class="btn ghost sm" data-back>${icon('left')} Nerve injuries</button></p><div class="spread"><b>Clinic case ${k + 1} of ${cases.length}</b><span class="pill ok">${right} right</span></div>
        <article class="card section nvcase"><p class="small muted" style="margin:0">The story</p><p class="q">${i.causes.split(/,\s*/)[0].replace(/^./, (c) => c.toUpperCase())}. On examination: <b>${i.sign.toLowerCase()}</b>.</p>
          <p><b>${stage === 0 ? 'Which nerve is hurt?' : 'Where along it?'}</b></p>
          <div class="opts">${(stage === 0 ? nch : sites).map((c) => { const ans = stage === 0 ? n.name : i.site; return html`<button class="opt ${pick ? (c === ans ? 'right' : c === pick ? 'wrong' : '') : ''}" data-cc="${c}" ${pick ? 'disabled' : ''}><span class="t">${c}</span></button>`; })}</div>
          ${pick ? html`<div class="note small section"><b>${n.name}</b> at ${i.site}: ${i.loss}. ${n.hack ? html`<br><span class="muted">${n.hack}</span>` : ''}<br><span class="muted">From ${srcs(n.refs)}</span></div><button class="btn primary section" data-cnext>Next ${icon('right')}</button>` : ''}</article>`);
    };
    el.onclick = (e) => { const t = e.target.closest('[data-cc]'); if (t && !pick) { const { n, i } = cases[k]; pick = t.dataset.cc; total++; if (pick === (stage === 0 ? n.name : i.site)) right++; draw(); } else if (e.target.closest('[data-cnext]')) { pick = null; if (stage === 0 && cases[k].n.injuries.length > 1) stage = 1; else { stage = 0; k++; } draw(); } };
    draw();
  }
  function quiz() {
    // questions: sign → nerve; muscle → nerve; skin → nerve
    const pool = [];
    for (const n of N) {
      const others = N.filter((x) => x.id !== n.id && x.limb === n.limb);
      for (const i of n.injuries) if (real(i.sign)) pool.push({ q: `Which nerve injury gives “${i.sign}”${real(i.site) ? ` (lesion at: ${i.site.toLowerCase()})` : ''}?`, a: n.name, ch: [n.name, ...shuffle(others.filter((o) => !o.injuries.some((j) => j.sign === i.sign))).slice(0, 3).map((o) => o.name)], n });
      for (const mu of n.motor.slice(0, 3)) if (!/except|all /i.test(mu)) pool.push({ q: `Which nerve supplies ${mu.replace(/\s*\(.*\)$/, '')}?`, a: n.name, ch: [n.name, ...shuffle(others.filter((o) => !o.motor.some((x) => x.toLowerCase().includes(mu.toLowerCase().split(' (')[0])))).slice(0, 3).map((o) => o.name)], n });
      if (real(n.skin)) pool.push({ q: `Numb skin over: ${n.skin.toLowerCase()}. Which nerve?`, a: n.name, ch: [n.name, ...shuffle(others.filter((o) => o.skin !== n.skin)).slice(0, 3).map((o) => o.name)], n });
    }
    const qs = shuffle(pool).slice(0, 10).map((x) => ({ ...x, ch: shuffle([...new Set(x.ch)]) }));
    runMini(el, 'Nerve injuries · quiz', qs, (x) => html`${x.n.hack ? html`<div class="hack small">${x.n.hack}</div>` : ''}<p class="small">From ${srcs(x.n.refs)}</p>`, () => { el.onclick = null; list(); });
  }
  list();
  on(el, 'click', '[data-limb]', (e, t) => { limb = t.dataset.limb; store.set('ui:nvLimb', limb); sel = null; pt = 0; list(); });
  on(el, 'click', '[data-nv]', (e, t) => { sel = N.find((n) => n.id === t.dataset.nv); pt = 0; for (const b2 of el.querySelectorAll('[data-nv]')) b2.classList.toggle('on', b2 === t); mount(el.querySelector('#nvd'), detail(sel)); D.hydrate(el); link3D(el); if (innerWidth < 900) el.querySelector('#nvd').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  on(el, 'click', '[data-pt]', (e, t) => { pt = +t.dataset.pt; mount(el.querySelector('#nvd'), detail(sel)); D.hydrate(el); link3D(el); });
  on(el, 'input', '#nvf', (e) => { f = e.target.value.trim().toLowerCase(); const pos = e.target.selectionStart; list(); const i2 = el.querySelector('#nvf'); i2.focus(); i2.setSelectionRange(pos, pos); });
  on(el, 'click', '[data-mode]', (e, t) => { el.onclick = null; t.dataset.mode === 'wall' ? wall() : clinic(); });
  on(el, 'click', '[data-back]', () => { el.onclick = null; list(); });
  on(el, 'click', '[data-flip]', (e, t) => t.classList.toggle('open'));
  on(el, 'click', '[data-quiz]', quiz);
  void seenSigns;
}

// a tiny multiple-choice runner for the Learn quizzes
export function runMini(el, name, qs, explain, back, onDone) {
  let i = 0, right = 0; const miss = [];
  const step = () => {
    if (i >= qs.length) { onDone?.(right, qs.length); mount(el, html`<div class="card" style="text-align:center"><div class="ring" style="--p:${pct(right, qs.length)};margin:8px auto 14px"><div>${pct(right, qs.length)}%</div></div><h1 style="font-size:1.5rem">${right} / ${qs.length}</h1><div class="row" style="justify-content:center"><button class="btn primary" data-again>${icon('refresh')} Again</button><button class="btn" data-back>Back</button></div></div>${miss.length ? html`<section class="section"><h2>Missed</h2><div class="stack">${miss.map((x) => html`<div class="card small"><b>${x.q}</b><br>Answer: ${x.a}</div>`)}</div></section>` : ''}`); return; }
    const x = qs[i];
    mount(el, html`<div class="spread"><b>${name} · ${i + 1}/${qs.length}</b><span class="pill ok">${right} right</span></div><article class="card section"><div class="q">${x.q}</div><div class="opts">${x.ch.map((c, j) => html`<button class="opt" data-c="${c}"><span class="l">${"ABCDEF"[j]}</span><span class="t">${c}</span></button>`)}</div><div id="mx"></div></article>`);
  };
  el.onclick = (e) => {
    const t = e.target.closest('button'); if (!t) return; const x = qs[i];
    if (t.dataset.c != null && !t.disabled) {
      const ok = t.dataset.c === x.a; if (ok) right++; else miss.push(x);
      el.querySelectorAll('[data-c]').forEach((b2) => { b2.disabled = true; if (b2.dataset.c === x.a) b2.classList.add('right'); else if (b2 === t) b2.classList.add('wrong'); });
      mount(el.querySelector('#mx'), html`<div class="note ${ok ? 'ok' : 'bad'}" style="margin-top:12px"><b>${ok ? 'Right.' : `Answer: ${x.a}.`}</b> ${explain(x)}</div><div class="row end" style="margin-top:10px"><button class="btn primary" data-nx>Next ${icon('right')}</button></div>`);
    } else if (t.hasAttribute('data-nx')) { i++; step(); }
    else if (t.hasAttribute('data-again')) { i = 0; right = 0; miss.length = 0; shuffle(qs); step(); }
    else if (t.hasAttribute('data-back')) { el.onclick = null; back(); }
  };
  step();
}

// a tap-to-match board: chips go to the row they belong to. Rows may take several chips (a bone landmark with two
// muscles); a chip may fit several rows (two muscles with the same nerve). Tap a chip, then its row (or the other way).
export function matchGame(el, { title, sub, rows, chips, back, onDone, again }) {
  let sel = null; let selRow = null; let slips = 0; const placed = new Map(); let bad = null; const t0 = Date.now();
  const fits = (c, r) => c.ok.includes(r.id);
  const draw = () => {
    const left = chips.filter((c) => !placed.has(c.id)); const fin = !left.length;
    mount(el, html`<div class="spread"><button class="btn ghost sm" data-mgback>${icon('left')} Back</button><span class="small muted">${placed.size} / ${chips.length} placed${slips ? ` · ${slips} slip${slips > 1 ? 's' : ''}` : ''}</span></div>
      <h2 style="margin:10px 0 2px">${title}</h2>${sub ? html`<p class="small muted" style="margin:0 0 10px">${sub}</p>` : ''}
      ${fin ? html`<div class="note ${slips ? '' : 'ok'} section"><b>${slips ? `All placed with ${slips} slip${slips > 1 ? 's' : ''}.` : 'All placed, no slips.'}</b> ${Math.round((Date.now() - t0) / 1000)} s.</div><div class="row"><button class="btn primary" data-mgagain>${icon('redo')} ${again ? 'New board' : 'Again'}</button><button class="btn" data-mgback>Done</button></div>`
        : html`<div class="mgtray">${left.map((c) => html`<button class="mgchip ${sel === c.id ? 'on' : ''} ${bad === c.id ? 'bad' : ''}" data-mc="${c.id}">${c.label}</button>`)}</div>`}
      <div class="mgrows section">${rows.map((r) => { const inn = chips.filter((c) => placed.get(c.id) === r.id); return html`<button class="mgrow ${selRow === r.id ? 'on' : ''} ${inn.length ? 'has' : ''}" data-mr="${r.id}"><span class="mgl"><b>${r.label}</b>${r.sub ? html`<span class="small muted">${r.sub}</span>` : ''}</span><span class="mgin">${inn.map((c) => html`<span class="mgchip done" style="${c.k ? `--k:${c.k}` : ''}">${c.label}</span>`)}</span></button>`; })}</div>`);
  };
  const tryPlace = (cid, rid) => { const c = chips.find((x) => x.id === cid); const r = rows.find((x) => x.id === rid); sel = null; selRow = null;
    if (fits(c, r)) { placed.set(cid, rid); bad = null; } else { slips++; bad = cid; }
    draw(); if (placed.size === chips.length) onDone?.(slips, chips.length); };
  el.onclick = (e) => { const t = e.target.closest('button'); if (!t) return;
    if (t.hasAttribute('data-mgback')) { el.onclick = null; back(); return; }
    if (t.hasAttribute('data-mgagain')) { el.onclick = null; (again || (() => matchGame(el, { title, sub, rows, chips, back, onDone })))(); return; }
    if (t.dataset.mc) { const id = t.dataset.mc; if (selRow) return tryPlace(id, selRow); sel = sel === id ? null : id; bad = null; draw(); return; }
    if (t.dataset.mr) { const id = t.dataset.mr; if (sel) return tryPlace(sel, id); selRow = selRow === id ? null : id; draw(); } };
  draw();
}

// ------------------------------------------------------------------ muscles
function muscles(el, M, bid) {
  const regions = [...new Set(M.map((m) => m.region))]; let reg = store.get('ui:mreg', 'all'); if (reg !== 'all' && !regions.includes(reg)) reg = 'all';
  let tab = store.get('ui:mtab', 'cards'); let cover = false; let f = '';
  const F = { o: 'Origin', i: 'Insertion', n: 'Nerve', a: 'Action' };
  const KEY = 'mdr:' + bid; const sc = () => store.get(KEY, {});
  const mark = (name, good) => { const s0 = sc(); const o = s0[name] || { r: 0, w: 0 }; good ? o.r++ : o.w++; o.last = good ? 1 : 0; s0[name] = o; store.set(KEY, s0); };
  const known = (m) => sc()[m.name]?.last === 1;
  const inReg = () => M.filter((m) => reg === 'all' || m.region === reg);
  const weak = () => inReg().filter((m) => { const o = sc()[m.name]; return o && o.w > o.r; });
  let NOTES = null; D.need('notes').then((n) => { NOTES = n; if (!el.querySelector('.mgrows, .opts, .mflash')) list(); }).catch(() => {});
  const hacks = () => { if (!NOTES) return []; const seen = new Set(); const out = [];
    for (const m of inReg()) { const id = m.lec + '/' + m.s; if (seen.has(id)) continue; seen.add(id); const sl = NOTES[m.lec]?.slides?.find((x) => x.s === m.s); if (sl?.hack) out.push({ h: sl.hack, lec: m.lec, s: m.s }); }
    return out; };
  let mk = 0; // which field the next Match board uses
  const mmatch = () => {
    const k = ['n', 'a', 'o', 'i'][mk++ % 4]; const pool = shuffle(inReg().filter((m) => m[k])); const used = new Set(); const pickd = [];
    for (const m of pool) { const v = m[k].trim(); if (used.has(v)) continue; used.add(v); pickd.push(m); if (pickd.length === 6) break; }
    matchGame(el, { title: `Match each muscle to its ${F[k].toLowerCase()}`, sub: `${reg === 'all' ? 'All regions' : reg} · from the lecture notes`, rows: pickd.map((m) => ({ id: m.name, label: m.name, sub: m.region })),
      chips: shuffle(pickd.map((m, j) => ({ id: 'c' + j, label: m[k], ok: pickd.filter((x) => x[k].trim() === m[k].trim()).map((x) => x.name) }))),
      back: list, again: mmatch, onDone: (sl) => { for (const m of pickd) mark(m.name, sl === 0); } });
  };
  const whoami = () => {
    const ms = shuffle(inReg().filter((m) => m.o && m.i)).slice(0, 10);
    const qs = ms.map((m) => ({ q: `Origin: ${m.o}. Insertion: ${m.i}.${m.n ? ` Nerve: ${m.n}.` : ''} Which muscle?`, a: m.name, ch: shuffle([m.name, ...shuffle(M.filter((x) => x !== m && x.region === m.region).map((x) => x.name)).slice(0, 3)]), m }));
    runMini(el, 'Who am I?', qs, (x) => html`<span class="small">${x.m.a ? `Action: ${x.m.a}. ` : ''}${src(x.m.lec, x.m.s)}</span>`, list);
  };
  const nerveOf = (m) => (m.n || '').replace(/\s*\(.*\)$/, '').trim();
  const oddnerve = () => {
    const by = new Map(); for (const m of M) { const n = nerveOf(m); if (!n) continue; if (!by.has(n)) by.set(n, []); by.get(n).push(m); }
    // the odd one must share no branch with the nerve (median vs anterior interosseous, tibial vs sciatic …)
    const FAM = { Median: ['median', 'anterior interosseous'], Tibial: ['tibial', 'sciatic'], Radial: ['radial', 'posterior interosseous'], Femoral: ['femoral'], Obturator: ['obturator'], 'Deep fibular': ['fibular', 'sciatic'], Musculocutaneous: ['musculocutaneous'], 'Superior gluteal': ['gluteal'] };
    const big = [...by].filter(([n, L]) => L.length >= 3 && FAM[n]); const qs = [];
    for (const [n, L] of shuffle(big)) { for (let r = 0; r < 2 && qs.length < 10; r++) { const three = shuffle(L.slice()).slice(0, 3); const odd = pick(M.filter((x) => x.n && !FAM[n].some((w) => x.n.toLowerCase().includes(w))));
      qs.push({ q: `Three of these are supplied by the ${n} nerve. Which one is not?`.replace(/nerve nerve/i, 'nerve'), a: odd.name, ch: shuffle([...three.map((x) => x.name), odd.name]), odd, n }); } if (qs.length >= 10) break; }
    runMini(el, 'Odd one out', shuffle(qs), (x) => html`<span class="small">${x.odd.name}: ${x.odd.n}. ${src(x.odd.lec, x.odd.s)}</span>`, list);
  };
  const weakDrill = () => {
    const ms = shuffle(weak()).slice(0, 12);
    const qs = ms.map((m) => { const k = pick(['o', 'i', 'n', 'a'].filter((x) => m[x])); const wrong = shuffle([...new Set(M.filter((x) => x.region === m.region && x[k] && x[k] !== m[k]).map((x) => x[k]))]).slice(0, 3); return { q: `${m.name}: ${F[k].toLowerCase()}?`, a: m[k], ch: shuffle([m[k], ...wrong]), m }; });
    runMini(el, 'My weak muscles', qs, (x) => html`<span class="small">${x.m.name} · from ${src(x.m.lec, x.m.s)}</span>`, list);
  };
  const RCOL = ['#3D7EA6', '#C0713B', '#4A6650', '#7B5EA7', '#B8505B', '#3E8E7E'];
  const rcol = (r) => RCOL[regions.indexOf(r) % RCOL.length];
  const pick = () => M.filter((m) => (reg === 'all' || m.region === reg) && (!f || (m.name + ' ' + m.o + ' ' + m.i + ' ' + m.n + ' ' + m.a).toLowerCase().includes(f)));
  const val = (m, k) => (m[k] ? html`<span class="mval ${cover ? 'hid' : ''}" data-flip>${m[k]}</span>` : html`<span class="muted">—</span>`);
  const body = () => {
    const ms = pick(); if (!ms.length) return html`<p class="muted">Nothing matches.</p>`;
    if (tab === 'nerve') {
      const by = new Map(); for (const m of ms) { const k = (m.n || 'Not given').replace(/\s*\(.*\)$/, ''); if (!by.has(k)) by.set(k, []); by.get(k).push(m); }
      return html`<div class="mnerve">${[...by].sort((x, y) => y[1].length - x[1].length).map(([n, L]) => html`<section class="card"><h3>${n} <span class="count-pill">${L.length}</span></h3><div class="nvchips">${L.map((m) => html`<span title="${m.a || ''}">${m.name}</span>`)}</div></section>`)}</div>`;
    }
    if (tab === 'table') return html`<div class="scroll" tabindex="0"><table class="small mtable"><thead><tr><th>Muscle</th><th>Origin</th><th>Insertion</th><th>Nerve</th><th>Action</th><th></th></tr></thead><tbody>${ms.map((m) => html`<tr><td><b>${m.name}</b></td><td>${val(m, 'o')}</td><td>${val(m, 'i')}</td><td>${val(m, 'n')}</td><td>${val(m, 'a')}</td><td>${src(m.lec, m.s)}</td></tr>`)}</tbody></table></div>`;
    const cards = (l) => html`<div class="mcards">${l.map((m) => html`<article class="mcard ${known(m) ? 'got' : ''}" style="--k:${rcol(m.region)}"><div class="spread"><h3>${m.name}</h3>${known(m) ? html`<span class="small ok">${icon('check')}</span>` : ''}</div><span class="small muted">${m.region}</span>
      <dl>${['o', 'i', 'n', 'a'].map((k) => html`<div><dt>${F[k]}</dt><dd>${val(m, k)}</dd></div>`)}</dl><p class="small" style="margin:8px 0 0">${src(m.lec, m.s)}</p><span data-m3d="${m.name}" data-cls="btn sm ghost" data-label="See it on" class="m3dlink"></span></article>`)}</div>`;
    return reg !== 'all' || f ? cards(ms) : html`${regions.map((r) => { const l = ms.filter((m) => m.region === r); return html`<section class="section" data-fold="${r}"><h2>${r} <span class="count-pill">${l.filter(known).length}/${l.length} known</span></h2>${cards(l)}</section>`; })}`;
  };
  const list = () => {
    el.onclick = null;
    const ms = M.filter((m) => reg === 'all' || m.region === reg); const kn = ms.filter(known).length;
    mount(el, html`<div class="phead"><h1>Muscle drill</h1><p class="muted">Origin, insertion, nerve and action for ${M.length} muscles, copied from the lecture notes. A dash means the lecture does not give it.</p></div>
      <div class="mhero"><div><b>${kn}</b><span>of ${ms.length} known${reg === 'all' ? '' : ' in ' + reg.toLowerCase()}</span></div><div class="tcbar" style="flex:1;min-width:120px"><i style="width:${ms.length ? (100 * kn) / ms.length : 0}%"></i></div>
        <span class="row"><button class="btn primary" data-flash>${icon('cards')} Flash through</button><button class="btn" data-drill="mix">${icon('play')} Mixed drill</button><button class="btn" data-drill="n">Nerves</button><button class="btn" data-drill="a">Actions</button><button class="btn" data-drill="o">Origins</button><button class="btn" data-drill="i">Insertions</button></span></div>
      <section class="section"><h2 style="margin-bottom:10px">More ways to drill</h2><div class="fcquick">
        <button class="fcq" data-mmatch style="--k:#3D7EA6">${icon('grid')}<b>Match 6</b><span>Six muscles: nerves, then actions, origins, insertions</span></button>
        <button class="fcq" data-whoami style="--k:#7B5EA7">${icon('help')}<b>Who am I?</b><span>Origin, insertion and nerve given: name the muscle</span></button>
        <button class="fcq" data-oddnerve style="--k:#C0713B">${icon('nerve')}<b>Odd one out by nerve</b><span>Three share a nerve, one does not</span></button>
        ${weak().length ? html`<button class="fcq" data-weak style="--k:#B8505B">${icon('redo')}<b>My weak muscles</b><span>${weak().length} missed more than got</span></button>` : ''}
      </div></section>
      ${hacks().length ? html`<details class="hacks section"><summary>${icon('spark')} Memory hacks <span class="muted small">(${hacks().length}${reg === 'all' ? '' : ' in ' + reg.toLowerCase()})</span></summary><ul class="hacklist">${hacks().map((h) => html`<li>${raw(rich(h.h))} <span class="small">${src(h.lec, h.s)}</span></li>`)}</ul><p class="small muted" style="margin:6px 0 0">From the lecture notes for the slides these muscles come from. Tricks to remember, not lines to quote.</p></details>` : ''}
      <div class="chips section" role="group" aria-label="Region"><button class="chip" data-reg="all" aria-pressed="${reg === 'all'}">All <small>${M.length}</small></button>${regions.map((r) => html`<button class="chip" data-reg="${r}" aria-pressed="${reg === r}">${r} <small>${M.filter((m) => m.region === r).length}</small></button>`)}</div>
      <div class="spread section" style="gap:10px"><label class="field" style="margin:0;flex:1;max-width:360px"><span class="sr">Find</span><input id="mf" type="search" placeholder="Find a muscle, bone or nerve…" value="${f}" autocomplete="off"></label>
        <span class="row"><div class="seg" role="group" aria-label="View">${[['cards', 'Cards'], ['nerve', 'By nerve'], ['table', 'Table']].map(([k, t]) => html`<button data-tab="${k}" aria-pressed="${tab === k}">${t}</button>`)}</div>${tab !== 'nerve' ? html`<button class="btn ${cover ? 'primary' : ''}" data-cover aria-pressed="${cover}">${icon('eye')} Cover</button>` : ''}</span></div>
      <div id="mbody" class="section">${body()}</div>`);
    foldSections(el, { key: 'muscles' });
    link3D(el);
  };
  const drill = (k0) => {
    const ms = M.filter((m) => reg === 'all' || m.region === reg);
    const order = shuffle(ms).sort((x, y) => known(x) - known(y));
    const qs = order.flatMap((m) => (k0 === 'mix' ? shuffle(['o', 'i', 'n', 'a']).slice(0, 1) : [k0]).filter((k) => m[k]).map((k) => ({ m, k }))).slice(0, 12).map(({ m, k }) => {
      const wrong = shuffle([...new Set(M.filter((x) => x.region === m.region && x[k] && x[k] !== m[k]).map((x) => x[k]))]).slice(0, 3);
      return { q: `${m.name}: ${F[k].toLowerCase()}?`, a: m[k], ch: shuffle([m[k], ...wrong]), m };
    }).filter((x) => x.ch.length >= 3);
    let n0 = 0;
    runMini(el, 'Muscle drill', qs, (x) => html`<span class="small">${x.m.name} · from ${src(x.m.lec, x.m.s)}</span>`, list);
    void n0;
  };
  // flash through: one muscle at a time; say all four, reveal, mark
  const flash = () => {
    const ms = shuffle(M.filter((m) => reg === 'all' || m.region === reg)).sort((x, y) => known(x) - known(y)).slice(0, 15);
    let k = 0; let open = 0; let got = 0;
    const draw = () => {
      if (k >= ms.length) { mount(el, html`<div class="card" style="text-align:center"><h1>${got} / ${ms.length}</h1><p class="muted">Muscles you knew all four for.</p><div class="row" style="justify-content:center"><button class="btn primary" data-flash>${icon('redo')} Next 15</button><button class="btn" data-mback>Back</button></div></div>`); return; }
      const m = ms[k];
      mount(el, html`<div class="spread"><button class="btn ghost sm" data-mback>${icon('left')} Muscle drill</button><span class="small muted">${k + 1} / ${ms.length}</span></div>
        <article class="mflash section" style="--k:${rcol(m.region)}"><span class="small muted">${m.region}</span><h2>${m.name}</h2><p class="small muted">Say its origin, insertion, nerve and action, then reveal them one by one.</p>
        <dl>${['o', 'i', 'n', 'a'].map((f2, j) => html`<div class="${j < open ? 'on' : ''}"><dt>${F[f2]}</dt><dd>${j < open ? (m[f2] || '—') : '·  ·  ·'}</dd></div>`)}</dl>
        ${open < 4 ? html`<button class="btn primary" data-open>Reveal ${F[['o', 'i', 'n', 'a'][open]].toLowerCase()} ${icon('right')}</button>` : html`<div class="row"><button class="btn" data-fm="0">Not yet</button><button class="btn primary" data-fm="1">${icon('check')} I knew all four</button></div>`}
        <p class="small" style="margin:12px 0 0">${src(m.lec, m.s)}</p></article>`);
    };
    el.onclick = (e) => { if (e.target.closest('[data-open]')) { open++; draw(); } else { const t = e.target.closest('[data-fm]'); if (t) { const good = t.dataset.fm === '1'; mark(ms[k].name, good); if (good) got++; k++; open = 0; draw(); } } };
    draw();
  };
  list();
  on(el, 'click', '[data-reg]', (e, t) => { reg = t.dataset.reg; store.set('ui:mreg', reg); list(); });
  on(el, 'click', '[data-tab]', (e, t) => { tab = t.dataset.tab; store.set('ui:mtab', tab); list(); });
  on(el, 'click', '[data-cover]', () => { cover = !cover; list(); });
  on(el, 'click', '[data-flip]', (e, t) => t.classList.toggle('hid'));
  on(el, 'input', '#mf', (e) => { f = e.target.value.trim().toLowerCase(); mount(el.querySelector('#mbody'), body()); foldSections(el, { key: 'muscles', bar: false }); link3D(el); });
  on(el, 'click', '[data-drill]', (e, t) => drill(t.dataset.drill));
  on(el, 'click', '[data-flash]', () => flash());
  on(el, 'click', '[data-mback]', () => list());
  on(el, 'click', '[data-mmatch]', () => mmatch());
  on(el, 'click', '[data-whoami]', () => whoami());
  on(el, 'click', '[data-oddnerve]', () => oddnerve());
  on(el, 'click', '[data-weak]', () => weakDrill());
  // drill answers count toward "known"
  el.addEventListener('click', (e) => { const t = e.target.closest('.opt[data-c]'); if (!t || t.disabled) return; const q = el.querySelector('.q')?.textContent || ''; const m = M.find((x) => q.startsWith(x.name + ':')); if (m) setTimeout(() => mark(m.name, t.classList.contains('right')), 0); }, true);
}

// ------------------------------------------------------------------ dermatomes, myotomes, reflexes
// Body maps: a simple outline of the limb, with only the areas derm.json names (from the lecture) coloured.
const RC = { C5: '#E07A5F', C6: '#F2A541', C7: '#7FB069', C8: '#3D9DB3', T1: '#6C63FF', T2: '#B565A7', L1: '#E07A5F', L2: '#F2A541', L3: '#C9B037', L4: '#7FB069', L5: '#3D9DB3', S1: '#6C63FF', S2: '#B565A7', S3: '#D1495B' };
const zone = (r, d, extra = '') => `<path class="dz" data-r="${r}" d="${d}" style="--rc:${RC[r]}" ${extra}><title>${r}</title></path>`;
const has = (dd, r) => dd.dermatomes.some((x) => x[0] === r);
const MAPS = {
  // right upper limb, front view (palm forward): lateral (thumb) side on the left of the picture
  upper: (dd) => `<svg viewBox="0 0 300 660" class="dsvg" role="img" aria-label="Upper limb dermatomes, front view">
    <path class="dbody" d="M95 30 Q150 6 205 30 L205 300 Q204 320 198 330 L196 520 Q230 540 236 600 L222 652 L78 652 L64 610 Q66 545 104 520 L102 330 Q96 318 95 300 Z"/>
    ${has(dd, 'C5') ? zone('C5', 'M95 34 Q120 22 150 18 L150 300 L95 300 Z') : ''}
    ${has(dd, 'T2') ? zone('T2', 'M150 18 Q180 20 205 32 L205 300 L150 300 Z') : ''}
    ${has(dd, 'C6') ? zone('C6', 'M102 332 L150 332 L150 520 L104 520 Z') + zone('C6', 'M70 560 Q62 590 70 618 L86 612 Q84 588 92 566 Z') : ''}
    ${has(dd, 'T1') ? zone('T1', 'M150 332 L198 332 L196 520 L150 520 Z') : ''}
    ${has(dd, 'C7') ? zone('C7', 'M140 600 L160 600 L160 652 L140 652 Z') : ''}
    ${has(dd, 'C8') ? zone('C8', 'M186 528 Q228 548 234 600 L222 652 L196 652 L196 600 L186 600 Z') : ''}
    <path class="dline" d="M150 18 L150 520"/><path class="dline" d="M100 330 L200 330 M100 520 L198 520"/>
    <path class="dline" d="M112 600 L112 652 M140 600 L140 652 M160 600 L160 652 M186 600 L186 652"/>
    <text x="40" y="180" class="dlab" transform="rotate(-90 40 180)">lateral (thumb side)</text><text x="262" y="180" class="dlab" transform="rotate(90 262 180)">medial</text>
    <text x="150" y="315" class="dlab" text-anchor="middle">elbow</text><text x="150" y="644" class="dlab small" text-anchor="middle">3rd</text>
    <text x="78" y="634" class="dlab small">thumb</text><text x="206" y="644" class="dlab small">5th</text></svg>`,
  // right lower limb: front view (left) and back view (right)
  lower: (dd) => `<svg viewBox="0 0 560 700" class="dsvg" role="img" aria-label="Lower limb dermatomes, front and back view">
    <text x="140" y="22" class="dlab" text-anchor="middle">front</text><text x="420" y="22" class="dlab" text-anchor="middle">back</text>
    <path class="dbody" d="M70 40 L215 40 L205 330 Q200 350 196 360 L186 590 Q230 610 236 650 L232 688 L90 688 Q84 640 104 600 L96 360 Q86 345 84 330 Z"/>
    ${has(dd, 'L1') ? zone('L1', 'M70 40 L215 40 L210 66 Q150 92 76 66 Z') : ''}
    ${has(dd, 'L2') ? zone('L2', 'M76 70 Q110 86 140 90 L140 200 L80 200 Z') : ''}
    ${has(dd, 'L3') ? zone('L3', 'M150 200 L208 200 L205 330 L150 330 Z') : ''}
    ${has(dd, 'L4') ? zone('L4', 'M206 652 Q228 646 234 664 L232 688 L206 688 Z') : ''}
    ${has(dd, 'L5') ? zone('L5', 'M110 604 L188 596 Q204 610 206 640 L182 652 L182 688 L160 688 L160 652 L108 640 Z') : ''}
    ${has(dd, 'S1') ? zone('S1', 'M92 650 L114 650 L114 688 L90 688 Q86 668 92 650 Z') : ''}
    <path class="dline" d="M150 90 L150 330 M84 330 L205 330 M96 590 L186 590"/><path class="dline" d="M114 650 L114 688 M136 650 L136 688 M160 652 L160 688 M182 652 L182 688 M206 652 L206 688"/>
    <text x="145" y="350" class="dlab" text-anchor="middle">knee</text><text x="66" y="200" class="dlab" text-anchor="end">lateral</text><text x="218" y="260" class="dlab">medial</text>
    <text x="220" y="682" class="dlab small" text-anchor="end">big toe</text><text x="100" y="682" class="dlab small">5th</text>
    <path class="dbody" d="M350 40 L495 40 L490 330 Q486 350 480 360 L470 590 Q500 610 498 650 L370 650 Q366 610 386 590 L376 360 Q366 345 364 330 Z"/>
    ${has(dd, 'S3') ? zone('S3', 'M352 64 Q420 112 492 64 L492 92 Q420 140 352 92 Z') : ''}
    ${has(dd, 'S2') ? zone('S2', 'M400 104 Q420 112 444 104 L446 330 L400 330 Z') : ''}
    <path class="dline" d="M364 330 L490 330"/><text x="425" y="350" class="dlab" text-anchor="middle">back of knee</text><text x="425" y="36" class="dlab small" text-anchor="middle">gluteal fold</text></svg>`,
};
// Memory stories for the myotomes: a study trick, not from the slides. Each step names the movement exactly as
// derm.json has it, and the root shown is read from derm.json, so the trick can never disagree with the lecture.
const STORY = {
  upper: { t: 'Shoot a basketball', say: 'Go down the arm as you shoot: shoulder, elbow, fingers. The roots go down too, C5 to T1.', steps: [
    ['Shoulder abduction', 'Lift the arm out to raise the ball', '⬆'], ['Elbow flexion', 'Bend the elbow to load the shot', '↩'], ['Elbow extension', 'Straighten the elbow and shoot', '➚'], ['Finger flexion', 'Grip the ball with your fingers', '✊'], ['Finger abduction / adduction', 'Spread the fingers wide on the ball', '✋']] },
  lower: { t: 'Kick a football', say: 'Run up, kick, follow through: hip, knee, ankle, toe. The roots go down as you go down the leg, L1 to S2.', steps: [
    ['Hip flexion', 'Swing the thigh forward', '⬆'], ['Knee extension', 'Straighten the knee and kick', '➚'], ['Ankle dorsiflexion', 'Pull the foot up to lock the ankle', '↥'], ['Great toe extension', 'Big toe points up as you strike', '☝'], ['Ankle plantarflexion', 'Rise on your tiptoes after the kick', '⤒']] },
};
const REFLEX_RHYME = {
  upper: 'Five, six, pick up sticks (biceps C5–6); seven, eight, lay them straight (triceps). The lecture gives triceps as C6–C8, mainly C7.',
};
function story(d, limb) {
  const S = STORY[limb]; if (!S) return '';
  const steps = S.steps.map(([mv, act, ic]) => ({ mv, act, ic, root: d.myotomes.find((m) => m[0].toLowerCase() === mv.toLowerCase())?.[1] })).filter((x) => x.root);
  if (steps.length < 3) return '';
  return html`<section class="section mstory"><div class="spread"><h2 style="margin:0">Memory hack: ${S.t}</h2><button class="btn sm" data-storyhide aria-pressed="false">${icon('eye')} Hide the roots</button></div>
    <p class="small muted" style="margin:4px 0 12px">${S.say} <i>A study trick; the roots are the lecture's.</i></p>
    <ol class="mstep">${steps.map((x, i) => html`<li style="--i:${i}"><span class="mic" aria-hidden="true">${x.ic}</span><b class="mroot">${x.root.replace(/\s*\(.*$/, '')}</b><span class="mact">${x.act}</span><span class="small muted">${x.mv}</span></li>`)}</ol></section>`;
}
// The body map is traced from the lecture's own dermatome figures (6.04 slide 40, 4.01 slide 41; build/dermmap/),
// front and back, so every border is where the lecture draws it. Tap an area: its root, the lecture's test spot,
// and the movements and reflexes of the same root.
const ORDER = ['C3', 'C4', 'C5', 'C6', 'C7', 'C8', 'T1', 'T2', 'T3', 'L1', 'L2', 'L3', 'L4', 'L5', 'S1', 'S2', 'S3', 'S4', 'S5'];
const RCX = { ...RC, C4: '#C9A27E', S4: '#9A8F86' };
const EXTRA = { C4: 'Top of the shoulder (in the lecture figure; not one of its test areas)', S4: 'Around the anus with S5 and the coccygeal segment (in the lecture figure)' };
const inRange = (txt, r) => { // "C5–C6", "L5/S1", "C6–C8 (mainly C7)" contain r?
  const t = String(txt).replace(/\(.*?\)/g, ''); const ids = [...t.matchAll(/([CTLS])(\d)/g)].map((m) => m[1] + m[2]);
  if (ids.includes(r)) return true;
  const m = t.match(/([CTLS]\d)\s*[–-]\s*([CTLS]?\d)/); if (!m) return false;
  const a = ORDER.indexOf(m[1]); const b = ORDER.indexOf(/^\d/.test(m[2]) ? m[1][0] + m[2] : m[2]); const k = ORDER.indexOf(r);
  return a >= 0 && b >= 0 && k >= a && k <= b;
};
const DHACK = {
  upper: [['Make a 6 with your thumb and index finger: the thumb is C6. The middle finger is C7, the little finger C8.', '6.04 slide 40 (lecture hack)'], ['Going round the arm from the top: C5 on the outside of the arm, C6 down to the thumb, C7 the middle finger, C8 the little finger, then back up the inside with T1 (forearm) and T2 (arm).', 'read off the lecture figure'], ['5, 6, pick up sticks (biceps); 7, 8, lay them straight (triceps).', '6.04 slide 42 (lecture rhyme)']],
  lower: [['Stand and trace: L1 pocket, L2 side, L3 knee, L4 inside of shin and big toe, L5 top of foot, S1 little toe and sole, S2 back of thigh, S3 bottom fold.', '4.01 slide 41 (lecture hack)'], ['You sit on S2 and S3: back of the thigh and the gluteal fold.', 'read off the lecture figure'], ['1, 2, buckle my shoe (ankle jerk S1–S2); 3, 4, kick the door (knee jerk L3–L4).', '4.01 slide 43 (lecture rhyme)']],
};
function dmapSVG(M, labels) {
  const paths = Object.entries(M.p).flatMap(([k, ps]) => ps.map((d) => `<path class="dz" data-r="${k.slice(1)}" data-v="${k[0]}" d="${d}" style="--rc:${RCX[k.slice(1)] || '#999'}"><title>${k.slice(1)}</title></path>`)).join('');
  const lab = labels ? Object.entries(M.c).map(([k, [x, y, r]]) => `<text class="dzl" data-r="${k.slice(1)}" x="${x}" y="${y}" style="font-size:${Math.max(M.w / 52, 9, Math.min(r * 0.9, M.w / 26))}px">${k.slice(1)}</text>`).join('') : '';
  const xs = Object.entries(M.c).reduce((a, [k, [x]]) => { (a[k[0]] ||= []).push(x); return a; }, {});
  const cap = Object.entries(xs).map(([v, arr]) => `<text class="dzc" x="${arr.reduce((p, q) => p + q, 0) / arr.length}" y="${M.h + Math.max(11, M.w / 40) + 6}" style="font-size:${Math.max(11, M.w / 40)}px">${v === 'a' ? 'Front' : 'Back'}</text>`).join('');
  return `<svg class="dsvg2" viewBox="0 0 ${M.w} ${M.h + Math.max(11, M.w / 40) + 12}" role="img" aria-label="Dermatome map traced from the lecture figure">${paths}${M.o.map((d) => `<path class="dzo" d="${d}"/>`).join('')}${lab}${cap}</svg>`;
}
function derm(el, Dm, DM, bid) {
  let limb = store.get('ui:dmLimb', 'upper'); let labels = true; let fig = false; let sel = null;
  const L = { upper: 'Upper limb', lower: 'Lower limb' };
  const rootsOf = () => (DM?.[limb] ? [...new Set(Object.keys(DM[limb].p).map((k) => k.slice(1)))].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)) : Dm[limb].dermatomes.map((x) => x[0]));
  const card = (r) => {
    const d = Dm[limb]; const a = d.dermatomes.find((x) => x[0] === r); const my = d.myotomes.filter((m) => inRange(m[1], r)); const rf = d.reflexes.filter((m) => inRange(m[1], r));
    return html`<div class="dmi" style="--rc:${RCX[r] || '#999'}"><b class="dmroot">${r}</b>
      <p><span class="muted small">Skin${a ? ' (the lecture’s test spot)' : ''}</span><br>${a ? a[1] : EXTRA[r] || 'Shown in the lecture figure'}</p>
      ${my.length ? html`<p><span class="muted small">Movements with ${r}</span><br>${my.map((m) => html`<span class="dmtag">${m[0]} <small>${m[1].replace(/\s*\(.*\)$/, '')}</small></span>`)}</p>` : ''}
      ${rf.length ? html`<p><span class="muted small">Reflex</span><br>${rf.map((m) => html`<span class="dmtag">${m[0]} <small>${m[1]}</small></span>`)}</p>` : ''}</div>`;
  };
  const best = () => store.getMap('learn', bid)['dm:' + limb]?.best ?? null;
  const ladder = () => { const d = Dm[limb]; const rs = [...new Set([...d.dermatomes.map((x) => x[0]), ...d.myotomes.flatMap((m) => ORDER.filter((r) => inRange(m[1], r)))])].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
    return rs.map((r) => ({ r, skin: d.dermatomes.find((x) => x[0] === r)?.[1], my: d.myotomes.filter((m) => inRange(m[1], r)).map((m) => m[0]), rf: d.reflexes.filter((m) => inRange(m[1], r)).map((m) => m[0]) })); };
  let mq = null;
  const draw = () => {
    const d = Dm[limb]; const M = DM?.[limb]; const im = M && D.manifest()?.img?.[M.fig.img] ? M.fig.img : null;
    mount(el, html`<div class="phead"><h1>Dermatomes & myotomes</h1><p class="muted">The map is traced from the lecture's own figure (${M ? src(M.fig.lec, M.fig.s) : srcs(d.refs)}), front and back, so every border is where the lecture puts it. Tap an area.</p></div>
      <div class="spread"><div class="seg" role="group" aria-label="Limb">${Object.entries(L).map(([k, t]) => html`<button data-limb="${k}" aria-pressed="${limb === k}">${t}</button>`)}</div>
        <span class="row"><button class="btn" data-labels aria-pressed="${labels}">${labels ? 'Hide labels' : 'Show labels'}</button>${im ? html`<button class="btn" data-fig aria-pressed="${fig}">${icon('image')} ${fig ? 'Hide' : 'Show'} the lecture figure</button>` : ''}<button class="btn primary" data-mapquiz>${icon('target')} Find it on the map</button><button class="btn" data-quiz>${icon('play')} Quiz (10)${best() != null ? html` <span class="pqacc ${best() >= 80 ? 'g' : best() >= 50 ? 'a' : 'r'}">best ${best()}%</span>` : ''}</button></span></div>
      ${d.note ? html`<p class="note warn small section">${d.note}</p>` : ''}
      <section class="section dmap2 ${mq ? 'quiz' : ''} ${sel ? 'hassel' : ''}">
        <div class="dmap2-fig">${M ? raw(dmapSVG(M, labels && !mq)) : raw(MAPS[limb](d))}${fig && im ? html`<figure class="dmap2-orig"><img data-img="${im}" alt="The lecture figure"><figcaption class="small muted">The lecture figure · ${M.fig.lec} slide ${M.fig.s}</figcaption></figure>` : ''}</div>
        <aside class="dmap2-side"><div class="dmap-roots">${rootsOf().map((r) => html`<button class="chip" data-root="${r}" style="--rc:${RCX[r] || '#888'}" aria-pressed="${sel === r}"><i></i>${r}</button>`)}</div>
          <div id="dminfo" class="dmap2-info">${mq ? '' : sel ? card(sel) : html`<p class="muted small" style="margin:0">Tap an area or a root to see where it is, the lecture's test spot, and its movements and reflex.</p>`}</div></aside>
      </section>
      <details class="hacks section"><summary>${icon('spark')} Memory hacks <span class="muted small">(${DHACK[limb].length})</span></summary><ul>${DHACK[limb].map(([t, w]) => html`<li>${t} <span class="muted small">· ${w}</span></li>`)}</ul>${d.why ? html`<p style="margin:10px 0 4px"><b>Why the map looks like this</b> <span class="muted small">(it is easier to remember once you know)</span></p><ul>${d.why.map(([t, l, s2]) => html`<li>${t} <span class="small">${src(l, s2)}</span></li>`)}</ul>` : ''}${story(d, limb) ? html`<p class="muted small" style="margin:8px 0 0">For the myotomes there is a story further down.</p>` : ''}</details>
      <section class="section"><div class="spread"><h2 style="margin:0">One root at a time</h2><button class="btn sm" data-dmcover aria-pressed="false">${icon('eye')} Cover the answers</button></div><p class="small muted" style="margin:4px 0 10px">Every root the lecture names for the ${L[limb].toLowerCase()}, with its skin, movements and reflex side by side. Cover the answers and say them aloud.</p>
        <div class="tablewrap"><table class="dmtable"><thead><tr><th>Root</th><th>Skin (test spot)</th><th>Movement</th><th>Reflex</th></tr></thead><tbody>${ladder().map((x) => html`<tr style="--rc:${RCX[x.r] || '#999'}"><th><i></i>${x.r}</th><td><span class="dmc">${x.skin || '–'}</span></td><td><span class="dmc">${x.my.join(', ') || '–'}</span></td><td><span class="dmc">${x.rf.join(', ') || '–'}</span></td></tr>`)}</tbody></table></div>
        <p class="small muted" style="margin:6px 0 0">From ${srcs(d.refs)}. A movement or reflex with more than one root shows under each.</p></section>
      ${d.cases ? html`<section class="section"><div class="spread"><h2 style="margin:0">Root lesions: which root, which disc?</h2><button class="btn primary sm" data-cases>${icon('steth')} Test me (${d.cases.length * 2})</button></div>
        <p class="note small" style="margin:8px 0 10px"><b>The rule:</b> ${d.rule[0]} <span class="small">${src(d.rule[1], d.rule[2])}</span></p>
        <div class="tapgrid casegrid">${d.cases.map((c) => html`<button class="tap dmcase" data-flip><b>${c.clue}</b><span class="ans">${c.root} root · ${c.disc} disc</span></button>`)}</div>
        ${d.flag ? html`<p class="note warn small section">${d.flag[0]} <span class="small">${src(d.flag[1], d.flag[2])}</span></p>` : ''}
        <p class="small muted" style="margin:6px 0 0">From ${srcs([...new Map(d.cases.flatMap((c) => c.refs).map((r) => [r.lec + '/' + r.s, r])).values()])}</p></section>` : ''}
      <section class="section"><h2>Dermatomes (skin)</h2><div class="tapgrid">${d.dermatomes.map(([r, a]) => html`<button class="tap" data-flip><b>${a}</b><span class="ans">${r}</span></button>`)}</div></section>
      <section class="section"><h2>Myotomes (movement)</h2><div class="tapgrid">${d.myotomes.map(([m, r]) => html`<button class="tap" data-flip><b>${m}</b><span class="ans">${r}</span></button>`)}</div></section>
      ${story(d, limb)}
      <section class="section"><h2>Reflexes</h2><div class="tapgrid">${d.reflexes.map(([m, r]) => html`<button class="tap" data-flip><b>${m}</b><span class="ans">${r}</span></button>`)}</div></section>
      ${Dm.trunk ? html`<section class="section"><h2>Trunk landmarks</h2><p class="small muted" style="margin:-4px 0 10px">The key sensory points on the trunk, ${srcs(Dm.trunk.refs)}.</p><div class="tapgrid">${Dm.trunk.points.map(([r, a]) => html`<button class="tap" data-flip><b>${a}</b><span class="ans">${r}</span></button>`)}</div></section>` : ''}`);
    paint(); D.hydrate(el);
  };
  const paint = () => { for (const z of el.querySelectorAll('.dz, .dzl')) z.classList.toggle('on', !!sel && z.dataset.r === sel); };
  const info = (h) => mount(el.querySelector('#dminfo'), h);
  const quiz = () => {
    const d = Dm[limb]; const rows = [...d.dermatomes.map(([r, a]) => ({ q: `Which root supplies the skin of: ${a.toLowerCase()}?`, a: r, pool: d.dermatomes.map((x) => x[0]) })), ...d.dermatomes.map(([r, a]) => ({ q: `Where is the ${r} dermatome tested?`, a, pool: d.dermatomes.map((x) => x[1]) })), ...d.myotomes.map(([m, r]) => ({ q: `Which root(s) for ${m.toLowerCase()}?`, a: r, pool: d.myotomes.map((x) => x[1]) })),
      ...d.reflexes.map(([m, r]) => ({ q: `Which roots does the ${m.toLowerCase()} reflex test?`, a: r, pool: [...Dm.upper.reflexes, ...Dm.lower.reflexes].map((x) => x[1]) })),
      ...(Dm.trunk?.points || []).map(([r, a]) => ({ q: `Which dermatome is at the ${a.toLowerCase()}?`, a: r, pool: Dm.trunk.points.map((x) => x[0]) }))];
    const qs = shuffle(rows).slice(0, 10).map((x) => ({ ...x, ch: shuffle([x.a, ...shuffle([...new Set(x.pool.filter((p) => p !== x.a))]).slice(0, 3)]) }));
    runMini(el, `${L[limb]} roots`, qs, () => html`<span class="small">From ${srcs(Dm[limb].refs)}${Dm.trunk ? html` and ${srcs(Dm.trunk.refs)}` : ''}</span>`, () => { el.onclick = null; draw(); },
      (r, n) => { const p0 = Math.round((100 * r) / n); const o = best(); if (o == null || p0 > o) store.setIn('learn', bid, 'dm:' + limb, { best: p0, at: Date.now() }); });
  };
  const cases = () => {
    const d = Dm[limb]; const roots = d.cases.map((c) => c.root); const discs = d.cases.map((c) => c.disc);
    const qs = shuffle(d.cases.flatMap((c) => [{ q: `${c.clue} Which root?`, a: c.root, ch: shuffle([...new Set([c.root, ...shuffle(roots.filter((x) => x !== c.root)), ...ORDER.filter((x) => x[0] === c.root[0] && x !== c.root)])].slice(0, 4)), c },
      { q: `${c.clue} The ${c.root} root is caught. Which disc?`, a: c.disc, ch: shuffle([c.disc, ...discs.filter((x) => x !== c.disc)]).slice(0, 4), c }]));
    for (const q of qs) if (!q.ch.includes(q.a)) q.ch[0] = q.a;
    runMini(el, 'Root lesions', qs, (x) => html`${d.rule[0]} <span class="small">${srcs(x.c.refs)}</span>`, () => { el.onclick = null; draw(); });
  };
  const askNext = () => {
    if (!mq.left.length) { const r0 = mq.right; const n0 = mq.n; mq = null; sel = null; draw(); info(html`<p style="margin:0"><b>${r0} / ${n0}</b> found on the map.</p>`); return; }
    mq.cur = mq.left.shift(); sel = null; paint(); info(html`<p style="margin:0">Tap the <b>${mq.cur}</b> dermatome <span class="muted small">(${mq.n - mq.left.length} of ${mq.n})</span></p>`);
  };
  draw();
  on(el, 'click', '.dz', (e, t) => {
    if (!mq) { sel = sel === t.dataset.r ? null : t.dataset.r; paint(); for (const b2 of el.querySelectorAll('[data-root]')) b2.setAttribute('aria-pressed', String(b2.dataset.root === sel)); el.querySelector('.dmap2').classList.toggle('hassel', !!sel); return info(sel ? card(sel) : html`<p class="muted small" style="margin:0">Tap an area or a root.</p>`); }
    const ok = t.dataset.r === mq.cur; if (ok) mq.right++; sel = mq.cur; paint();
    info(html`<p style="margin:0 0 8px">${ok ? html`<b class="ok">Right.</b>` : html`<b class="err">That was ${t.dataset.r}.</b>`} Here is ${mq.cur}.</p>${card(mq.cur)}<button class="btn sm primary" data-mqnext style="margin-top:8px">Next</button>`);
  });
  on(el, 'click', '[data-root]', (e, t) => { if (mq) return; sel = sel === t.dataset.root ? null : t.dataset.root; draw(); });
  on(el, 'click', '[data-labels]', () => { labels = !labels; draw(); });
  on(el, 'click', '[data-fig]', () => { fig = !fig; draw(); });
  on(el, 'click', '[data-mapquiz]', () => { const rs = shuffle(Dm[limb].dermatomes.map((x) => x[0]).filter((r) => !DM?.[limb] || rootsOf().includes(r))); mq = { left: rs, n: rs.length, right: 0 }; sel = null; draw(); askNext(); });
  on(el, 'click', '[data-mqnext]', () => askNext());
  on(el, 'click', '[data-limb]', (e, t) => { limb = t.dataset.limb; store.set('ui:dmLimb', limb); mq = null; sel = null; draw(); });
  on(el, 'click', '[data-storyhide]', (e, t) => { const on2 = t.getAttribute('aria-pressed') !== 'true'; t.setAttribute('aria-pressed', String(on2)); t.closest('.mstory').classList.toggle('cover', on2); });
  on(el, 'click', '.mstory.cover .mroot', (e, t) => t.classList.toggle('show'));
  on(el, 'click', '[data-flip]', (e, t) => t.classList.toggle('on'));
  on(el, 'click', '[data-quiz]', quiz);
  on(el, 'click', '[data-cases]', cases);
  on(el, 'click', '[data-dmcover]', (e, t) => { const c = t.getAttribute('aria-pressed') !== 'true'; t.setAttribute('aria-pressed', String(c)); t.closest('section').classList.toggle('dmcov', c); });
  on(el, 'click', '.dmcov .dmc', (e, t) => t.classList.toggle('show'));
}

// ------------------------------------------------------------------ lab values
function labs(el, Lb) {
  let hide = false; const groups = [...new Set(Lb.map((x) => x.g))];
  const draw = () => { el.onclick = null; mount(el, html`<div class="phead spread"><div><h1>Lab values & key numbers</h1><p class="muted">Normal ranges and the numbers the lectures stress, each with its slide.</p></div><span class="row noprint"><button class="btn primary" data-lquiz>${icon('play')} Number quiz</button><button class="btn" data-hide aria-pressed="${hide}">${icon('eye')} ${hide ? 'Show values' : 'Hide values (test me)'}</button><button class="btn" data-print>${icon('dl')} Print</button></span></div>
    <nav class="chips noprint" aria-label="Groups">${groups.map((g, i) => html`<a class="chip" href="#lg-${i}" data-lg="${i}">${g} <small>${Lb.filter((x) => x.g === g).length}</small></a>`)}</nav>
    ${groups.map((g, i) => html`<section class="section" id="lg-${i}"><h2>${g}</h2><div class="card labs">${Lb.filter((x) => x.g === g).map((x) => html`<div class="labrow"><span><b>${x.name}</b><br>${srcs(x.refs)}</span><button class="labv ${hide ? 'hid' : ''}" data-flip>${x.v}</button></div>`)}</div></section>`)}`); };
  // name → value, the wrong choices from the same group first
  const quiz = () => {
    const qs = shuffle(Lb).slice(0, 10).map((x) => { const same = Lb.filter((y) => y !== x && y.g === x.g); const rest = Lb.filter((y) => y !== x && y.g !== x.g); return { q: `${x.name}?`, a: x.v, ch: shuffle([x.v, ...shuffle(same).slice(0, 3).map((y) => y.v), ...shuffle(rest)].filter((v, i, a2) => a2.indexOf(v) === i).slice(0, 4)), x }; });
    runMini(el, 'Number quiz', qs.map((q) => ({ ...q, ch: q.ch.includes(q.a) ? q.ch : shuffle([q.a, ...q.ch.slice(0, 3)]) })), (q) => html`<span class="small">From ${srcs(q.x.refs)}</span>`, draw);
  };
  draw();
  on(el, 'click', '[data-hide]', () => { hide = !hide; draw(); });
  on(el, 'click', '[data-flip]', (e, t) => t.classList.toggle('hid'));
  on(el, 'click', '[data-print]', () => window.print());
  on(el, 'click', '[data-lquiz]', quiz);
  on(el, 'click', '[data-lg]', (e, t) => { e.preventDefault(); el.querySelector('#lg-' + t.dataset.lg)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
}

// ------------------------------------------------------------------ pathways
// Every chain is from the lecture notes, a slide on each step. Four ways to use one: walk through it (with the slide
// picture of the step you are on), put it in order, find the missing link, and "what comes next?". Mixed quizzes run
// across all of them. Scores live in the synced map learn:<block> as pw:<id> = {slips, at} (best order run).
const PWG = { 'Nerve and muscle': '#3D7EA6', Pain: '#B8505B', 'Circulation and shock': '#C0713B', 'Bone and minerals': '#4A6650', 'Purines and gout': '#7B5EA7' };
const stLec = (p, st) => st[3] || p.lec;
function pwQuiz(P, kind, only) {
  const pool = only ? [only] : P; const qs = [];
  for (const p of shuffle(pool.slice())) {
    const idx = kind === 'next' ? p.steps.slice(0, -1).map((x, i) => i) : p.steps.map((x, i) => i);
    for (const i of (only ? shuffle(idx) : [pick(idx)])) {
      const ans = kind === 'next' ? p.steps[i + 1] : p.steps[i];
      // wrong choices: for 'next', the other steps of the same chain (the real test); for a gap, steps of other chains in the group
      const own = kind === 'next' ? p.steps.filter((x) => x !== ans && x !== p.steps[i]).map((x) => x[0]) : [];
      const grp = P.filter((x) => x !== p && x.grp === p.grp).flatMap((x) => x.steps.map((y) => y[0]));
      const wrong = [...new Set([...shuffle(own), ...shuffle(grp)])].filter((x) => x !== ans[0]).slice(0, 3);
      const q = kind === 'next' ? `${p.title}: what comes right after “${p.steps[i][0]}”?`
        : html`<b>${p.title}</b>: what fills the gap?<ol class="pwq">${p.steps.map((x, j) => html`<li class="${j === i ? 'gap' : ''}">${j === i ? '?' : x[0]}</li>`)}</ol>`;
      qs.push({ q, a: ans[0], ch: shuffle([ans[0], ...wrong]), why: ans[1], lec: stLec(p, ans), s: ans[2] });
    }
    if (qs.length >= 10) break;
  }
  return qs.slice(0, only ? 99 : 10);
}
function pathways(el, P, which, bid) {
  const KEY = 'learn'; const sc = () => store.getMap(KEY, bid);
  const explain = (x) => html`${rich(x.why || '')} <span class="small">${src(x.lec, x.s)}</span>`;
  const quiz = (name, qs, back) => runMini(el, name, qs, explain, back);
  const one = (p) => { let k = 0; let mode = 'walk'; let order = []; let done = []; let miss = 0; let bad = null;
    const start = () => { order = shuffle(p.steps.map((x, i) => i)); done = []; miss = 0; bad = null; };
    const best = () => sc()['pw:' + p.id];
    const hacks = html`<details class="hacks section" id="pwh"><summary>${icon('spark')} Memory hacks from these slides</summary><div class="small muted">Loading…</div></details>`;
    const fillHacks = async () => { const box = el.querySelector('#pwh'); if (!box) return; const N = await D.need('notes').catch(() => null);
      const seen = new Set(); const out = p.hack ? [{ h: p.hack[0], l: p.lec, s: p.hack[1] }] : [];
      for (const st of p.steps) { const l = stLec(p, st); const id = l + '/' + st[2]; if (seen.has(id)) continue; seen.add(id);
        const sl = N?.[l]?.slides?.find((x) => x.s === st[2]); if (sl?.hack) out.push({ h: sl.hack, l, s: st[2] }); }
      const body = box.querySelector('div'); if (!body) return;
      mount(body, out.length ? html`<ul class="hacklist">${out.map((x) => html`<li>${raw(rich(x.h))} <span class="small">${src(x.l, x.s)}</span></li>`)}</ul><p class="small muted" style="margin:6px 0 0">From the lecture notes. A memory trick, not a fact to quote in the exam.</p>` : html`<p class="small muted" style="margin:0">The notes for these slides have no memory hack. Saying the chain aloud, one arrow at a time, works well.</p>`); };
    const draw = () => {
      const b0 = best();
      const head = html`<p><a href="#/pathways">${icon('left')} All pathways</a></p><h1>${p.title}</h1><p class="muted">${p.grp ? html`<span class="pill" style="--k:${PWG[p.grp] || '#666'}">${p.grp}</span> ` : ''}${p.steps.length} steps · from ${src(stLec(p, p.steps[0]), p.steps[0][2])} and the slides named on each step.${b0 ? html` <span class="pqacc ${b0.slips ? 'a' : 'g'}">${b0.slips ? `Best: ${b0.slips} slip${b0.slips > 1 ? 's' : ''}` : 'Perfect order'}</span>` : ''}</p>
        <div class="seg section pwseg" role="group"><button data-pm="walk" aria-pressed="${mode === 'walk'}">${icon('play')} Walk through</button><button data-pm="order" aria-pressed="${mode === 'order'}">${icon('shuffle')} Put it in order</button><button data-pm="gap" aria-pressed="${mode === 'gap'}">${icon('help')} Missing link</button><button data-pm="next" aria-pressed="${mode === 'next'}">${icon('right')} What comes next?</button></div>`;
      if (mode === 'order') {
        const fin = done.length === p.steps.length;
        if (fin && !bad) { const o = best(); if (!o || miss < o.slips) store.setIn(KEY, bid, 'pw:' + p.id, { slips: miss, at: Date.now() }); }
        mount(el, html`${head}<p class="small muted">Tap the steps in the right order, first to last.${miss ? ` Slips: ${miss}.` : ''}</p>
          <ol class="path section">${done.map((i) => html`<li class="shown"><b>${p.steps[i][0]}</b>${p.steps[i][1] ? html`<br><span class="small">${p.steps[i][1]}</span>` : ''}</li>`)}</ol>
          ${fin ? html`<div class="note ${miss ? '' : 'ok'} section"><b>${miss ? `Done with ${miss} slip${miss > 1 ? 's' : ''}.` : 'Perfect order.'}</b></div><div class="row"><button class="btn primary" data-again2>${icon('redo')} Again</button><button class="btn" data-pm="gap">Try the missing link ${icon('right')}</button></div>`
          : html`<div class="porder">${order.filter((i) => !done.includes(i)).map((i) => html`<button class="pstep ${bad === i ? 'bad' : ''}" data-ps="${i}">${p.steps[i][0]}</button>`)}</div>`}`);
        return;
      }
      if (mode === 'gap' || mode === 'next') {
        const box = document.createElement('div'); mount(el, head); el.appendChild(box);
        const qs = pwQuiz(P, mode, p); const back = () => { mode = 'walk'; draw(); };
        runMini(box, mode === 'gap' ? 'Missing link' : 'What comes next?', qs, explain, back);
        // the mode buttons in the head still switch modes
        el.querySelector('.pwseg').onclick = (e) => { const t = e.target.closest('[data-pm]'); if (!t) return; e.stopPropagation(); mode = t.dataset.pm; if (mode === 'order') start(); box.onclick = null; draw(); };
        return;
      }
      // the slide picture of this step, or of the nearest step that has one
      let fk = k; for (let d = 0; d < p.steps.length; d++) { const a = [k - d, k + d].find((j) => j >= 0 && j < p.steps.length && slideImg(stLec(p, p.steps[j]), p.steps[j][2])); if (a != null) { fk = a; break; } }
      const cur = p.steps[fk]; const im = slideImg(stLec(p, cur), cur[2]);
      mount(el, html`${head}<div class="pwalk section"><div><ol class="path">${p.steps.map((st, i) => html`<li class="${i < k + 1 ? 'shown' : ''} ${i === k ? 'cur' : ''}" data-pk="${i}"><b>${st[0]}</b>${st[1] ? html`<br><span class="small">${st[1]}</span>` : ''} <span class="small">${src(stLec(p, st), st[2])}</span></li>`)}</ol>
        <div class="row"><button class="btn" data-pv ${k === 0 ? 'disabled' : ''}>${icon('left')} Back</button><button class="btn primary" data-nx ${k >= p.steps.length - 1 ? 'disabled' : ''}>Next ${icon('right')}</button><button class="btn ghost" data-all>Show all</button></div></div>
        ${im ? html`<figure class="pwfig"><a href="#/lecture/${encodeURIComponent(stLec(p, cur))}/${cur[2]}"><img data-img="${im}" alt="Slide ${cur[2]} of ${stLec(p, cur)}"></a><figcaption class="small muted">${fk === k ? `Step ${k + 1} on the slide` : `Nearest slide picture (step ${fk + 1})`} · ${stLec(p, cur)} slide ${cur[2]}</figcaption></figure>` : ''}</div>${hacks}`);
      D.hydrate(el); fillHacks();
    };
    draw();
    el.onclick = (e) => { if (mode === 'gap' || mode === 'next') return; const li = e.target.closest('[data-pk]'); if (li && mode === 'walk' && !e.target.closest('a')) { k = +li.dataset.pk; draw(); return; }
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.pm) { mode = t.dataset.pm; if (mode === 'order') start(); }
      else if (t.hasAttribute('data-nx')) k++; else if (t.hasAttribute('data-pv')) k--; else if (t.hasAttribute('data-all')) k = p.steps.length - 1;
      else if (t.dataset.ps != null) { const i = +t.dataset.ps; if (i === done.length) { done.push(i); bad = null; } else { miss++; bad = i; } }
      else if (t.hasAttribute('data-again2')) start(); else return; draw(); };
  };
  const p = P.find((x) => x.id === which); if (p) return one(p);
  const list = () => {
    const s = sc(); const perfect = P.filter((x) => s['pw:' + x.id] && !s['pw:' + x.id].slips).length; const tried = P.filter((x) => s['pw:' + x.id]).length;
    const groups = [...new Set(P.map((x) => x.grp || 'Other'))];
    mount(el, html`<div class="phead"><h1>Pathways</h1><p class="muted">${P.length} chains from the physiology, biochemistry and pathology lectures. Walk through one step at a time with the slide beside you, then test yourself: put it in order, find the missing link, or say what comes next.</p></div>
      <div class="pqstats section"><div><b>${P.length}</b><span>pathways</span></div><div><b>${tried}</b><span>put in order</span></div><div><b>${perfect}</b><span>perfect, no slips</span></div></div>
      <section class="section"><h2 style="margin-bottom:10px">Quick tests across all pathways</h2><div class="fcquick">
        <button class="fcq" data-mq="next" style="--k:#3D7EA6">${icon('right')}<b>What comes next?</b><span>10 mixed questions</span></button>
        <button class="fcq" data-mq="gap" style="--k:#7B5EA7">${icon('help')}<b>Missing link</b><span>10 chains, one step hidden</span></button>
        <button class="fcq" data-mq="rand" style="--k:#C0713B">${icon('shuffle')}<b>Random pathway</b><span>${tried < P.length ? 'One you have not ordered yet' : 'Any of them'}</span></button>
      </div></section>
      ${groups.map((g) => html`<section class="section"><h2 style="--k:${PWG[g] || '#666'}" class="pwgh">${g}</h2><div class="grid wide">${P.filter((x) => (x.grp || 'Other') === g).map((x) => { const r = s['pw:' + x.id]; return html`<a class="card link pcard" href="#/pathways/${x.id}"><h3>${x.title}</h3><ol class="pmini">${x.steps.slice(0, 3).map((st) => html`<li>${st[0]}</li>`)}${x.steps.length > 3 ? html`<li class="muted">… ${x.steps.length - 3} more</li>` : ''}</ol><p class="small muted spread" style="margin:0"><span>${x.steps.length} steps · ${x.lec}</span>${r ? html`<span class="pqacc ${r.slips ? 'a' : 'g'}">${r.slips ? `${r.slips} slip${r.slips > 1 ? 's' : ''}` : 'Perfect'}</span>` : ''}</p></a>`; })}</div></section>`)}`);
    el.onclick = (e) => { const t = e.target.closest('[data-mq]'); if (!t) return; const m = t.dataset.mq;
      if (m === 'rand') { const s2 = sc(); const left = P.filter((x) => !s2['pw:' + x.id]); location.hash = '#/pathways/' + pick(left.length ? left : P).id; return; }
      quiz(m === 'gap' ? 'Missing link' : 'What comes next?', pwQuiz(P, m), list); };
  };
  list();
}

// ------------------------------------------------------------------ mind maps
function mindmap(el, notes, b, code) {
  const lecs = b.lectures.filter((l) => notes[l.code]);
  if (!code || !notes[code]) {
    mount(el, html`<div class="phead"><h1>Mind maps</h1><p class="muted">One map per lecture, made from its study notes: the lecture's sections, each slide, and its one-line summary. Tap to open a branch.</p></div><div class="grid wide section">${lecs.map((l) => html`<a class="card link" href="#/mindmap/${encodeURIComponent(l.code)}"><span class="pill block">${l.code}</span><h3 style="margin-top:6px">${l.title}</h3></a>`)}</div>`);
    return;
  }
  const l = b.lectures.find((x) => x.code === code); const S = notes[code].slides.filter((s) => !/^(Thank|References?\b|Contents|What this lecture covers|Objectives|End of lecture|Opening images)/i.test(plain(s.t)));
  // branches: a "Section title" slide starts a new branch; slides before the first one go under "Introduction"
  const br = []; let cur = { t: 'Introduction', s: null, kids: [] };
  for (const s of S) { if (/^section\s*[:–-]/i.test(plain(s.t)) || /^section title/i.test((s.b || [])[0] || '')) { if (cur.kids.length) br.push(cur); cur = { t: plain(s.t).replace(/^section\s*[:–-]\s*/i, '').replace(/^./, (c) => c.toUpperCase()), s: s.s, kids: [] }; } else cur.kids.push(s); }
  br.push(cur);
  const branches = br.filter((x) => x.kids.length);
  // lectures without section slides: group by 6 slides so the map stays readable
  // lectures without section slides: cut where one slide's title shares no word with the next (a new topic), then
  // join small pieces so every branch holds 3 to 9 slides
  const tw = (t) => plain(t).toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 3 && !/^(with|from|their|this|that|part|figure|figures|continued|other)$/.test(w)).map((w) => w.replace(/(ies|es|s)$/, ''));
  const segs = []; for (const sl of S) { const last = segs[segs.length - 1]; const prev = last?.[last.length - 1]; if (last && prev && tw(prev.t).some((w) => tw(sl.t).includes(w))) last.push(sl); else segs.push([sl]); }
  const merged = []; for (const sg of segs) { const last = merged[merged.length - 1]; if (last && (last.length < 3 || sg.length < 3) && last.length + sg.length <= 9) last.push(...sg); else merged.push([...sg]); }
  const sized = merged.flatMap((m) => (m.length > 9 ? Array.from({ length: Math.ceil(m.length / 7) }, (_, i) => m.slice(i * 7, i * 7 + 7)) : [m]));
  const groups = branches.length > 1 ? branches : sized.map((kids) => ({ t: plain(kids[0].t), kids }));
  // branch names: the slide title most of its slides share a word with (a chunk's own theme), else its first title
  const STOP = new Set(['the', 'and', 'of', 'in', 'to', 'a', 'an', 'for', 'with', 'its', 'on', 'part', 'i', 'ii', 'iii', 'figures', 'figure', 'continued', 'cont']);
  const words = (t) => plain(t).toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w));
  for (const g of groups) if (branches.length <= 1) { let best = g.kids[0]; let bs = -1; for (const k of g.kids) { const ws = new Set(words(k.t)); const sc = g.kids.filter((o) => o !== k && words(o.t).some((w) => ws.has(w))).length; if (sc > bs) { bs = sc; best = k; } } g.t = plain(best.t); }
  const COLS = ['#4A6650', '#3D7EA6', '#C0713B', '#7B5EA7', '#B8505B', '#3E8E7E', '#A88A2C', '#5C6F91', '#9C5A8A', '#5E8C3A'];
  const open = new Set(); let recall = false; let sel = null;
  const draw = () => {
    mount(el, html`<p class="noprint"><a href="#/mindmap">${icon('left')} All mind maps</a></p>
      <div class="spread"><div><span class="pill block">${code}</span><h1 style="margin-top:6px">${l?.title || code}</h1><p class="muted small" style="margin:0">${groups.length} branches · ${S.length} slides. Tap a branch to open it, tap a slide to read it.</p></div>
      <span class="row noprint"><button class="btn sm" data-openall>${open.size === groups.length ? 'Close all' : 'Open all'}</button><button class="btn sm ${recall ? 'primary' : ''}" data-recall aria-pressed="${recall}">${icon('eye')} Recall mode</button><a class="btn sm" href="#/teach/${encodeURIComponent(code)}">${icon('play')} Teach me</a><button class="btn sm" data-print>${icon('dl')} Print</button></span></div>
      ${recall ? html`<p class="note small section">Recall mode: the slides are hidden. Say what is under each branch, then tap to check.</p>` : ''}
      <div class="mmc section" id="mmc"><svg class="mmlines" id="mmlines" aria-hidden="true"></svg>
        <div class="mmn mm-rootn" data-node="root">${l?.title || code}</div>
        ${groups.map((g, i) => html`<button class="mmn mm-brn ${open.has(i) ? 'open' : ''}" data-br="${i}" style="--mc:${COLS[i % COLS.length]}">${g.t} <span class="mmc-n">${g.kids.length}</span></button>
          ${open.has(i) ? g.kids.map((k, j) => html`<button class="mmn mm-leaf ${recall && !(sel && sel.i === i && sel.j === j) ? 'hide' : ''} ${sel && sel.i === i && sel.j === j ? 'sel' : ''}" data-leaf="${i}:${j}" style="--mc:${COLS[i % COLS.length]}"><b>${plain(k.t)}</b></button>`) : ''}`)}
      </div>
      <div id="mmdet" class="mmdet section"></div>
      <div class="mm-print">${groups.map((g) => html`<h3>${g.t}</h3><ul>${g.kids.map((k) => html`<li><b>${plain(k.t)}</b>${k.one ? ` · ${plain(k.one)}` : ''}</li>`)}</ul>`)}</div>`);
    layout(); detail();
  };
  // Root in the middle, branches on both sides, open branches' slides further out; lines drawn as curves.
  const layout = () => {
    const box = el.querySelector('#mmc'); if (!box) return; const W = box.clientWidth; const narrow = W < 820;
    box.classList.toggle('narrow', narrow);
    const root = box.querySelector('.mm-rootn'); const svg = box.querySelector('#mmlines'); const paths = [];
    const half = Math.ceil(groups.length / 2); const GAP = 10;
    const place = (n, x, y, side) => { n.style.left = (side < 0 ? x - n.offsetWidth : side > 0 ? x : x - n.offsetWidth / 2) + 'px'; n.style.top = y - n.offsetHeight / 2 + 'px'; };
    const curve = (x1, y1, x2, y2, c, w) => paths.push(`<path d="M${x1} ${y1} C${(x1 + x2) / 2} ${y1}, ${(x1 + x2) / 2} ${y2}, ${x2} ${y2}" stroke="${c}" stroke-width="${w}" fill="none" stroke-linecap="round"/>`);
    if (narrow) { // one column: root on top, branches below, slides under their branch
      let y = 0; const x0 = 8; root.style.left = x0 + 'px'; root.style.top = '0px'; y = root.offsetHeight + 18;
      groups.forEach((g, i) => { const bn = box.querySelector(`[data-br="${i}"]`); bn.style.left = x0 + 18 + 'px'; bn.style.top = y + 'px'; curve(x0 + 10, root.offsetHeight, x0 + 18, y + bn.offsetHeight / 2, COLS[i % COLS.length], 3); y += bn.offsetHeight + GAP;
        box.querySelectorAll(`[data-leaf^="${i}:"]`).forEach((ln) => { ln.style.left = x0 + 46 + 'px'; ln.style.top = y + 'px'; curve(x0 + 30, y - 4, x0 + 46, y + ln.offsetHeight / 2, COLS[i % COLS.length], 1.6); y += ln.offsetHeight + 6; }); y += 6; });
      box.style.height = y + 10 + 'px'; svg.setAttribute('viewBox', `0 0 ${W} ${y + 10}`); svg.innerHTML = paths.join(''); return;
    }
    const cx = W / 2; const bx = Math.max(root.offsetWidth / 2 + 50, W * 0.14);
    const sides = [groups.map((g, i) => i).slice(0, half), groups.map((g, i) => i).slice(half)];
    // the slides of a branch sit 36 px beyond it and may use the rest of that side
    groups.forEach((g, i) => { const bn = box.querySelector(`[data-br="${i}"]`); const room = W / 2 - bx - bn.offsetWidth - 40; box.querySelectorAll(`[data-leaf^="${i}:"]`).forEach((ln) => { ln.style.maxWidth = Math.max(120, room) + 'px'; }); });
    const hOf = (i) => { const bn = box.querySelector(`[data-br="${i}"]`); const ls = [...box.querySelectorAll(`[data-leaf^="${i}:"]`)]; return Math.max(bn.offsetHeight, ls.reduce((a, n) => a + n.offsetHeight + 6, 0)) + 14; };
    const tot = sides.map((ids) => ids.reduce((a, i) => a + hOf(i), 0)); const H = Math.max(...tot, root.offsetHeight + 40) + 20;
    place(root, cx, H / 2, 0);
    sides.forEach((ids, sdx) => { const sg = sdx === 0 ? 1 : -1; let y = (H - tot[sdx]) / 2;
      for (const i of ids) { const h = hOf(i); const bn = box.querySelector(`[data-br="${i}"]`); const by = y + h / 2; const c = COLS[i % COLS.length];
        place(bn, cx + sg * bx, by, sg); const bEdge = cx + sg * bx; curve(cx + sg * (root.offsetWidth / 2 - 6), H / 2, bEdge, by, c, 3.2);
        const ls = [...box.querySelectorAll(`[data-leaf^="${i}:"]`)]; let ly = by - ls.reduce((a, n) => a + n.offsetHeight + 6, -6) / 2;
        const bOut = bEdge + sg * bn.offsetWidth; const lx = bOut + sg * 36;
        for (const ln of ls) { const yy = ly + ln.offsetHeight / 2; place(ln, lx, yy, sg); curve(bOut, by, lx, yy, c, 1.6); ly += ln.offsetHeight + 6; }
        y += h; } });
    box.style.height = H + 'px'; svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.innerHTML = paths.join('');
  };
  const detail = () => {
    const d = el.querySelector('#mmdet'); if (!d) return; if (!sel) { d.hidden = true; return; }
    const k = groups[sel.i].kids[sel.j]; d.hidden = false;
    mount(d, html`<article class="card" style="border-left:4px solid ${COLS[sel.i % COLS.length]}"><div class="spread"><h3 style="margin:0">${plain(k.t)} <span class="muted small">· slide ${k.s}</span></h3><button class="btn ghost icon-btn" data-closedet aria-label="Close">${icon('x')}</button></div>
      ${k.b?.length ? html`<ul style="margin:10px 0 0">${k.b.map((x) => html`<li>${rich(x)}</li>`)}</ul>` : ''}${k.one ? html`<p style="margin:10px 0 0"><b>In one line:</b> ${rich(k.one)}</p>` : ''}${k.hack ? html`<div class="hack small" style="margin-top:8px"><b>Memory hack:</b> ${rich(k.hack)}</div>` : ''}
      <p style="margin:12px 0 0"><a class="btn sm" href="#/lecture/${encodeURIComponent(code)}/${k.s}">Open slide ${k.s} in the notes</a></p></article>`);
  };
  draw();
  const ro = new ResizeObserver(() => layout()); const box0 = () => el.querySelector('#mmc'); if (box0()) ro.observe(el);
  on(el, 'click', '[data-br]', (e, t) => { const i = +t.dataset.br; if (open.has(i)) open.delete(i); else open.add(i); draw(); });
  on(el, 'click', '[data-leaf]', (e, t) => { const [i, j] = t.dataset.leaf.split(':').map(Number); sel = sel && sel.i === i && sel.j === j ? null : { i, j }; draw(); if (sel) el.querySelector('#mmdet')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); });
  on(el, 'click', '[data-closedet]', () => { sel = null; draw(); });
  on(el, 'click', '[data-openall]', () => { if (open.size === groups.length) open.clear(); else groups.forEach((g, i) => open.add(i)); draw(); });
  on(el, 'click', '[data-recall]', () => { recall = !recall; sel = null; if (recall) groups.forEach((g, i) => open.add(i)); draw(); });
  on(el, 'click', '[data-print]', () => window.print());
  return () => ro.disconnect();
}
