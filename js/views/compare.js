// "Tell them apart": every comparison in the lecture notes (compare.json, made by build/compare_data.py from the
// notes' own words), laid out side by side, with three ways to learn each one:
//   Side by side  - the comparison in columns, each thing in its own colour, with the slide picture
//   Cover & check - the same layout with the answers hidden; tap to reveal
//   Quiz          - "which one is this?" questions made from the comparison itself (a cell, or one line of a side)
// A mixed quiz (#/compare/quiz, #/compare/quiz/weak) draws from all of them. Scores are kept per device: cmp:<bid>.
import * as store from '../store.js';
import { html, mount, icon, on, shuffle, rich, raw } from '../ui.js';
import { block } from './common.js';
import * as D from '../data.js';

const COLS = ['#3D7EA6', '#C0713B', '#4A6650', '#7B5EA7', '#B8505B', '#3E8E7E', '#A88A2C', '#5C6F91'];
const plain = (s) => String(s || '').replace(/\*\*/g, '');
const norm = (s) => plain(s).toLowerCase().replace(/\s+/g, ' ').trim();
const imgName = (it) => { const m = D.manifest()?.img || {}; const c = it.lec.replace(/\./g, '-').replace(/\s/g, ''); return [`ai_${c}_${it.s}.webp`, `sl_${c}_${it.s}.webp`].find((n) => m[n]) || null; };

// the things being compared
export function names(it) {
  if (it.kind === 'sides') return it.sides.map((s) => s.n);
  if (it.kind === 'table') return it.axis === 'col' ? it.h.slice(1) : it.rows.map((r) => r[0]);
  return [];
}
// words of a name worth hiding in a clue ("Aδ fibres" -> aδ, fibres)
const nameWords = (n) => plain(n).replace(/\(.*?\)/g, ' ').split(/[\s/,–-]+/).filter((w) => w.length > 2 && !/^(and|the|with|from|for|type|fibres?|compartment|muscles?|bone|pain)$/i.test(w));
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function mask(text, allNames) {
  let t = String(text);
  for (const n of allNames) for (const w of nameWords(n)) t = t.replace(new RegExp(`(^|[^\\p{L}])(${escRe(w)})(?=[^\\p{L}]|$)`, 'giu'), '$1▢▢▢');
  return t;
}
// questions made from one comparison; each has a clue, the choices (names) and the answer
export function questions(it) {
  const Q = []; const N = names(it); if (N.length < 2) return Q;
  if (it.kind === 'table' && it.axis === 'col') {
    for (const r of it.rows) for (let j = 1; j < r.length; j++) {
      const v = r[j]; if (!plain(v).trim() || /^[—–-]$/.test(v.trim())) continue;
      if (r.filter((x, k) => k > 0 && norm(x) === norm(v)).length > 1) continue;
      Q.push({ id: it.id, feat: r[0], clue: mask(v, N), ans: it.h[j], ch: N });
    }
  } else if (it.kind === 'table') {
    for (let j = 1; j < it.h.length; j++) for (const r of it.rows) {
      const v = r[j]; if (!plain(v || '').trim() || /^[—–-]$/.test(String(v).trim())) continue;
      if (it.rows.filter((x) => norm(x[j]) === norm(v)).length > 1) continue;
      Q.push({ id: it.id, feat: it.h[j], clue: mask(v, N), ans: r[0], ch: N, ask: it.h[0] });
    }
  } else if (it.kind === 'sides') {
    for (const sd of it.sides) for (const x of sd.x) {
      const c = mask(x, N); if (plain(c).replace(/▢/g, '').trim().length < 12) continue;
      Q.push({ id: it.id, clue: c, ans: sd.n, ch: N });
    }
  }
  return Q;
}

