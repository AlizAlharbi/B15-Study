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
function derm(el, Dm) {
  let limb = 'upper';
  const L = { upper: 'Upper limb', lower: 'Lower limb' };
  const draw = () => {
    const d = Dm[limb];
    mount(el, html`<div class="phead"><h1>Dermatomes & myotomes</h1><p class="muted">Tap a body area to see its root, or tap the root to check yourself. From ${srcs(d.refs)}.</p></div>
      <div class="spread"><div class="seg" role="group">${Object.entries(L).map(([k, t]) => html`<button data-limb="${k}" aria-pressed="${limb === k}">${t}</button>`)}</div><button class="btn primary" data-quiz>${icon('play')} Quiz me</button></div>
      ${d.note ? html`<p class="note warn small section">${d.note}</p>` : ''}
      <section class="section"><h2>Dermatomes (skin)</h2><div class="tapgrid">${d.dermatomes.map(([r, a]) => html`<button class="tap" data-flip><b>${a}</b><span class="ans">${r}</span></button>`)}</div></section>
      <section class="section"><h2>Myotomes (movement)</h2><div class="tapgrid">${d.myotomes.map(([m, r]) => html`<button class="tap" data-flip><b>${m}</b><span class="ans">${r}</span></button>`)}</div></section>
      <section class="section"><h2>Reflexes</h2><div class="tapgrid">${d.reflexes.map(([m, r]) => html`<button class="tap" data-flip><b>${m}</b><span class="ans">${r}</span></button>`)}</div></section>
      ${d.hack ? html`<div class="hack small section"><b>Memory hack:</b> ${d.hack}</div>` : ''}`);
  };
  const quiz = () => {
    const d = Dm[limb]; const rows = [...d.dermatomes.map(([r, a]) => ({ q: `Which root supplies the skin of: ${a.toLowerCase()}?`, a: r, pool: d.dermatomes.map((x) => x[0]) })), ...d.dermatomes.map(([r, a]) => ({ q: `Where is the ${r} dermatome tested?`, a, pool: d.dermatomes.map((x) => x[1]) })), ...d.myotomes.map(([m, r]) => ({ q: `Which root(s) for ${m.toLowerCase()}?`, a: r, pool: d.myotomes.map((x) => x[1]) })), ...d.reflexes.map(([m, r]) => ({ q: `Roots of the ${m.toLowerCase()}${/jerk|reflex/i.test(m) ? '' : ' reflex'}?`, a: r, pool: [...d.reflexes.map((x) => x[1]), 'C5–C6', 'L3–L4', 'S1–S2', 'C7'] }))];
    const qs = shuffle(rows).slice(0, 10).map((x) => ({ ...x, ch: shuffle([x.a, ...shuffle([...new Set(x.pool.filter((p) => p !== x.a))]).slice(0, 3)]) }));
    runMini(el, `${L[limb]} roots`, qs, () => html`<span class="small">From ${srcs(Dm[limb].refs)}</span>`, draw);
  };
  draw();
  on(el, 'click', '[data-limb]', (e, t) => { limb = t.dataset.limb; draw(); });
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
  const groups = branches.length > 1 ? branches : Array.from({ length: Math.ceil(S.length / 6) }, (_, i) => ({ t: `${plain(S[i * 6].t)}${S.length > i * 6 + 1 ? ` … ${plain(S[Math.min(S.length, i * 6 + 6) - 1].t)}` : ''}`, kids: S.slice(i * 6, i * 6 + 6) }));
  mount(el, html`<p class="noprint"><a href="#/mindmap">${icon('left')} All mind maps</a></p><div class="spread"><div><span class="pill block">${code}</span><h1 style="margin-top:6px">${l?.title || code}</h1></div><span class="row noprint"><button class="btn sm" data-openall>Open all</button><button class="btn sm" data-print>${icon('dl')} Print</button></span></div>
    <div class="mm section"><div class="mm-root">${l?.title || code}</div><ul class="mm-br">${groups.map((g) => html`<li><details><summary>${g.t} <span class="muted small">(${g.kids.length})</span></summary><ul>${g.kids.map((s) => html`<li><a href="#/lecture/${encodeURIComponent(code)}/${s.s}"><b>${plain(s.t)}</b></a>${s.one ? html`<br><span class="small">${plain(s.one)}</span>` : ''}</li>`)}</ul></details></li>`)}</ul></div>`);
  on(el, 'click', '[data-openall]', () => el.querySelectorAll('.mm details').forEach((d) => { d.open = true; }));
  on(el, 'click', '[data-print]', () => { el.querySelectorAll('.mm details').forEach((d) => { d.open = true; }); window.print(); });
}
