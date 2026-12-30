// Practical tools, all built from material already on the site:
//   xray      - imaging questions (X-ray, CT, MRI, bone scan) from the bank and the AI practice questions
//   picards   - picture cards: a lab photo with its label hidden; say it, then check (OSPE gallery captions)
//   bones     - bone builder: every landmark the notes name on each bone and what attaches there (bones.json)
//   ospeday   - OSPE mock day: back-to-back stations, 2 minutes each as in the block book
//   cases     - patient cases: PBL cases revealed step by step, and every patient-story question
//   imgsearch - picture search across the gallery, lab models, stations and slide pictures (pics.json)
import * as store from '../store.js';
import * as D from '../data.js';
import { html, mount, icon, on, shuffle, pct, toast, $, toTop } from '../ui.js';
import { block, questions, aiQuestions } from './common.js';
import { runQuiz } from './quiz.js';
import { runMini, src, matchGame } from './learntools.js';
import { openViewer } from './viewer.js';

export async function render(el, rest, ctx) {
  const v = ctx.view; const b = await block(); const bid = b.block.id;
  if (v === 'xray') return xray(el, b, bid);
  if (v === 'picards') return picards(el, await D.need('pics'));
  if (v === 'bones') return bones(el, await D.need('bones'), await D.need('muscles').catch(() => []), bid);
  if (v === 'ospeday') return ospeday(el, bid);
  if (v === 'cases') return cases(el, b, bid, rest?.[0]);
  if (v === 'imgsearch') return imgsearch(el, await D.need('pics'));
}

// ------------------------------------------------------------------ imaging questions
const IMG = /x-?ray|radiograph|\bMRI\b|\bCT\b|imaging|bone scan|scintigraph|\bPET\b|SPECT|ultrasound|\bDEXA\b|DXA/i;
async function xray(el, b, bid) {
  const [bank, ai] = await Promise.all([questions(), aiQuestions()]);
  const all = [...bank, ...ai].filter((q) => !q.short && q.ch?.length && IMG.test(q.stem + ' ' + q.ch.map((c) => c[1]).join(' ')));
  const lecs = [...all.reduce((m, q) => m.set(q.lec, (m.get(q.lec) || 0) + 1), new Map())].sort((x, y) => y[1] - x[1]);
  const title = (c) => b.lectures.find((l) => l.code === c)?.title || c;
  let stop = null;
  const home = () => {
    stop?.(); stop = null;
    const qst = store.qstat(bid); const done = all.filter((q) => qst[q.id]?.a).length;
    mount(el, html`<div class="phead"><h1>X-ray & imaging</h1><p class="muted">Every question about X-rays, CT, MRI, bone scans and PET: ${all.filter((q) => !q.ai).length} past-paper questions and ${all.filter((q) => q.ai).length} AI practice questions. After each answer you get the explanation and, where there is one, the slide picture.</p></div>
      <div class="grid stats section"><div class="card stat"><b>${all.length}</b><span>imaging questions</span></div><div class="card stat"><b>${pct(done, all.length)}%</b><span>done (${done})</span></div></div>
      <div class="row section"><button class="btn primary" data-go="mix">${icon('play')} 20 mixed</button><button class="btn" data-go="new">Only ones I have not done</button><button class="btn" data-go="bank">Past papers only</button></div>
      <section class="section"><h2>By lecture</h2><div class="grid wide">${lecs.map(([c, n]) => html`<button class="card link" style="text-align:start;font:inherit;color:inherit;cursor:pointer" data-go="lec:${c}"><span class="pill block">${c}</span><h3 style="margin-top:6px">${title(c)}</h3><p class="small muted">${n} question${n > 1 ? 's' : ''}</p></button>`)}</div></section>`);
  };
  const go = (k) => {
    const qst = store.qstat(bid);
    let p = all;
    if (k === 'new') p = all.filter((q) => !qst[q.id]?.a);
    else if (k === 'bank') p = all.filter((q) => !q.ai);
    else if (k.startsWith('lec:')) p = all.filter((q) => q.lec === k.slice(4));
    p = k.startsWith('lec:') ? p : shuffle(p).slice(0, 20);
    if (!p.length) return toast('Nothing left here. Try another set.');
    const box = document.createElement('div'); el.replaceChildren(box); window.scrollTo({ top: 0 });
    stop = runQuiz(box, { bid, qs: p, mode: 'tutor', title: `X-ray & imaging · ${p.length} questions`, onExit: home, onRetry: (w) => { stop?.(); const b2 = document.createElement('div'); el.replaceChildren(b2); stop = runQuiz(b2, { bid, qs: w, mode: 'tutor', title: 'Imaging · retry', onExit: home }); } });
  };
  home();
  on(el, 'click', '[data-go]', (e, t) => go(t.dataset.go));
  return () => stop?.();
}