export async function render(el, rest) {
  const b = await block(); const bid = b.block.id;
  const C = (await D.need('compare')).items; const title = (c) => b.lectures.find((l) => l.code === c)?.title || c;
  const key = 'cmp:' + bid; const score = () => store.get(key, {});
  const saveScore = (id, right, n) => { const s = score(); const o = s[id] || { best: 0, n: 0 }; const p = Math.round((100 * right) / n); s[id] = { best: Math.max(o.best, p), last: p, n: o.n + 1, at: Date.now() }; store.set(key, s); };
  const mastered = (id) => (score()[id]?.best || 0) === 100;
  if (rest?.[0] === 'quiz') return quiz(el, C, rest[1] === 'weak', { title, score, saveScore, mastered });
  const it = rest?.[0] && C.find((x) => x.id === rest[0]);
  if (it) return detail(el, it, rest[1] || 'side', { title, score, saveScore, C });
  return list(el, C, { title, score, mastered });
}

// ------------------------------------------------------------------ the list
function list(el, C, { title, score, mastered }) {
  const subs = [...new Set(C.map((x) => x.subj))];
  let f = ''; let sj = store.get('ui:cmpSubj', ''); if (sj && !subs.includes(sj)) sj = '';
  const done = C.filter((x) => mastered(x.id)).length; const tried = C.filter((x) => score()[x.id]).length;
  const draw = () => {
    const m = (x) => (!sj || x.subj === sj) && (!f || (x.t + ' ' + names(x).join(' ') + ' ' + x.lec + ' ' + title(x.lec)).toLowerCase().includes(f));
    const L = C.filter(m);
    mount(el.querySelector('#cl'), L.length ? html`<div class="cmpgrid">${L.map((x) => { const N = names(x); const sc = score()[x.id];
      return html`<a class="cmpcard ${mastered(x.id) ? 'got' : ''}" href="#/compare/${x.id}"><span class="cmpnames">${N.length ? N.slice(0, 4).map((n, i) => html`<span class="cmpn" style="--k:${COLS[i % COLS.length]}">${plain(n).replace(/\s*\(.*?\)\s*/g, ' ').trim()}</span>`) : html`<span class="cmpn" style="--k:${COLS[0]}">Feature by feature</span>`}${N.length > 4 ? html`<span class="cmpn more">+${N.length - 4}</span>` : ''}</span>
        <b>${x.t}</b><span class="small muted">${x.lec} · slide ${x.s} · ${title(x.lec)}</span>
        ${sc ? html`<span class="cmpsc">${mastered(x.id) ? html`${icon('check')} Mastered` : html`Best ${sc.best}%`}</span>` : ''}</a>`; })}</div>`
      : html`<p class="muted section">Nothing matches. Try another word.</p>`);
  };
  mount(el, html`<div class="phead"><h1>Tell them apart</h1><p class="muted">Things that look alike, side by side, straight from the lecture slides. Open one to study it, cover it and check yourself, or take its quiz.</p></div>
    <div class="cmphero section"><div><b>${C.length}</b><span>comparisons</span></div><div><b>${done}</b><span>mastered</span></div><div><b>${tried - done}</b><span>still learning</span></div>
      <span class="row"><a class="btn primary" href="#/compare/quiz">${icon('bolt')} Quiz me on everything</a>${tried > done ? html`<a class="btn" href="#/compare/quiz/weak">${icon('redo')} Only the ones I miss</a>` : ''}</span></div>
    <div class="cmptools"><label class="field" style="margin:0;flex:1;min-width:220px"><span class="sr">Filter</span><input id="cf" type="search" placeholder="Find… e.g. pain, pelvis, fibres, compartment" autocomplete="off"></label></div>
    <div class="chips section" role="group" aria-label="Subject"><button class="chip" data-sj="" aria-pressed="${!sj}">All</button>${subs.map((s) => html`<button class="chip" data-sj="${s}" aria-pressed="${sj === s}">${s} <small>${C.filter((x) => x.subj === s).length}</small></button>`)}</div>
    <div id="cl"></div>`);
  draw();
  on(el, 'input', '#cf', (e) => { f = e.target.value.trim().toLowerCase(); draw(); });
  on(el, 'click', '[data-sj]', (e, t) => { sj = t.dataset.sj; store.set('ui:cmpSubj', sj); for (const c of el.querySelectorAll('[data-sj]')) c.setAttribute('aria-pressed', String(c === t)); draw(); });
}

