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
import { block } from './common.js';
import * as D from '../data.js';

export const src = (lec, s, title) => html`<a class="src" href="#/lecture/${encodeURIComponent(lec)}/${s}" title="${title || ''}">${lec} · slide ${s}</a>`;
const srcs = (refs) => html`<span class="srcs">${refs.map((r) => src(r.lec, r.s))}</span>`;
const plain = (s) => String(s || '').replace(/\*\*/g, '');
const pick = (a) => a[Math.floor(Math.random() * a.length)];

export async function render(el, rest, ctx) {
  const v = ctx.view; const b = await block(); const bid = b.block.id;
  const title = (c) => b.lectures.find((l) => l.code === c)?.title || c;
  if (v === 'nerves') return nerves(el, await D.need('nerves'), bid);
  if (v === 'muscles') return muscles(el, await D.need('muscles'), bid);
  if (v === 'dermatomes') return derm(el, await D.need('derm'));
  if (v === 'labvalues') return labs(el, await D.need('labvalues'));
  if (v === 'pathways') return pathways(el, await D.need('pathways'), rest?.[0]);
  if (v === 'compare') return compare(el, await D.need('notes'), b, title);
  if (v === 'mindmap') return mindmap(el, await D.need('notes'), b, rest?.[0]);
}

// ------------------------------------------------------------------ nerves
function nerves(el, N, bid) {
  let limb = 'upper';
  const card = (n) => html`<article class="card nerve" id="n-${n.id}"><div class="spread"><h3 style="margin:0">${n.name}</h3><span class="pill">${n.roots}</span></div>
    <p class="small muted" style="margin:4px 0 8px">${n.origin}</p><p class="small"><b>Course:</b> ${n.course}</p>
    <p class="small"><b>Muscles:</b> ${n.motor.join(' · ')}</p><p class="small"><b>Skin:</b> ${n.skin}</p>
    ${n.injuries.length ? html`<div class="scroll"><table class="small"><thead><tr><th>Where it is hurt</th><th>Cause</th><th>Sign</th><th>What is lost</th></tr></thead><tbody>${n.injuries.map((i) => html`<tr><td>${i.site}</td><td>${i.causes}</td><td><b>${i.sign}</b></td><td>${i.loss}</td></tr>`)}</tbody></table></div>` : ''}
    ${n.hack ? html`<div class="hack small"><b>Memory hack:</b> ${n.hack}</div>` : ''}<p class="small" style="margin:8px 0 0">From ${srcs(n.refs)}</p></article>`;
  function list() {
    mount(el, html`<div class="phead"><h1>Nerve injuries</h1><p class="muted">Each nerve: where it runs, what it supplies, where it is hurt and the sign you see. Every line is from the lecture slides named under it.</p></div>
      <div class="spread"><div class="seg" role="group"><button data-limb="upper" aria-pressed="${limb === 'upper'}">Upper limb</button><button data-limb="lower" aria-pressed="${limb === 'lower'}">Lower limb</button></div>
        <button class="btn primary" data-quiz>${icon('play')} Quiz me (10)</button></div>
      <div class="chips section">${N.filter((n) => n.limb === limb).map((n) => html`<a class="chip" href="#n-${n.id}">${n.name.replace(/ nerve$/, '')}</a>`)}</div>
      <div class="stack section">${N.filter((n) => n.limb === limb).map(card)}</div>`);
  }
  function quiz() {
    // questions: sign → nerve; site/cause → sign; muscle → nerve; skin → nerve
    const pool = [];
    for (const n of N) {
      const others = N.filter((x) => x.id !== n.id && x.limb === n.limb);
      for (const i of n.injuries) if (i.sign && i.sign !== '—') pool.push({ q: `Which nerve injury gives “${i.sign}”${i.site && i.site !== '—' ? ` (lesion at: ${i.site.toLowerCase()})` : ''}?`, a: n.name, ch: [n.name, ...shuffle(others.filter((o) => !o.injuries.some((j) => j.sign === i.sign))).slice(0, 3).map((o) => o.name)], n });
      for (const mu of n.motor.slice(0, 3)) if (!/except|all /i.test(mu)) pool.push({ q: `Which nerve supplies ${mu.replace(/\s*\(.*\)$/, '')}?`, a: n.name, ch: [n.name, ...shuffle(others.filter((o) => !o.motor.some((x) => x.toLowerCase().includes(mu.toLowerCase().split(' (')[0])))).slice(0, 3).map((o) => o.name)], n });
      if (n.skin && n.skin !== '—') pool.push({ q: `Numb skin over: ${n.skin.toLowerCase()}. Which nerve?`, a: n.name, ch: [n.name, ...shuffle(others.filter((o) => o.skin !== n.skin)).slice(0, 3).map((o) => o.name)], n });
    }
    const qs = shuffle(pool).slice(0, 10).map((x) => ({ ...x, ch: shuffle([...new Set(x.ch)]) }));
    runMini(el, 'Nerve injuries · quiz', qs, (x) => html`${x.n.hack ? html`<div class="hack small">${x.n.hack}</div>` : ''}<p class="small">From ${srcs(x.n.refs)}</p>`, list);
  }
  list();
  on(el, 'click', '[data-limb]', (e, t) => { limb = t.dataset.limb; list(); });
  on(el, 'click', '[data-quiz]', quiz);
}