// ------------------------------------------------------------------ picture cards (label hidden)
function picards(el, P) {
  const deck = P.filter((p) => p.kind === 'gallery');
  const groups = [...new Set(deck.map((p) => p.grp))];
  let sel = store.get('ui:picg', 'all'); let list = []; let i = 0; let shown = false; let got = 0; const miss = [];
  const setup = () => mount(el, html`<div class="phead"><h1>Picture cards</h1><p class="muted">A lab photo with its label hidden. Say what it is out loud, then tap to check and mark yourself honestly. ${deck.length} photos from the OSPE slides gallery.</p></div>
    <label class="field" style="max-width:340px">Topic<select id="pg"><option value="all">All topics</option>${groups.map((g) => html`<option ${sel === g ? 'selected' : ''}>${g}</option>`)}</select></label>
    <div class="row"><button class="btn primary" data-start>${icon('play')} Start (${deck.filter((p) => sel === 'all' || p.grp === sel).length} cards)</button><a class="btn" href="#/slides">Open the gallery</a></div>`);
  const card = () => {
    if (i >= list.length) {
      mount(el, html`<div class="card" style="text-align:center"><div class="ring" style="--p:${pct(got, list.length)};margin:8px auto 14px"><div>${pct(got, list.length)}%</div></div><h1 style="font-size:1.5rem">${got} / ${list.length} known</h1><div class="row" style="justify-content:center">${miss.length ? html`<button class="btn primary" data-redo>Again with the ${miss.length} I missed</button>` : ''}<button class="btn" data-home>Done</button></div></div>`);
      return;
    }
    const p = list[i];
    mount(el, html`<div class="spread"><b>Card ${i + 1} / ${list.length}</b><span class="pill ok">${got} known</span></div>
      <article class="card section picard"><button class="qimg" data-zoom aria-label="Enlarge"><img data-img="${p.img}" alt="Lab photo to identify"></button>
        ${shown ? html`<p class="ans-cap"><b>${p.cap}</b><br><span class="small muted">${p.grp}</span></p><div class="row end"><button class="btn danger" data-mark="0">Missed it</button><button class="btn primary" data-mark="1">I knew it</button></div>` : html`<div class="row end" style="margin-top:12px"><button class="btn primary" data-show>${icon('eye')} Show the label</button></div>`}</article>`);
    D.hydrate(el);
  };
  const start = (arr) => { list = shuffle([...arr]); i = 0; got = 0; miss.length = 0; shown = false; toTop(); card(); };
  setup();
  on(el, 'change', '#pg', (e) => { sel = e.target.value; store.set('ui:picg', sel); setup(); });
  on(el, 'click', '[data-start]', () => start(deck.filter((p) => sel === 'all' || p.grp === sel)));
  on(el, 'click', '[data-show]', () => { shown = true; card(); });
  on(el, 'click', '[data-mark]', (e, t) => { const ok = t.dataset.mark === '1'; if (ok) got++; else miss.push(list[i]); store.setIn('ospes', D.currentBlockId(), `g/${list[i].img}:0`, ok ? 1 : 0); i++; shown = false; toTop(); card(); });
  on(el, 'click', '[data-redo]', () => start(miss.slice()));
  on(el, 'click', '[data-home]', setup);
  on(el, 'click', '[data-zoom]', () => { const p = list[i]; openViewer([{ src: () => D.imgURL(p.img), cap: shown ? p.cap : 'Name it, then close and tap “Show the label”' }], { title: 'Picture card' }); });
}