// ------------------------------------------------------------------ one comparison
function view(it, cover) {
  const N = names(it); const cell = (c) => (cover ? html`<span class="cmpcell hid" data-flip tabindex="0" role="button" aria-label="Tap to show">${rich(c)}</span>` : rich(c));
  if (it.kind === 'sides') {
    return html`<div class="cmpsides" style="--n:${Math.min(N.length, 4)}">${it.sides.map((sd, i) => html`<section class="cmpside" style="--k:${COLS[i % COLS.length]}"><h3>${sd.n}</h3><ul>${sd.x.map((x) => html`<li>${cell(x)}</li>`)}</ul></section>`)}</div>`;
  }
  if (it.kind === 'rows') {
    return html`<div class="scroll" tabindex="0"><table class="cmptable"><thead><tr><th>Feature</th><th>How they differ</th></tr></thead><tbody>${it.rows.map((r) => html`<tr><th scope="row">${rich(r[0])}</th><td>${cell(r[1])}</td></tr>`)}</tbody></table></div>`;
  }
  const colAxis = it.axis === 'col';
  return html`<div class="scroll" tabindex="0"><table class="cmptable ${colAxis ? 'byc' : 'byr'}"><thead><tr>${it.h.map((c, j) => html`<th ${colAxis && j ? raw(`style="--k:${COLS[(j - 1) % COLS.length]}"`) : ''} class="${colAxis && j ? 'kh' : ''}">${rich(c)}</th>`)}</tr></thead>
    <tbody>${it.rows.map((r, i) => html`<tr>${r.map((c, j) => (j === 0 ? html`<th scope="row" ${!colAxis ? raw(`style="--k:${COLS[i % COLS.length]}"`) : ''} class="${!colAxis ? 'kh' : ''}">${rich(c)}</th>` : html`<td>${cell(c)}</td>`))}</tr>`)}</tbody></table></div>`;
}