// a tiny multiple-choice runner for the Learn quizzes
export function runMini(el, name, qs, explain, back, onDone) {
  let i = 0, right = 0; const miss = [];
  const step = () => {
    if (i >= qs.length) { onDone?.(right, qs.length); mount(el, html`<div class="card" style="text-align:center"><div class="ring" style="--p:${pct(right, qs.length)};margin:8px auto 14px"><div>${pct(right, qs.length)}%</div></div><h1 style="font-size:1.5rem">${right} / ${qs.length}</h1><div class="row" style="justify-content:center"><button class="btn primary" data-again>${icon('refresh')} Again</button><button class="btn" data-back>Back</button></div></div>${miss.length ? html`<section class="section"><h2>Missed</h2><div class="stack">${miss.map((x) => html`<div class="card small"><b>${x.q}</b><br>Answer: ${x.a}</div>`)}</div></section>` : ''}`); return; }
    const x = qs[i];
    mount(el, html`<div class="spread"><b>${name} · ${i + 1}/${qs.length}</b><span class="pill ok">${right} right</span></div><article class="card section"><p class="q">${x.q}</p><div class="opts">${x.ch.map((c) => html`<button class="opt" data-c="${c}"><span class="t">${c}</span></button>`)}</div><div id="mx"></div></article>`);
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

// ------------------------------------------------------------------ muscles
function muscles(el, M, bid) {
  const regions = [...new Set(M.map((m) => m.region))]; let reg = store.get('ui:mreg', 'all');
  const F = { o: 'Origin', i: 'Insertion', n: 'Nerve', a: 'Action' };
  const list = () => {
    const ms = M.filter((m) => reg === 'all' || m.region === reg);
    mount(el, html`<div class="phead"><h1>Muscle drill</h1><p class="muted">Origin, insertion, nerve and action for ${M.length} muscles, copied from the lecture notes. A dash means the lecture does not give it.</p></div>
      <div class="spread"><label class="field" style="max-width:260px;margin:0"><span class="sr">Region</span><select id="mreg"><option value="all">All regions</option>${regions.map((r) => html`<option ${reg === r ? 'selected' : ''}>${r}</option>`)}</select></label>
        <span class="row"><button class="btn" data-drill="n">${icon('play')} Drill nerves</button><button class="btn" data-drill="a">Drill actions</button><button class="btn primary" data-drill="mix">Mixed drill</button></span></div>
      <div class="scroll section"><table class="small mtable"><thead><tr><th>Muscle</th><th>Origin</th><th>Insertion</th><th>Nerve</th><th>Action</th><th></th></tr></thead><tbody>${ms.map((m) => html`<tr><td><b>${m.name}</b></td><td>${m.o || '—'}</td><td>${m.i || '—'}</td><td>${m.n || '—'}</td><td>${m.a || '—'}</td><td>${src(m.lec, m.s)}</td></tr>`)}</tbody></table></div>`);
  };
  const drill = (f) => {
    const ms = M.filter((m) => reg === 'all' || m.region === reg);
    const qs = shuffle(ms.flatMap((m) => (f === 'mix' ? ['o', 'i', 'n', 'a'] : [f]).filter((k) => m[k]).map((k) => ({ m, k })))).slice(0, 12).map(({ m, k }) => {
      const wrong = shuffle([...new Set(M.filter((x) => x.region === m.region && x[k] && x[k] !== m[k]).map((x) => x[k]))]).slice(0, 3);
      return { q: `${m.name}: ${F[k].toLowerCase()}?`, a: m[k], ch: shuffle([m[k], ...wrong]), m };
    }).filter((x) => x.ch.length >= 3);
    runMini(el, 'Muscle drill', qs, (x) => html`<span class="small">${x.m.name} · from ${src(x.m.lec, x.m.s)}</span>`, list);
  };
  list();
  on(el, 'change', '#mreg', (e) => { reg = e.target.value; store.set('ui:mreg', reg); list(); });
  on(el, 'click', '[data-drill]', (e, t) => drill(t.dataset.drill));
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
function derm(el, Dm) {
  let limb = 'upper';
  const L = { upper: 'Upper limb', lower: 'Lower limb' };
  const draw = () => {
    const d = Dm[limb];
    mount(el, html`<div class="phead"><h1>Dermatomes & myotomes</h1><p class="muted">Tap a body area to see its root, or tap the root to check yourself. From ${srcs(d.refs)}.</p></div>
      <div class="spread"><div class="seg" role="group">${Object.entries(L).map(([k, t]) => html`<button data-limb="${k}" aria-pressed="${limb === k}">${t}</button>`)}</div><button class="btn primary" data-quiz>${icon('play')} Quiz me</button></div>
      ${d.note ? html`<p class="note warn small section">${d.note}</p>` : ''}
      <section class="section dmap-wrap"><h2>On the body</h2><p class="small muted" style="margin-top:-6px">Tap a coloured area, or a root below. Only the areas named in the lecture are coloured; grey parts are not covered by it.</p>
        <div class="dmap">${raw(MAPS[limb](d))}<div class="dmap-side"><div class="dmap-roots">${d.dermatomes.map(([r]) => html`<button class="chip" data-root="${r}" style="--rc:${RC[r] || '#888'}"><i></i>${r}</button>`)}</div><div class="dmap-info" id="dminfo"><p class="muted small" style="margin:0">Pick an area to see its root.</p></div><button class="btn sm" data-mapquiz>${icon('target')} Quiz me on the map</button></div></div></section>
      <section class="section"><h2>Dermatomes (skin)</h2><div class="tapgrid">${d.dermatomes.map(([r, a]) => html`<button class="tap" data-flip><b>${a}</b><span class="ans">${r}</span></button>`)}</div></section>
      <section class="section"><h2>Myotomes (movement)</h2><div class="tapgrid">${d.myotomes.map(([m, r]) => html`<button class="tap" data-flip><b>${m}</b><span class="ans">${r}</span></button>`)}</div></section>
      ${story(d, limb)}
      <section class="section"><h2>Reflexes</h2><div class="tapgrid">${d.reflexes.map(([m, r]) => html`<button class="tap" data-flip><b>${m}</b><span class="ans">${r}</span></button>`)}</div></section>
      ${d.hack ? html`<div class="hack small section"><b>Memory hack:</b> ${d.hack}</div>` : ''}${REFLEX_RHYME[limb] ? html`<div class="hack small section"><b>Reflex rhyme:</b> ${REFLEX_RHYME[limb]}</div>` : ''}`);
  };
  const quiz = () => {
    const d = Dm[limb]; const rows = [...d.dermatomes.map(([r, a]) => ({ q: `Which root supplies the skin of: ${a.toLowerCase()}?`, a: r, pool: d.dermatomes.map((x) => x[0]) })), ...d.dermatomes.map(([r, a]) => ({ q: `Where is the ${r} dermatome tested?`, a, pool: d.dermatomes.map((x) => x[1]) })), ...d.myotomes.map(([m, r]) => ({ q: `Which root(s) for ${m.toLowerCase()}?`, a: r, pool: d.myotomes.map((x) => x[1]) })), ...d.reflexes.map(([m, r]) => ({ q: `Roots of the ${m.toLowerCase()}${/jerk|reflex/i.test(m) ? '' : ' reflex'}?`, a: r, pool: [...d.reflexes.map((x) => x[1]), 'C5–C6', 'L3–L4', 'S1–S2', 'C7'] }))];
    const qs = shuffle(rows).slice(0, 10).map((x) => ({ ...x, ch: shuffle([x.a, ...shuffle([...new Set(x.pool.filter((p) => p !== x.a))]).slice(0, 3)]) }));
    runMini(el, `${L[limb]} roots`, qs, () => html`<span class="small">From ${srcs(Dm[limb].refs)}</span>`, draw);
  };
  let mq = null; // map quiz: { left: [roots], cur, right, n }
  const info = (h) => mount(el.querySelector('#dminfo'), h);
  const pick = (r) => {
    el.querySelectorAll('.dz').forEach((z) => z.classList.toggle('on', z.dataset.r === r));
    el.querySelectorAll('[data-root]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.root === r)));
  };
  const show = (r) => { const a = Dm[limb].dermatomes.find((x) => x[0] === r); pick(r); info(html`<p style="margin:0"><b style="color:${RC[r]}">${r}</b> · ${a ? a[1] : ''}</p>`); };
  const askNext = () => {
    if (!mq.left.length) { info(html`<p style="margin:0"><b>${mq.right} / ${mq.n}</b> found on the map.</p>`); pick(null); el.querySelector('.dmap').classList.remove('quiz'); mq = null; return; }
    mq.cur = mq.left.shift(); pick(null); info(html`<p style="margin:0">Tap the area of <b>${mq.cur}</b> <span class="muted small">(${mq.n - mq.left.length} of ${mq.n})</span></p>`);
  };
  draw();
  on(el, 'click', '.dz', (e, t) => {
    if (!mq) return show(t.dataset.r);
    const ok = t.dataset.r === mq.cur; if (ok) mq.right++;
    show(mq.cur); info(html`<p style="margin:0">${ok ? html`<b class="ok">Right.</b>` : html`<b class="err">That was ${t.dataset.r}.</b>`} ${mq.cur} is here: ${Dm[limb].dermatomes.find((x) => x[0] === mq.cur)[1]}.</p><button class="btn sm primary" data-mqnext style="margin-top:8px">Next</button>`);
  });
  on(el, 'click', '[data-root]', (e, t) => { if (!mq) show(t.dataset.root); });
  on(el, 'click', '[data-mapquiz]', () => { const rs = shuffle(Dm[limb].dermatomes.map((x) => x[0])); mq = { left: rs, n: rs.length, right: 0 }; el.querySelector('.dmap').classList.add('quiz'); askNext(); });
  on(el, 'click', '[data-mqnext]', () => askNext());
  on(el, 'click', '[data-limb]', (e, t) => { limb = t.dataset.limb; mq = null; draw(); });
  on(el, 'click', '[data-storyhide]', (e, t) => { const on2 = t.getAttribute('aria-pressed') !== 'true'; t.setAttribute('aria-pressed', String(on2)); t.closest('.mstory').classList.toggle('cover', on2); });
  on(el, 'click', '.mstory.cover .mroot', (e, t) => t.classList.toggle('show'));
  on(el, 'click', '[data-flip]', (e, t) => t.classList.toggle('on'));
  on(el, 'click', '[data-quiz]', quiz);
}

// ------------------------------------------------------------------ lab values
function labs(el, Lb) {
  let hide = false; const groups = [...new Set(Lb.map((x) => x.g))];
  const draw = () => mount(el, html`<div class="phead spread"><div><h1>Lab values & key numbers</h1><p class="muted">Normal ranges and the numbers the lectures stress, each with its slide.</p></div><span class="row noprint"><button class="btn" data-hide aria-pressed="${hide}">${icon('eye')} ${hide ? 'Show values' : 'Hide values (test me)'}</button><button class="btn" data-print>${icon('dl')} Print</button></span></div>
    ${groups.map((g) => html`<section class="section"><h2>${g}</h2><div class="card labs">${Lb.filter((x) => x.g === g).map((x) => html`<div class="labrow"><span><b>${x.name}</b><br>${srcs(x.refs)}</span><button class="labv ${hide ? 'hid' : ''}" data-flip>${x.v}</button></div>`)}</div></section>`)}`);
  draw();
  on(el, 'click', '[data-hide]', () => { hide = !hide; draw(); });
  on(el, 'click', '[data-flip]', (e, t) => t.classList.toggle('hid'));
  on(el, 'click', '[data-print]', () => window.print());
}

// ------------------------------------------------------------------ pathways
function pathways(el, P, which) {
  const one = (p) => { let k = 0;
    const draw = () => mount(el, html`<p><a href="#/pathways">${icon('left')} All pathways</a></p><h1>${p.title}</h1><p class="muted">From ${src(p.lec, p.steps[0][2])} and the slides named on each step. Tap Next to walk through it.</p>
      <ol class="path section">${p.steps.map(([t, d, s], i) => html`<li class="${i < k + 1 ? 'shown' : ''} ${i === k ? 'cur' : ''}"><b>${t}</b>${d ? html`<br><span class="small">${d}</span>` : ''} <span class="small">${src(p.lec, s)}</span></li>`)}</ol>
      <div class="row"><button class="btn" data-pv ${k === 0 ? 'disabled' : ''}>${icon('left')} Back</button><button class="btn primary" data-nx ${k >= p.steps.length - 1 ? 'disabled' : ''}>Next ${icon('right')}</button><button class="btn ghost" data-all>Show all</button></div>`);
    draw();
    el.onclick = (e) => { const t = e.target.closest('button'); if (!t) return; if (t.hasAttribute('data-nx')) k++; else if (t.hasAttribute('data-pv')) k--; else if (t.hasAttribute('data-all')) k = p.steps.length - 1; else return; draw(); };
  };
  const p = P.find((x) => x.id === which); if (p) return one(p);
  mount(el, html`<div class="phead"><h1>Pathways</h1><p class="muted">Step through the key physiology and biochemistry chains, one step at a time.</p></div><div class="grid wide section">${P.map((x) => html`<a class="card link" href="#/pathways/${x.id}"><h3>${x.title}</h3><p class="small muted">${x.steps.length} steps · ${x.lec}</p></a>`)}</div>`);
}

// ------------------------------------------------------------------ compare tables
function compare(el, notes, b, title) {
  const T = [];
  for (const l of b.lectures) for (const s of notes[l.code]?.slides || []) { const t = s.table; if (!t || t[1].length < 2) continue; const h = t[0]; if (h[1] === 'Origin') continue; if (h[0] === '' || h.length >= 3) T.push({ lec: l.code, s: s.s, t: plain(s.t), h, rows: t[1], subj: l.subject || 'Other' }); }
  let f = ''; let cover = false;
  const draw = () => {
    const m = (x) => !f || (x.t + ' ' + x.h.join(' ') + ' ' + x.rows.flat().join(' ')).toLowerCase().includes(f);
    const subs = [...new Set(T.map((x) => x.subj))];
    mount(el.querySelector('#ct'), html`${subs.map((sj) => { const L = T.filter((x) => x.subj === sj && m(x)); return L.length ? html`<section class="section"><h2>${sj}</h2><div class="stack">${L.map((x) => html`<article class="card"><div class="spread"><h3 style="margin:0">${x.t}</h3>${src(x.lec, x.s, title(x.lec))}</div><div class="scroll" style="margin-top:8px"><table class="small"><thead><tr>${x.h.map((c) => html`<th>${rich(c)}</th>`)}</tr></thead><tbody>${x.rows.map((r) => html`<tr>${r.map((c, j) => (j === 0 ? html`<td><b>${rich(c)}</b></td>` : html`<td><span class="cell ${cover ? 'hid' : ''}" data-flip>${rich(c)}</span></td>`))}</tr>`)}</tbody></table></div></article>`)}</div></section>` : ''; })}`);
  };
  mount(el, html`<div class="phead"><h1>Tell them apart</h1><p class="muted">Every side-by-side comparison from the lecture notes in one place (${T.length} tables). Turn on “Cover the answers” and tap a cell to check yourself.</p></div>
    <div class="spread"><label class="field" style="max-width:380px;margin:0"><span class="sr">Filter</span><input id="cf" type="search" placeholder="Filter… e.g. gout, nerve, fracture"></label><button class="btn" data-cover aria-pressed="false">${icon('eye')} Cover the answers</button></div><div id="ct"></div>`);
  draw();
  on(el, 'input', '#cf', (e) => { f = e.target.value.trim().toLowerCase(); draw(); });
  on(el, 'click', '[data-cover]', (e, t) => { cover = !cover; t.setAttribute('aria-pressed', cover); draw(); });
  on(el, 'click', '[data-flip]', (e, t) => t.classList.toggle('hid'));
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