// ------------------------------------------------------------------ bone builder
function bones(el, B, M, bid) {
  const LIMB = { upper: 'Upper limb', trunk: 'Trunk', lower: 'Lower limb' };
  let cur = store.get('ui:bone', B[0]?.bone); let tab = 'marks'; let open = null;
  if (!B.some((x) => x.bone === cur)) cur = B[0]?.bone;
  const sc = () => store.getMap('learn', bid); const best = (bone) => sc()['bb:' + bone]?.best ?? null;
  const save = (bone, p0) => { const o = best(bone); if (o == null || p0 > o) store.setIn('learn', bid, 'bb:' + bone, { best: p0, at: Date.now() }); };
  const mus = (name) => M.find((m) => m.name === name);
  const cls = (p0) => (p0 == null ? '' : p0 >= 80 ? 'g' : p0 >= 50 ? 'a' : 'r');
  const head = () => { const tried = B.filter((x) => best(x.bone) != null).length; const good = B.filter((x) => (best(x.bone) ?? 0) >= 80).length;
    return html`<div class="phead"><h1>Bone builder</h1><p class="muted">Pick a bone: every landmark the lecture notes name on it, and the muscles that start (origin) or end (insertion) there. Then build it back from memory.</p></div>
      <div class="pqstats"><div><b>${B.length}</b><span>bones</span></div><div><b>${tried}</b><span>built at least once</span></div><div><b>${good}</b><span>built with 80%+</span></div></div>
      ${Object.entries(LIMB).map(([k, t]) => html`<div class="chips" style="margin-top:10px"><span class="small muted" style="align-self:center;min-width:80px">${t}</span>${B.filter((x) => x.limb === k).map((x) => { const p0 = best(x.bone); return html`<button class="chip" data-bone="${x.bone}" aria-pressed="${x.bone === cur}">${x.bone}${p0 != null ? html` <span class="pqacc ${cls(p0)}">${p0}%</span>` : ''}</button>`; })}</div>`)}`; };
  const draw = () => {
    const bo = B.find((x) => x.bone === cur); const nM = new Set(bo.marks.flatMap((m) => m.items.map((it) => it.m))).size;
    mount(el, html`${head()}
      <div class="spread section"><h2 style="margin:0">${cur} <span class="muted small">${bo.marks.length} landmarks · ${nM} muscles</span></h2>
        <div class="seg" role="group"><button data-btab="marks" aria-pressed="${tab === 'marks'}">${icon('book')} Landmarks</button><button data-bbuild>${icon('grid')} Build it</button><button data-bquiz>${icon('play')} Quiz</button></div></div>
      <div class="card section" style="padding:4px 16px">${bo.marks.map((m, mi) => html`<div class="bbrow"><div class="labrow"><span><b>${m.mark}</b></span><span class="srcs" style="justify-content:flex-end">${m.items.map((it) => html`<button class="pill ${it.role === 'origin' ? 'info' : 'ok'} bbm" data-bm="${mi}|${it.m}" title="${it.role}" aria-expanded="${open === mi + '|' + it.m}">${it.m} · ${it.role === 'origin' ? 'O' : 'I'}</button>`)}</span></div>
        ${open && open.startsWith(mi + '|') ? (() => { const it = m.items.find((x) => x.m === open.split('|')[1]); const mm = mus(it.m); return html`<div class="bbinfo small"><b>${it.m}</b> ${it.role === 'origin' ? 'starts' : 'ends'} here.${mm ? html` ${it.role === 'origin' ? html`Inserts: ${mm.i || '—'}.` : html`Arises: ${mm.o || '—'}.`} Nerve: ${mm.n || '—'}. Action: ${mm.a || '—'}.` : ''} ${src(it.lec, it.s)}</div>`; })() : ''}</div>`)}</div>
      <p class="small muted">O = origin, I = insertion. Tap a muscle for its nerve and action. The full list is in <a href="#/muscles">Muscle drill</a>.</p>`);
  };
  const build = () => {
    const bo = B.find((x) => x.bone === cur); const marks = bo.marks.length > 8 ? shuffle(bo.marks.slice()).slice(0, 8) : bo.marks;
    const rows = marks.map((m, j) => ({ id: 'r' + j, label: m.mark }));
    const chips = shuffle(marks.flatMap((m, j) => m.items.map((it, q) => ({ id: `c${j}_${q}`, label: `${it.m} · ${it.role === 'origin' ? 'O' : 'I'}`, k: it.role === 'origin' ? 'var(--info, #3D7EA6)' : 'var(--ok)', ok: marks.map((m2, j2) => (m2.items.some((x) => x.m === it.m && x.role === it.role) ? 'r' + j2 : null)).filter(Boolean) }))));
    matchGame(el, { title: `Build the ${cur.toLowerCase()}`, sub: `Put each muscle on its landmark (O = starts here, I = ends here).${bo.marks.length > 8 ? ' Eight landmarks at a time.' : ''}`, rows, chips, back: draw, again: build,
      onDone: (sl, n) => save(cur, Math.max(0, Math.round((100 * (n - Math.min(sl, n))) / n))) });
  };
  const quiz = () => {
    const bo = B.find((x) => x.bone === cur); const sameLimb = B.filter((x) => x.limb === bo.limb || x.limb === 'trunk');
    const allM = [...new Set(sameLimb.flatMap((x) => x.marks.flatMap((m) => m.items.map((it) => it.m))))];
    const pairs = shuffle(bo.marks.flatMap((m) => m.items.map((it) => ({ m, it }))));
    const qs = pairs.slice(0, 12).map(({ m, it }, j) => {
      const here = new Set(m.items.map((x) => x.m));
      if (j % 3 === 1 && bo.marks.length >= 4) { const other = shuffle(bo.marks.filter((x) => !x.items.some((y) => y.m === it.m))).slice(0, 3).map((x) => x.mark);
        return { q: `Where on the ${cur.toLowerCase()} does ${it.m} ${it.role === 'origin' ? 'arise (origin)' : 'attach (insertion)'}?`, a: m.mark, ch: shuffle([m.mark, ...other]), it }; }
      if (j % 3 === 2) return { q: `${it.m} at “${m.mark}”: origin or insertion?`, a: it.role === 'origin' ? 'Origin' : 'Insertion', ch: ['Origin', 'Insertion'], it };
      return { q: `Which muscle has its ${it.role} here: “${m.mark}” (${cur.toLowerCase()})?`, a: it.m, ch: shuffle([it.m, ...shuffle(allM.filter((x) => !here.has(x))).slice(0, 3)]), it };
    });
    runMini(el, `Bone builder · ${cur}`, qs, (x) => html`<span class="small">From ${src(x.it.lec, x.it.s)}</span>`, draw, (r, n) => save(cur, Math.round((100 * r) / n)));
  };
  draw();
  on(el, 'click', '[data-bone]', (e, t) => { cur = t.dataset.bone; open = null; store.set('ui:bone', cur); draw(); });
  on(el, 'click', '[data-bm]', (e, t) => { open = open === t.dataset.bm ? null : t.dataset.bm; draw(); });
  on(el, 'click', '[data-btab]', () => { tab = 'marks'; draw(); });
  on(el, 'click', '[data-bbuild]', build);
  on(el, 'click', '[data-bquiz]', quiz);
}