function detail(el, it, tab, { title, score, saveScore, C }) {
  const Q = questions(it); const im = imgName(it); const N = names(it);
  const idx = C.indexOf(it); const prev = C[idx - 1]; const next = C[idx + 1];
  const tabs = [['side', 'Side by side', 'table'], ['cover', 'Cover & check', 'eye'], ...(Q.length ? [['quiz', `Quiz (${Math.min(Q.length, 8)})`, 'bolt']] : [])];
  if (!tabs.some((t) => t[0] === tab)) tab = 'side';
  const head = () => html`<p><a href="#/compare">${icon('left')} All comparisons</a></p>
    <div class="spread"><div><span class="pill block">${it.subj}</span><h1 style="margin:8px 0 4px">${it.t}</h1><p class="muted small" style="margin:0">From <a class="src" href="#/lecture/${encodeURIComponent(it.lec)}/${it.s}">${it.lec} · slide ${it.s}</a> · ${title(it.lec)}${score()[it.id] ? ` · your best ${score()[it.id].best}%` : ''}</p></div></div>
    ${N.length ? html`<p class="cmplegend">${N.map((n, i) => html`<span class="cmpn" style="--k:${COLS[i % COLS.length]}">${n}</span>`)}</p>` : ''}
    <div class="seg section" role="group" aria-label="How to study">${tabs.map(([k, t, ic]) => html`<button data-tab="${k}" aria-pressed="${tab === k}">${icon(ic)} ${t}</button>`)}</div>`;
  const foot = () => html`<div class="cmpnav section">${prev ? html`<a class="btn ghost" href="#/compare/${prev.id}/${tab === 'quiz' ? 'side' : tab}">${icon('left')} ${prev.t}</a>` : html`<span></span>`}${next ? html`<a class="btn ghost" href="#/compare/${next.id}/${tab === 'quiz' ? 'side' : tab}">${next.t} ${icon('right')}</a>` : ''}</div>`;
  const draw = () => {
    if (tab === 'quiz') return runQuiz();
    mount(el, html`${head()}
      ${tab === 'cover' ? html`<div class="spread section"><p class="small muted" style="margin:0">Say each answer out loud, then tap it to check.</p><span class="row"><button class="btn sm" data-all="1">Show all</button><button class="btn sm" data-all="0">Hide all</button></span></div>` : ''}
      ${it.lead?.length ? html`<p class="small muted section">${it.lead.map((x) => html`${rich(x)} `)}</p>` : ''}
      <div class="section">${view(it, tab === 'cover')}</div>
      ${im ? html`<figure class="cmpfig section"><img data-img="${im}" alt="Slide ${it.s} of lecture ${it.lec}"><figcaption class="small muted">The slide: ${it.lec} · slide ${it.s}</figcaption></figure>` : ''}
      <div class="row section">${Q.length ? html`<button class="btn primary" data-tab="quiz">${icon('bolt')} Quiz me on this</button>` : ''}<a class="btn" href="#/lecture/${encodeURIComponent(it.lec)}/${it.s}">${icon('book')} Open the notes</a></div>${foot()}`);
    D.hydrate(el);
  };
  // a short quiz on this one comparison: up to 8 questions, every thing compared asked at least once when possible
  let set = []; let i = 0; let right = 0; let missed = [];
  const runQuiz = () => {
    const byAns = {}; for (const q of shuffle([...Q])) (byAns[q.ans] ||= []).push(q);
    const picked = []; const want = Math.min(8, Q.length);
    while (picked.length < want) for (const a of Object.keys(byAns)) if (byAns[a].length && picked.length < want) picked.push(byAns[a].shift());
    set = shuffle(picked); i = 0; right = 0; missed = []; one();
  };
  const one = () => {
    if (i >= set.length) { saveScore(it.id, right, set.length);
      mount(el, html`${head()}<div class="card cmpdone section"><b class="big">${right} / ${set.length}</b><p>${right === set.length ? 'Mastered. You can tell them apart.' : 'Look at the ones you missed, then try again.'}</p>
        ${missed.length ? html`<ul class="small">${missed.map((q) => html`<li>${q.feat ? html`<b>${rich(q.feat)}:</b> ` : ''}${rich(q.clue)} → <b>${q.ans}</b></li>`)}</ul>` : ''}
        <span class="row"><button class="btn primary" data-again>${icon('redo')} Again</button><button class="btn" data-tab="side">${icon('table')} Study it</button></span></div>${foot()}`);
      return;
    }
    const q = set[i]; const ch = q.ch.length > 4 ? shuffle([q.ans, ...shuffle(q.ch.filter((c) => c !== q.ans)).slice(0, 3)]) : q.ch;
    mount(el, html`${head()}<div class="card cmpq section"><p class="small muted" style="margin:0 0 6px">Question ${i + 1} of ${set.length}${q.ask ? ` · which ${plain(q.ask).toLowerCase()}?` : ' · which one is this?'}</p>
      <p class="cmpclue">${q.feat ? html`<b>${rich(q.feat)}:</b> ` : ''}${rich(q.clue)}</p>
      <div class="cmpch">${ch.map((c) => html`<button class="btn cmpopt" data-a="${c}" style="--k:${COLS[N.indexOf(c) % COLS.length]}">${c}</button>`)}</div><div id="fb"></div></div>`);
  };
  const draw0 = draw;
  on(el, 'click', '[data-a]', (e, t) => {
    if (el.querySelector('.cmpch.done')) return; const q = set[i]; const good = t.dataset.a === q.ans; if (good) right++; else missed.push(q);
    el.querySelector('.cmpch').classList.add('done');
    for (const b of el.querySelectorAll('[data-a]')) { b.disabled = true; if (b.dataset.a === q.ans) b.classList.add('right'); else if (b === t) b.classList.add('wrong'); }
    mount(el.querySelector('#fb'), html`<p class="${good ? 'ok' : 'bad'} cmpfb">${good ? 'Right.' : html`It is <b>${q.ans}</b>.`}</p><button class="btn primary" data-next>${i + 1 < set.length ? 'Next' : 'See my score'} ${icon('right')}</button>`);
    el.querySelector('[data-next]')?.focus();
  });
  on(el, 'click', '[data-next]', () => { i++; one(); });
  on(el, 'click', '[data-again]', () => runQuiz());
  draw0();
  on(el, 'click', '[data-tab]', (e, t) => { tab = t.dataset.tab; history.replaceState(null, '', `#/compare/${it.id}/${tab}`); draw(); });
  on(el, 'click', '[data-flip]', (e, t) => t.classList.toggle('hid'));
  on(el, 'keydown', '[data-flip]', (e, t) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); t.classList.toggle('hid'); } });
  on(el, 'click', '[data-all]', (e, t) => { for (const c of el.querySelectorAll('.cmpcell')) c.classList.toggle('hid', t.dataset.all === '0'); });
}