// ------------------------------------------------------------------ OSPE mock day
async function ospeday(el, bid) {
  const [{ runStations, resumeCard, wireResume }, slides, labs] = await Promise.all([import('./ospesim.js'), D.need('ospe_slides'), D.need('ospe_labs')]);
  const comp = slides.stations.map((s) => ({ img: s.img, note: s.stem, src: s.src, tag: 'Computer station · ' + s.src, qs: s.qs, mk: ['ospes', s.id] }));
  const gal = slides.gallery.flatMap((t) => t.items.map((it) => ({ img: [it.img], src: t.title, tag: t.title, qs: [{ q: 'Identify what is shown (structure, tissue, lesion or finding).', a: it.cap, cap: 1 }], mk: ['ospes', 'g/' + it.img] })));
  const lab = labs.flatMap((l) => l.stations.map((s, k) => ({ img: s.img || [], pins: s.pins, note: s.note, src: s.src, tag: `Lab ${l.lab} · ${l.title}`, qs: s.qs, mk: ['ospe', `${l.lab}:${k}`] })));
  const hist = store.get(`ospeday:${bid}`, []);
  let stop = null;
  const home = () => {
    stop?.(); stop = null;
    mount(el, html`<div class="phead"><h1>OSPE mock day</h1><p class="muted">The whole OSPE in one sitting: stations back to back, 2 minutes each, moving on by itself like the real exam. Then you mark yourself against the key. This block's OSPE has both parts on the same day: computer slides, then dissection in the Anatomy Lab.</p></div>
      ${resumeCard('ospeday')}
      <section class="card section stack"><div class="row">
        <label class="field" style="flex:1 1 120px;max-width:200px">Stations<select id="dn"><option>10</option><option selected>20</option><option>30</option></select></label>
        <label class="field" style="flex:1 1 240px;max-width:320px">Mix<select id="dm"><option value="all" selected>Computer slides + lab models (both parts)</option><option value="exam">Computer slides only</option><option value="lab">Lab models only (dissection part)</option></select></label></div>
        <p class="small muted" style="margin:0">Computer slides = ${comp.length} past computer stations and ${gal.length} gallery photos. Lab models = ${lab.length} past anatomy stations.</p>
        <div class="row end"><button class="btn primary" data-dstart>${icon('play')} Start the mock</button></div></section>
      ${hist.length ? html`<section class="section"><h2>My mock days</h2><div class="stack">${hist.slice(-6).reverse().map((h) => html`<div class="card small spread"><span>${new Date(h.at).toLocaleDateString()} · ${h.n} stations</span><span class="muted">${h.right != null ? html`<b>${h.right}/${h.total}</b> right · ` : ''}${h.mins} min</span></div>`)}</div></section>` : ''}`);
  };
  function run(list, from = null) {
    const t0 = Date.now() - (from?.used || 0) * 1000; const box = document.createElement('div'); el.replaceChildren(box); window.scrollTo({ top: 0 });
    stop = runStations(box, list, { secs: 120, bid, title: 'OSPE mock day', page: 'ospeday', from, onDone: (r) => { if (r) store.set(`ospeday:${bid}`, [...store.get(`ospeday:${bid}`, []), { at: Date.now(), n: list.length, mins: Math.round((Date.now() - t0) / 60000), ...r }].slice(-20)); home(); window.scrollTo({ top: 0 }); } });
  }
  home();
  on(el, 'click', '[data-dstart]', () => {
    const n = +$('#dn', el).value; const mix = $('#dm', el).value;
    const half = Math.ceil(n / 2);
    let list = shuffle([...shuffle(comp).slice(0, half), ...shuffle(gal).slice(0, n - half)]);
    if (mix === 'lab') list = shuffle(lab).slice(0, n);
    if (mix === 'all') { const k = Math.floor(n / 3); list = shuffle([...list.slice(0, n - k), ...shuffle(lab).slice(0, k)]); }
    run(list);
  });
  wireResume(el, 'ospeday', (r) => run(r.stations, r), home);
  return () => stop?.();
}

// ------------------------------------------------------------------ patient cases
const PATIENT = /\b\d{1,2}[- ](year|yr|month)s?[- ]old\b|\bpatient\b|\bpresent(s|ed|ing)\b/i;
async function cases(el, b, bid, which) {
  const [pbl, bank, ai] = await Promise.all([D.need('pbl'), questions(), aiQuestions()]);
  const P = pbl.filter((c) => c.frame?.length);
  const stems = [...bank, ...ai].filter((q) => !q.short && q.ch?.length && PATIENT.test(q.stem));
  const c = P.find((x) => String(x.n) === which);
  let stop = null;
  if (c) {
    let k = 0;
    const draw = () => mount(el, html`<p><a href="#/cases">${icon('left')} All cases</a></p><span class="pill block">PBL case ${c.n} · week ${c.week}</span><h1 style="margin-top:6px">${k >= c.frame.length ? c.title : 'What is going on?'}</h1>
      <p class="muted">Read one step, stop and think what comes next, then reveal the next step. From the PBL case summary.</p>
      <ol class="path section">${c.frame.map((f, i) => html`<li class="${i <= k ? 'shown' : ''} ${i === k ? 'cur' : ''}"><b>${i <= k ? f.h : 'Think first…'}</b>${i <= k ? html`<br><span class="small">${f.t}</span>` : ''}</li>`)}</ol>
      <div class="row">${k < c.frame.length ? html`<button class="btn primary" data-nx>${k === c.frame.length - 1 ? 'Show the case title' : 'Reveal the next step'} ${icon('right')}</button>` : html`<a class="btn primary" href="#/pbl/${c.n}">Open the full case summary</a>`}</div>`);
    draw();
    el.onclick = (e) => { if (e.target.closest('[data-nx]')) { k++; draw(); } };
    return;
  }
  const home = () => {
    stop?.(); stop = null;
    mount(el, html`<div class="phead"><h1>Patient cases</h1><p class="muted">Think like the clinic: walk through each PBL case one step at a time, or answer every question that starts with a patient.</p></div>
      <section class="section"><h2>PBL cases, step by step</h2><div class="grid wide">${P.map((x) => html`<a class="card link" href="#/cases/${x.n}"><span class="pill block">Case ${x.n} · week ${x.week}</span><p class="small muted" style="margin:8px 0 0">${x.frame.length} steps · title hidden until the end</p></a>`)}</div></section>
      <section class="section"><h2>Patient-story questions</h2><p class="muted small">${stems.length} questions whose stem describes a patient (past papers and AI practice questions).</p><div class="row"><button class="btn primary" data-st="20">${icon('play')} 20 patient questions</button><button class="btn" data-st="new">Only ones I have not done</button></div></section>`);
  };
  home();
  on(el, 'click', '[data-st]', (e, t) => {
    const qst = store.qstat(bid); let p = stems; if (t.dataset.st === 'new') p = p.filter((q) => !qst[q.id]?.a);
    p = shuffle(p).slice(0, 20); if (!p.length) return toast('You have done them all.');
    const box = document.createElement('div'); el.replaceChildren(box); window.scrollTo({ top: 0 });
    stop = runQuiz(box, { bid, qs: p, mode: 'tutor', title: `Patient cases · ${p.length} questions`, onExit: home, onRetry: () => home() });
  });
  return () => stop?.();
}