// ------------------------------------------------------------------ mixed quiz
function quiz(el, C, weak, { title, score, saveScore, mastered }) {
  let pool = C.filter((x) => questions(x).length);
  if (weak) { const w = pool.filter((x) => score()[x.id] && !mastered(x.id)); pool = w.length ? w : pool; }
  let set; let i; let right; let res;
  const start = () => { set = shuffle(pool).slice(0, 10).map((x) => ({ it: x, q: shuffle(questions(x))[0] })); i = 0; right = 0; res = []; one(); };
  const one = () => {
    if (i >= set.length) {
      for (const r of res) saveScore(r.it.id, r.good ? 1 : 0, 1);
      return mount(el, html`<p><a href="#/compare">${icon('left')} All comparisons</a></p><div class="phead"><h1>${right} / ${set.length}</h1><p class="muted">Tap a comparison to study it.</p></div>
        <div class="stack section">${res.map((r) => html`<a class="card link cmpres ${r.good ? 'ok' : 'bad'}" href="#/compare/${r.it.id}"><span>${r.good ? icon('check') : icon('x')}</span><span><b>${r.it.t}</b><br><span class="small muted">${r.q.feat ? `${plain(r.q.feat)}: ` : ''}${plain(r.q.clue)} → ${r.q.ans}</span></span></a>`)}</div>
        <p class="row section"><a class="btn primary" href="#/compare/quiz${weak ? '/weak' : ''}" data-re>${icon('redo')} Another 10</a><a class="btn" href="#/compare">All comparisons</a></p>`);
    }
    const { it, q } = set[i]; const N = names(it); const ch = q.ch.length > 4 ? shuffle([q.ans, ...shuffle(q.ch.filter((c) => c !== q.ans)).slice(0, 3)]) : q.ch;
    mount(el, html`<p><a href="#/compare">${icon('left')} All comparisons</a></p>
      <div class="cmpbar" aria-hidden="true"><i style="width:${(100 * i) / set.length}%"></i></div>
      <div class="card cmpq section"><p class="small muted" style="margin:0 0 6px">${i + 1} of ${set.length} · <b>${it.t}</b> · ${it.lec}</p>
      <p class="cmpclue">${q.feat ? html`<b>${rich(q.feat)}:</b> ` : ''}${rich(q.clue)}</p>
      <div class="cmpch">${ch.map((c) => html`<button class="btn cmpopt" data-a="${c}" style="--k:${COLS[N.indexOf(c) % COLS.length]}">${c}</button>`)}</div><div id="fb"></div></div>`);
  };
  start();
  on(el, 'click', '[data-a]', (e, t) => {
    if (el.querySelector('.cmpch.done')) return; const { it, q } = set[i]; const good = t.dataset.a === q.ans; if (good) right++; res.push({ it, q, good });
    el.querySelector('.cmpch').classList.add('done');
    for (const b of el.querySelectorAll('[data-a]')) { b.disabled = true; if (b.dataset.a === q.ans) b.classList.add('right'); else if (b === t) b.classList.add('wrong'); }
    mount(el.querySelector('#fb'), html`<p class="${good ? 'ok' : 'bad'} cmpfb">${good ? 'Right.' : html`It is <b>${q.ans}</b>.`} <a href="#/compare/${it.id}" class="small">See the whole comparison</a></p><button class="btn primary" data-next>${i + 1 < set.length ? 'Next' : 'See my score'} ${icon('right')}</button>`);
    el.querySelector('[data-next]')?.focus();
  });
  on(el, 'click', '[data-next]', () => { i++; one(); });
  on(el, 'click', '[data-re]', (e) => { e.preventDefault(); start(); });
}