// ------------------------------------------------------------------ picture search
function imgsearch(el, P) {
  const KIND = { all: 'All', gallery: 'Histology & pathology', atlas: 'Lab models', station: 'Computer stations', lab: 'Lab stations', slide: 'Lecture slides' };
  let kind = 'all'; let f = ''; let max = 48; let found = [];
  const shell = () => mount(el, html`<div class="phead"><h1>Picture search</h1><p class="muted">Find any picture on the site by what it shows: ${P.length} pictures from the OSPE gallery, lab models, past stations and lecture slides.</p></div>
    <label class="field" style="max-width:460px"><span class="sr">Search pictures</span><input id="is" type="search" placeholder="e.g. osteosarcoma, rotator cuff, granulation" autocomplete="off"></label>
    <div class="chips">${Object.entries(KIND).map(([k, t]) => html`<button class="chip" data-k="${k}" aria-pressed="${kind === k}">${t}</button>`)}</div><div id="ir" class="section"></div>`);
  const draw = () => {
    const words = f.split(/\s+/).filter(Boolean);
    found = P.filter((p) => (kind === 'all' || p.kind === kind) && words.every((w) => (p.cap + ' ' + p.grp).toLowerCase().includes(w)));
    mount($('#ir', el), html`<p class="small muted">${found.length} picture${found.length === 1 ? '' : 's'}${found.length > max ? `, showing ${max}` : ''}</p>
      <div class="thumbs">${found.slice(0, max).map((p, i) => html`<button class="thumb" data-i="${i}" aria-label="${p.cap}"><img data-img="${p.img}" alt="${p.cap}"><span>${p.cap.slice(0, 60)}</span></button>`)}</div>
      ${found.length > max ? html`<div class="row" style="justify-content:center;margin-top:12px"><button class="btn" data-more>Show more</button></div>` : ''}`);
    D.hydrate(el);
  };
  shell(); draw();
  on(el, 'input', '#is', (e) => { f = e.target.value.trim().toLowerCase(); max = 48; draw(); });
  on(el, 'click', '[data-k]', (e, t) => { kind = t.dataset.k; el.querySelectorAll('[data-k]').forEach((x) => x.setAttribute('aria-pressed', x === t)); max = 48; draw(); });
  on(el, 'click', '[data-more]', () => { max += 48; draw(); });
  on(el, 'click', '[data-i]', (e, t) => {
    const list = found.slice(0, max);
    openViewer(list.map((p) => ({ src: () => D.imgURL(p.img), cap: `${p.cap} · ${p.grp}` })), { start: +t.dataset.i, title: 'Picture search' });
  });
}
