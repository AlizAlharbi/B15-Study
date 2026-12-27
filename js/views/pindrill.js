// OSPE pin drill (#/pindrill): name the structure at the arrow on every lab model photo, and answer the past OSPE stations.
// Three sources: the lab models, the test banks, or everything mixed. Also a mock OSPE, a study atlas of the same photos
// and the past stations of each batch with their answers.
// Data: drill.json (photos, pins) + ospe_labs.json (past stations). Progress: synced map `learn`, 'pd:<photo>' = one digit per
// pin (0 new, 1 missed, 2 right once, 3 known); past stations keep their marks in `ospe`, shared with the OSPE anatomy page.
import * as D from '../data.js';
import * as store from '../store.js';
import { html, rich, mount, icon, on, shuffle, pct, $, toast, fmtTime, toTop, reveal, confirmBox } from '../ui.js';
import { openViewer } from './viewer.js';
import { pinStage } from '../pinstage.js';
import { judge, setNames, namesOf } from '../pinmatch.js';
import { matchKey, vocabOf, keyLetter } from '../keymatch.js';
import { runStations, resumeCard, wireResume } from './ospesim.js';

const REG = { back: 'Back', ul: 'Upper limb', ll: 'Lower limb' };
const KIND = { m: 'Muscles', n: 'Nerves', v: 'Vessels', b: 'Bones', l: 'Joints, ligaments, fascia', o: 'Spaces and organs' };
const BATCHES = [['14 & 10', /14 & 10/], ['13 & 9', /13 & 9/], ['12 & 8', /12\/8|12 & 8/], ['11 & 7', /11 & 7/], ['10 & 6', /6 \(F\) & 10 \(M\)|10 & 6/], ['9 & 5', /9 & 5/], ['8 & 4', /8\/4|4 & 8|4\/8/], ['6 & 2', /2 \(F\) & 6 \(M\)|2F \/ 6M/]];
const batchOf = (src) => BATCHES.find(([, re]) => re.test(src))?.[0] || '';
const stNo = (src) => { const m = /Station (\d+)/.exec(src); return m ? +m[1] : 99; };
const RUN = 'pdrun'; const SET = 'pdset';
const DEF = { src: 'all', regs: ['back', 'ul', 'll'], kinds: ['m', 'n', 'v', 'b', 'l', 'o'], which: 'all', mode: 'type', more: true, n: 20, t: 0, order: 'mix', batch: '' };
const MODES = [['type', 'Type it', 'Like the exam'], ['pick', 'Choose from 4', 'Faster, for a first round'], ['find', 'Find it', 'Tap the named structure'], ['show', 'Just show me', 'Say it, then check yourself']];

export async function render(el, rest = []) {
  const [drill, labs, bl, facts] = await Promise.all([D.need('drill'), D.need('ospe_labs'), D.data('block'), import('../lab3d/partfacts.js').then((m) => m.ANAT).catch(() => ({}))]);
  const bid = bl.block.id; const plates = drill.plates; const P = Object.fromEntries(plates.map((p, i) => [p.id, { ...p, i }]));
  const every = plates.flatMap((p) => p.pins.map((q, j) => ({ ...q, pl: p.id, j, reg: p.reg }))); const asked = every.filter((q) => !q.s);
  setNames(every.flatMap(namesOf));
  const stations = labs.flatMap((l) => l.stations.map((s, k) => ({ ...s, lab: l.lab, key: `${l.lab}:${k}`, reg: l.lab === 1 ? 'back' : l.lab <= 6 ? 'll' : 'ul', batch: batchOf(s.src) }))).filter((s) => !drill.dup[s.key])
    .map((s) => ({ ...s, src: s.src.replace(' (JED)', '').replace(/ — .*$/, '').replace(/2 \(F\) & 6 \(M\)|2F \/ 6M/, '6 & 2').replace(/6 \(F\) & 10 \(M\)/, '10 & 6').replace(/\b(4 & 8|8\/4|4\/8)\b/, '8 & 4').replace('12/8', '12 & 8') }));
  const S = Object.fromEntries(stations.map((s) => [s.key, s])); const stVocab = vocabOf(stations.flatMap((s) => s.qs.map((q) => q.a)));
  const nq = (L) => L.reduce((a, s) => a + s.qs.length, 0);
  let set = { ...DEF, ...store.get(SET, {}) }; const saveSet = () => store.set(SET, set);
  let stage = null; let stages = []; let stop = null; // stages: a past station can have two photos
  const noStage = () => { stages.forEach((x) => x.destroy()); if (!stages.includes(stage)) stage?.destroy(); stages = []; stage = null; };
  let keys = null; let clock = null;
  const clean = () => { noStage(); stop?.(); stop = null; clearInterval(clock); clock = null; if (keys) { document.removeEventListener('keydown', keys.d); document.removeEventListener('keyup', keys.u); keys = null; } };
  const listen = (d, u = () => {}) => { keys = { d, u }; document.addEventListener('keydown', d); document.addEventListener('keyup', u); };

  // ---------------- progress
  const learn = () => store.getMap('learn', bid); const marks = () => store.getMap('ospe', bid);
  const lvl = (m, pl, j) => +(m['pd:' + pl]?.v?.[j] || 0);
  function markPin(pl, j, right) {
    const n = P[pl].pins.length; const name = P[pl].pins[j].n; const v = [...String(learn()['pd:' + pl]?.v || '').padEnd(n, '0').slice(0, n)];
    P[pl].pins.forEach((q, i) => { if (q.n === name) v[i] = right ? String(Math.min(3, Math.max(2, +v[i] + 1))) : '1'; }); // two arrows on one structure are one structure
    store.setIn('learn', bid, 'pd:' + pl, { v: v.join(''), at: Date.now() }); store.logDay(bid, 'q');
  }
  const prog = (list) => { const m = learn(); let k = 0; let miss = 0; let seen = 0; for (const q of list) { const l = lvl(m, q.pl, q.j); if (l) seen++; if (l >= 2) k++; if (l === 1) miss++; } return { k, miss, seen, n: list.length }; };
  const stProg = (list) => { const m = marks(); let r = 0; let w = 0; for (const s of list) s.qs.forEach((_, j) => { const v = m[`${s.key}:${j}`]; if (v === 1) r++; else if (v === 0) w++; }); return { r, w, n: nq(list) }; };

  // ---------------- what a drill is made of
  function pinPool(o = set) {
    const m = learn(); let L = asked.filter((q) => o.regs.includes(q.reg) && o.kinds.includes(q.k));
    if (o.which === 'star') L = L.filter((q) => q.q); if (o.which === 'miss') L = L.filter((q) => lvl(m, q.pl, q.j) === 1); if (o.which === 'new') L = L.filter((q) => !lvl(m, q.pl, q.j));
    const seen = new Set(); return L.filter((q) => { const k = q.pl + q.n; if (seen.has(k)) return false; seen.add(k); return true; });
  }
  function stPool(o = set) {
    const m = marks(); let L = stations.filter((s) => o.regs.includes(s.reg) && (!o.batch || s.batch === o.batch));
    if (o.which === 'miss') L = L.filter((s) => s.qs.some((_, j) => m[`${s.key}:${j}`] === 0)); if (o.which === 'new') L = L.filter((s) => s.qs.every((_, j) => m[`${s.key}:${j}`] == null));
    return L;
  }
  const pool = (o = set) => [...(o.src !== 'bank' ? pinPool(o).map((q) => ({ p: q.pl, j: q.j, n: q.n })) : []), ...(o.src !== 'models' ? stPool({ ...o, batch: o.src === 'bank' ? o.batch : '' }).map((s) => ({ s: s.key })) : [])];
  function build(o = set) {
    let L = pool(o); const N = o.n || L.length;
    if (o.order === 'mix') {
      L = shuffle(L); const seen = new Set(); const a = []; const b = []; for (const x of L) { const k = x.s || x.n; (seen.has(k) ? b : a).push(x); seen.add(k); } // a different structure each time, before any comes back
      if (o.src === 'all') { // everything: the two banks run through each other evenly, about one past station in four
        const st = a.filter((x) => x.s); const pn = [...a.filter((x) => !x.s), ...b]; const want = Math.min(st.length, o.n ? Math.max(1, Math.round(N / 4)) : st.length); const all = [...st.slice(0, want), ...pn.slice(0, Math.max(0, N - want))]; L = shuffle(all);
      } else L = [...a, ...b];
    } else if (o.order === 'weak' || o.order === 'new') { // weakest first: missed, then new, then right once, then known; not seen first: new, missed, right once, known
      const m = learn(); const k = marks(); const seen = new Set(); const late = (x) => { const id = x.s || x.n; const r = seen.has(id) ? 10 : 0; seen.add(id); return r; };
      const level = (x) => { if (!x.s) return lvl(m, x.p, x.j); const v = S[x.s].qs.map((_, j) => k[`${x.s}:${j}`]); return v.includes(0) ? 1 : v.every((z) => z === 1) ? 3 : v.some((z) => z === 1) ? 2 : 0; };
      const rank = o.order === 'weak' ? [1, 0, 2, 3] : [0, 1, 2, 3]; L = shuffle(L).map((x) => [x, rank[level(x)] + late(x)]).sort((a, b) => a[1] - b[1]).map(([x]) => x);
    } else L.sort((x, y) => (x.s ? 1 : 0) - (y.s ? 1 : 0));
    return L.slice(0, N);
  }

  // ---------------- pages
  const tabs = (on1) => html`<nav class="seg pdtabs" aria-label="Pin drill">${[['', 'Drill', 'target'], ['mock', 'Mock OSPE', 'clock'], ['models', 'Study the models', 'eye'], ['bank', 'Test bank', 'note']].map(([r, t]) => html`<a href="#/pindrill${r ? '/' + r : ''}" class="${on1 === r ? 'on' : ''}" ${on1 === r ? html`aria-current="page"` : ''}>${t}</a>`)}</nav>`;
  const bar = (k, n) => html`<div class="bar ok"><i style="width:${pct(k, n)}%"></i></div>`;
  function home() {
    clean(); const pp = prog(asked); const sp = stProg(stations); const run = store.get(RUN, null); const missed = pp.miss + sp.w;
    mount(el, html`<h1>OSPE pin drill</h1><p class="muted">Name the structure at the arrow on every lab model we have (${plates.length} photos, ${asked.length.toLocaleString('en')} pins), and answer every past OSPE station we have (${stations.length} stations from ${BATCHES.length} batches).</p>
      ${tabs('')}
      ${run?.q?.length && run.i < run.q.length && Date.now() - run.at < 6 * 864e5 ? html`<section class="card simkept"><div><b>You have a drill half way</b><p class="muted small" style="margin:4px 0 0">${run.title} · question ${run.i + 1} of ${run.q.length}</p></div><div class="row"><button class="btn primary" data-go="resume">Continue ${icon('right')}</button><button class="btn ghost" data-go="drop">Discard</button></div></section>` : ''}
      <div class="pdsrc" role="radiogroup" aria-label="What to drill">${[['all', 'Everything', 'Lab models and test banks, mixed', pp.k + sp.r, pp.n + sp.n], ['models', 'Lab models', `${asked.length.toLocaleString('en')} pins on ${plates.length} photos`, pp.k, pp.n], ['bank', 'Test banks', `${stations.length} past stations, ${nq(stations)} questions`, sp.r, sp.n]].map(([k, t, d, a, b]) => html`<button class="card" role="radio" data-src="${k}" aria-checked="${set.src === k}"><b>${t}</b><span class="muted small">${d}</span>${bar(a, b)}<span class="small muted">${a} of ${b} known</span></button>`)}</div>
      <section class="card pdset">
        <div class="pdrow"><span class="pdlab">Part</span><div class="chips wrap">${Object.entries(REG).map(([k, t]) => html`<button class="chip" data-tog="regs:${k}" aria-pressed="${set.regs.includes(k)}">${t}</button>`)}</div></div>
        ${set.src === 'bank' ? html`<div class="pdrow"><span class="pdlab">Batch</span><div class="chips wrap"><button class="chip" data-set="batch:" aria-pressed="${!set.batch}">All batches</button>${BATCHES.map(([b]) => html`<button class="chip" data-set="batch:${b}" aria-pressed="${set.batch === b}">${b}</button>`)}</div></div>` : html`<div class="pdrow"><span class="pdlab">Structures</span><div class="chips wrap">${Object.entries(KIND).map(([k, t]) => html`<button class="chip" data-tog="kinds:${k}" aria-pressed="${set.kinds.includes(k)}">${t}</button>`)}</div></div>`}
        <div class="pdrow"><span class="pdlab">Which</span><div class="chips wrap">${[['all', 'All'], ['new', 'Not answered yet'], ['miss', `Missed (${missed})`], ...(set.src === 'bank' ? [] : [['star', '★ Asked in past papers']])].map(([k, t]) => html`<button class="chip" data-set="which:${k}" aria-pressed="${set.which === k}">${t}</button>`)}</div></div>
        ${set.src === 'bank' ? '' : html`<div class="pdrow"><span class="pdlab">Answer</span><div class="pdmodes" role="radiogroup" aria-label="How to answer">${MODES.map(([k, t, d]) => html`<button role="radio" data-set="mode:${k}" aria-checked="${set.mode === k}"><b>${t}</b><span class="small muted">${d}</span></button>`)}</div></div>`}
        <div class="pdrow"><span class="pdlab">Length</span><div class="row"><label class="field">Questions<select data-sel="n">${[10, 20, 30, 50, 100, 0].map((n) => html`<option value="${n}" ${set.n === n ? 'selected' : ''}>${n || 'All of them'}</option>`)}</select></label><label class="field">Time for each<select data-sel="t">${[[0, 'No timer'], [20, '20 seconds'], [30, '30 seconds'], [60, '1 minute'], [120, '2 minutes (exam)']].map(([n, t]) => html`<option value="${n}" ${set.t === n ? 'selected' : ''}>${t}</option>`)}</select></label><label class="field">Order<select data-sel="order">${[['mix', 'Shuffled'], ['weak', 'Weakest first'], ['new', 'Not seen first'], ['model', 'Photo by photo']].map(([n, t]) => html`<option value="${n}" ${set.order === n ? 'selected' : ''}>${t}</option>`)}</select></label></div></div>
        ${set.src === 'bank' ? '' : html`<label class="check"><input type="checkbox" data-more ${set.more ? 'checked' : ''}><span>Then ask one more thing about it (nerve, action, attachment, damage), as the exam does</span></label>`}
        <div class="pdstart"><button class="btn primary" data-go="start">${icon('play')} <span id="pdgo"></span></button><p class="muted small" id="pdnone" hidden>Nothing matches these choices. Pick another part, or change “Which”.</p></div>
      </section>
      ${pp.seen + sp.r + sp.w ? html`<p class="pdzero"><button class="btn ghost sm" data-go="zero">${icon('refresh')} Reset my progress</button></p>` : ''}`);
    count();
  }
  function count() {
    const n = pool().length; const b = $('#pdgo', el); if (!b) return; const k = set.n ? Math.min(n, set.n) : n; const w = set.src === 'bank' ? 'station' : 'question';
    b.textContent = `Start ${k} ${w}${k === 1 ? '' : 's'}`; b.parentElement.disabled = !n; $('#pdnone', el).hidden = !!n;
    if (n > k) b.textContent += ` of ${n}`;
  }

  // ---------------- the drill
  const HEAD = { m: ['Nerve (roots)', 'Action', 'Origin', 'Insertion'], n: ['Supplies', 'Injury and clinical', 'Arises from'], v: ['Arises from', 'Ends in', 'Supplies'], l: ['Function', 'Attachments'] };
  const ASK = { 'Nerve (roots)': 'Which nerve supplies it?', Action: 'What is its main action?', Origin: 'Where does it originate?', Insertion: 'Where does it insert?', Supplies: 'What does it supply?', 'Injury and clinical': 'What happens if it is damaged?', 'Arises from': 'Where does it come from?', 'Ends in': 'Where does it drain?', Function: 'What is its function?', Attachments: 'What does it attach to?' };
  const row = (p, h) => facts[p]?.find((r) => r[0] === h)?.[1];
  const FAM = [/radial|posterior interosseous/i, /median|anterior interosseous/i, /ulnar/i, /musculocutaneous/i, /axillary/i, /tibial|sciatic|plantar/i, /common fib|deep fib/i, /superficial fib/i, /femoral/i, /obturator/i, /superior gluteal/i, /inferior gluteal/i, /pectoral/i, /subscapular|thoracodorsal/i];
  const bag = (t) => new Set(String(t).toLowerCase().replace(/\([^)]*\)/g, '').split(/[^a-z]+/).filter((w) => w.length > 3));
  const like = (a, b) => { const x = bag(a); const y = bag(b); let k = 0; for (const w of x) if (y.has(w)) k++; return k / Math.max(1, Math.min(x.size, y.size)); };
  const cutTo = (t, n = 190) => { if (t.length <= n) return t; const c = t.slice(0, n); const i = Math.max(c.lastIndexOf('. '), c.lastIndexOf('; ')); return i > 60 ? c.slice(0, i) : c.slice(0, c.lastIndexOf(' ')) + '…'; };
  /** one more question about the structure: { h, q, a, ch: [4 choices] } or null */
  function extra(p) {
    const hs = (HEAD[p.k] || []).filter((h) => p.p && row(p.p, h)); if (!hs.length) return null;
    const h = hs[Math.random() < 0.55 ? 0 : Math.floor(Math.random() * hs.length)]; const a = cutTo(row(p.p, h)); const fam = h === 'Nerve (roots)' ? FAM.filter((r) => r.test(a)) : [];
    const ids = shuffle([...new Set([...asked.filter((q) => q.reg === p.reg), ...asked].filter((q) => q.k === p.k && q.p && q.p !== p.p).map((q) => q.p))].sort(() => 0)); const near = new Set(asked.filter((q) => q.reg === p.reg).map((q) => q.p)); ids.sort((x, y) => (near.has(y) ? 1 : 0) - (near.has(x) ? 1 : 0));
    const ch = []; for (const id of ids) { const t = row(id, h) && cutTo(row(id, h)); if (!t || fam.some((r) => r.test(t)) || [a, ...ch].some((x) => like(x, t) > 0.45 || (h === 'Nerve (roots)' && FAM.some((r) => r.test(x) && r.test(t))))) continue; ch.push(t); if (ch.length === 3) break; }
    return { h, q: ASK[h], a, ch: ch.length === 3 ? shuffle([a, ...ch]) : null };
  }
  const bare = (n) => n.toLowerCase().replace(/\([^)]*\)/g, '').replace(/\btendons? of\b|\btendons?\b|, cut/g, '').trim();
  const kin = (a, b) => { const A = bare(a); const B = bare(b); if (A === B || A.includes(B) || B.includes(A)) return true; const g = [['pes anserinus', 'gracilis', 'sartorius', 'semitendinosus'], ['iliopsoas', 'psoas major', 'iliacus'], ['quadriceps', 'patellar ligament', 'rectus femoris'], ['sacral plexus', 'lumbosacral trunk'], ['lumbar plexus', 'spinal nerve'], ['deep branch of radial nerve', 'posterior interosseous nerve'], ['lateral border of scapula', 'inferior angle of scapula'], ['shaft of femur', 'femur'], ['iliac crest', 'iliac tubercle'], ['pubic symphysis', 'symphyseal surface'], ['deltopectoral triangle', 'deltoid']]; return g.some((x) => x.some((w) => A.startsWith(w)) && x.some((w) => B.startsWith(w))); };
  /** three wrong names: the same kind of structure, from the same photo first */
  function wrongs(p) {
    const names = new Set(namesOf(p).map((x) => x.toLowerCase())); const out = []; const ok = (q) => !kin(q.n, p.n) && !names.has(q.n.toLowerCase()) && !out.some((x) => kin(x, q.n));
    const same = shuffle(asked.filter((q) => q.pl === p.pl && q.k === p.k)); const reg = shuffle(asked.filter((q) => q.reg === p.reg && q.k === p.k)); const any = shuffle(asked.filter((q) => q.reg === p.reg));
    for (const q of [...same.slice(0, 40), ...reg, ...any]) { if (out.length === 3) break; if (ok(q)) out.push(q.n); } return out;
  }

  function start(q, title, o = {}) {
    if (!q.length) return toast('Nothing to drill here yet'); const st = { q, i: 0, res: [], title, set: { mode: set.mode, more: set.more, t: set.t, ...o }, at: Date.now(), used: 0 };
    drillRun(st);
  }
  function drillRun(st) {
    clean(); const keep = () => store.set(RUN, { ...st, at: Date.now() }); const o = st.set; let step = null; let left = 0; let tick = Date.now(); let peek = false;
    const right = () => st.res.reduce((a, r) => a + r.r, 0); const total = () => st.res.reduce((a, r) => a + r.n, 0);
    mount(el, html`<div class="simbar pdbar"><button class="btn ghost icon-btn" data-leave aria-label="Leave the drill" title="Leave (it is kept)">${icon('x')}</button><b id="pdn"></b><span class="simclock" id="pdc" hidden><span class="timer" role="timer"></span><span class="trk"><i></i></span></span><span class="muted small" id="pds"></span><button class="btn sm" data-end>End</button></div><div class="pdtrack" aria-hidden="true"><i></i></div><div id="pdq"></div>`);
    const Q = $('#pdq', el);
    const head = () => { $('#pdn', el).textContent = `${st.i + 1} of ${st.q.length}`; $('#pds', el).textContent = total() ? `${right()} right of ${total()}` : ''; $('.pdtrack i', el).style.width = pct(st.i, st.q.length) + '%'; };
    const timeOn = (secs) => { const c = $('#pdc', el); c.hidden = !secs; left = secs; if (secs) { c.classList.remove('low'); c.querySelector('.timer').textContent = fmtTime(secs); c.querySelector('i').style.width = '100%'; } };
    clock = setInterval(() => { const now = Date.now(); const d = Math.min(5, Math.round((now - tick) / 1000)); if (d < 1) return; tick = now; if (document.hidden) return; st.used += d; if (!left || !step?.open) return; left = Math.max(0, left - d); const c = $('#pdc', el); c.querySelector('.timer').textContent = fmtTime(left); c.querySelector('i').style.width = pct(left, step.secs) + '%'; c.classList.toggle('low', left <= 8); if (!left) { toast('Time'); step.timeUp(); } }, 500);
    function next() { st.i++; keep(); if (st.i >= st.q.length) finish(); else show(); }
    function show() { noStage(); head(); toTop(); const x = st.q[st.i]; if (x.s) station(x); else pin(x); }

    // ---- a pin on a lab photo
    function pin(x) {
      const pl = P[x.p]; const p = { ...pl.pins[x.j], pl: x.p, j: x.j, reg: pl.reg }; const mode = o.mode; const r = { k: 'p', p: x.p, j: x.j, r: 0, n: 1 }; st.res[st.i] = r;
      const find = mode === 'find'; const twins = pl.pins.filter((q) => q.n === p.n); let said = null; let done = false; let ex = null;
      mount(Q, html`<div class="pdq"><div class="pdphoto" id="pdst"></div><div class="pdside"><p class="pdsrcline small muted">${REG[pl.reg]} · ${pl.t} · ${pl.code}</p><h1 class="pdask">${find ? html`Tap the <em>${p.n}</em>` : 'Name the structure at the arrow'}</h1><div id="pda"></div></div></div>`);
      stage = pinStage($('#pdst', Q), { img: `drill_${pl.id}.webp`, w: pl.w, h: pl.h, alt: `${pl.t}, ${pl.code}` }, { others: pl.pins.filter((q) => q.n !== p.n), word: find ? 'dots' : 'arrow', onDot: (i) => find && !done && tap(i) });
      const A = $('#pda', Q); let dots = null;
      if (find) {
        const far = (a, b) => Math.hypot((a.x - b.x) * pl.w, (a.y - b.y) * pl.h) / Math.max(pl.w, pl.h); const pick = [...twins.map((q) => ({ ...q, me: 1 }))];
        for (const q of shuffle(pl.pins)) { if (pick.length >= twins.length + 7) break; if (q.n !== p.n && !kin(q.n, p.n) && pick.every((z) => far(z, q) > 0.035)) pick.push(q); }
        if (pick.length < twins.length + 2) for (const q of shuffle(pl.pins)) if (q.n !== p.n && !pick.some((z) => z.x === q.x && z.y === q.y) && pick.length < twins.length + 4) pick.push(q);
        dots = shuffle(pick); stage.dots(dots.map((d) => ({ x: d.x, y: d.y }))); stage.all();
        mount(A, html`<p class="muted small">Zoom in when the dots are close together.</p><div class="row pdbtns"><button class="btn" data-a="show">Show answer</button></div>`);
      } else {
        stage.arrows([{ x: p.x, y: p.y, c: 'q' }], { near: true, ring: true });
        if (mode === 'type') { mount(A, html`<form class="pdform" autocomplete="off"><input class="pdin" aria-label="Name of the structure" placeholder="Type its name" autocapitalize="off" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="done"><div class="row pdbtns"><button class="btn primary">${icon('check')} Check</button><button type="button" class="btn" data-a="show">Show answer</button></div></form>`); if (matchMedia('(hover: hover)').matches) $('.pdin', A).focus({ preventScroll: true }); $('form', A).addEventListener('submit', (e) => { e.preventDefault(); const v = $('.pdin', A).value.trim(); if (!done) check(v); }); }
        else if (mode === 'pick') mount(A, html`<div class="pdopts">${shuffle([p.n, ...wrongs(p)]).map((n, i) => html`<button class="opt" data-n="${n}"><span class="l">${'ABCD'[i]}</span><span>${n}</span></button>`)}</div><div class="row pdbtns"><button class="btn ghost sm" data-a="show">I do not know</button></div>`);
        else mount(A, html`<p class="muted small">Say the name to yourself, then check.</p><div class="row pdbtns"><button class="btn primary" data-a="show">${icon('eye')} Show answer</button></div>`);
      }
      step = { open: true, secs: o.t, timeUp: () => { if (!done) { said = ($('.pdin', A)?.value || '').trim(); if (said) check(said); else answer(0, ''); } else if (ex && !ex.done) exAnswer(null, 0); }, key };
      timeOn(o.t);
      function tap(i) { const d = dots[i]; said = d.n; answer(d.me ? 1 : 0, d.me ? '' : d.n, d); }
      function check(v) { said = v; if (!v) return answer(0, ''); const j = judge(v, namesOf(p)); answer(j === 'full' ? 1 : 0, v, null, j); }
      function answer(ok, v, spot = null, j = '') {
        if (done) return; done = true; r.r = ok; markPin(p.pl, p.j, !!ok); const self = mode === 'show' && !v; step.open = false; timeOn(0);
        // where the structure you named really is, when it is on the same photo
        const other = !ok && v ? spot || pl.pins.filter((q) => q.n !== p.n && !q.s).find((q) => judge(v, namesOf(q)) === 'full') : null;
        const list = [{ x: p.x, y: p.y, c: 'q', t: find || other ? p.n : '' }, ...(other ? [{ x: other.x, y: other.y, c: 'x', t: other.n }] : [])];
        if (find) stage.dots([]); stage.arrows(list, { near: !!other || find, ring: find }); if (!stage.arrowOn()) stage.toggle(true);
        if (mode === 'pick') A.querySelectorAll('.opt').forEach((b) => { b.disabled = true; if (b.dataset.n === p.n) b.classList.add('right'); else if (b.dataset.n === v) b.classList.add('wrong'); });
        const say = self ? '' : ok ? html`<span class="pill ok">${icon('check')} Right</span>` : v ? html`<span class="pill ${j === 'part' ? 'warn' : 'bad'}">${j === 'part' ? 'Almost: the full name is' : 'Not this one'}</span>` : html`<span class="pill">Answer</span>`;
        const info = p.p ? (facts[p.p] || []) : [];
        ex = o.more ? extra(p) : null;
        const card = html`<div class="pdans ${self ? '' : ok ? 'ok' : 'no'}">${say}<h2>${p.n}</h2>${!ok && v && !find && mode === 'type' ? html`<p class="small muted">You wrote: ${v}</p>` : ''}${other ? html`<p class="small">${find ? 'You tapped' : 'You named'} <b>${other.n}</b>: it is at the second arrow.</p>` : ''}
            ${p.q ? html`<p class="small pdstar">★ Asked in batch ${p.q.split(' ').map((b) => b.replace('B', '').replace('/', ' & ')).join(', ')}</p>` : ''}
            <div class="row pdbtns" id="pdself">${self ? html`<button class="btn mk-ok" data-m="1">${icon('check')} I knew it</button><button class="btn mk-no" data-m="0">${icon('x')} I missed it</button>` : html`<button class="btn ghost sm" data-m="${ok ? 0 : 1}">${ok ? 'Count as wrong' : 'Count as right'}</button>`}</div></div>
          <div id="pdex"></div><div id="pdinfo" ${ex ? 'hidden' : ''}>${p.f ? html`<p class="pdfact">${rich(p.f)}</p>` : ''}${info.length ? html`<details class="pdmore"><summary>Everything about it</summary><dl>${info.map(([h, t]) => html`<div><dt>${h}</dt><dd>${t}</dd></div>`)}</dl></details>` : ''}${pl.note ? html`<p class="small muted">${pl.note}</p>` : ''}</div>
          <div class="pdnext"><button class="btn primary" data-a="next">${st.i + 1 < st.q.length ? 'Next' : 'Finish'} ${icon('right')}</button></div>`;
        if (mode === 'pick') { const d = document.createElement('div'); mount(d, card); d.querySelector('h2')?.remove(); A.querySelector('.pdbtns')?.remove(); A.append(d); } else mount(A, card);
        if (ex) exShow(); head(); keep(); if (!self) reveal($('.pdans', A)); $('[data-a="next"]', A).focus({ preventScroll: true });
      }
      function exShow() {
        const X = $('#pdex', A); const typed = mode === 'type' || !ex.ch; const self = mode === 'show';
        mount(X, html`<div class="pdex"><p><b>${ex.q}</b></p>${self ? html`<button class="btn sm" data-x="show">${icon('eye')} Show answer</button>` : typed ? html`<form class="pdform"><input class="pdin" aria-label="${ex.q}" placeholder="Type your answer" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done"><button class="btn sm primary">Check</button></form>` : html`<div class="pdopts">${ex.ch.map((t, i) => html`<button class="opt" data-ex="${i}"><span class="l">${'ABCD'[i]}</span><span>${t}</span></button>`)}</div>`}</div>`);
        const f = $('form', X); if (f) { f.addEventListener('submit', (e) => { e.preventDefault(); const v = $('.pdin', X).value.trim(); if (!ex.done) exAnswer(v, v && matchKey(v, ex.a, stVocab) === 'full' ? 1 : v ? null : 0); }); if (matchMedia('(hover: hover)').matches) setTimeout(() => $('.pdin', X)?.focus({ preventScroll: true }), 0); }
        if (o.t) { step.open = true; step.secs = o.t; timeOn(o.t); }
      }
      function exAnswer(v, ok) { // ok: 1, 0, or null = the student decides
        if (ex.done) return; ex.done = true; r.n = 2; step.open = false; timeOn(0); r.x = ok ?? 0; r.r = (r.id ?? r.r) + (ok || 0); r.id ??= r.r - (ok || 0); $('#pdinfo', A).hidden = false; const X = $('#pdex', A);
        if (X.querySelector('.opt')) X.querySelectorAll('.opt').forEach((b) => { b.disabled = true; const t = ex.ch[+b.dataset.ex]; if (t === ex.a) b.classList.add('right'); else if (t === v) b.classList.add('wrong'); });
        else mount(X, html`<div class="pdex"><p><b>${ex.q}</b></p>${v ? html`<p class="small muted">You wrote: ${v}</p>` : ''}<p class="note ${ok === 0 && v !== null ? '' : 'ok'}" style="margin:0">${ex.a}</p>${ok == null ? html`<div class="row pdbtns"><button class="btn sm mk-ok" data-y="1">${icon('check')} I had it</button><button class="btn sm mk-no" data-y="0">${icon('x')} I missed it</button></div>` : ''}</div>`);
        head(); keep(); $('[data-a="next"]', A).focus({ preventScroll: true });
      }
      const click = (e) => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.a === 'show') answer(0, ''); else if (b.dataset.a === 'next') next(); else if (b.classList.contains('opt') && b.dataset.n && !done) answer(b.dataset.n === p.n ? 1 : 0, b.dataset.n);
        else if (b.dataset.m) { const ok = +b.dataset.m; const was = r.id ?? r.r; r.r += ok - was; if (r.id != null) r.id = ok; markPin(p.pl, p.j, !!ok); if (mode === 'show') b.parentElement.querySelectorAll('button').forEach((z) => z.setAttribute('aria-pressed', z === b)); else { b.textContent = ok ? 'Count as wrong' : 'Count as right'; b.dataset.m = ok ? 0 : 1; const pill = $('.pdans .pill', A); if (pill) { pill.className = `pill ${ok ? 'ok' : 'bad'}`; pill.textContent = ok ? 'Counted as right' : 'Counted as wrong'; } $('.pdans', A).className = `pdans ${ok ? 'ok' : 'no'}`; } head(); keep(); $('[data-a="next"]', A)?.focus({ preventScroll: true }); }
        else if (b.dataset.ex) exAnswer(ex.ch[+b.dataset.ex], ex.ch[+b.dataset.ex] === ex.a ? 1 : 0); else if (b.dataset.x) exAnswer('', null);
        else if (b.dataset.y) { r.r += +b.dataset.y - r.x; r.x = +b.dataset.y; b.parentElement.querySelectorAll('button').forEach((z) => z.setAttribute('aria-pressed', z === b)); head(); keep(); }
      };
      Q.onclick = click;
      function key(e) {
        if (/^[1-4]$|^[a-d]$/i.test(e.key)) { const i = '1234'.indexOf(e.key) >= 0 ? +e.key - 1 : 'abcd'.indexOf(e.key.toLowerCase()); const L = [...Q.querySelectorAll('.pdopts')].pop()?.querySelectorAll('.opt:not([disabled])'); if (L?.[i] && (mode === 'pick')) { L[i].click(); return true; } }
        return false;
      }
    }

    // ---- a past station: its own photo and questions
    function station(x) {
      const s = S[x.s]; const js = x.js || s.qs.map((_, j) => j); const r = { k: 's', s: x.s, r: 0, n: js.length, v: {} }; st.res[st.i] = r; let done = false; const typed = {}; const pick = {};
      mount(Q, html`<div class="pdq st"><div class="pdphoto shots n${Math.min(2, s.img.length)}">${s.img.map((im, i) => (s.pins?.[i] ? html`<div class="pdpst" data-pt="${i}"></div>` : html`<button class="qimg" data-z="${i}" aria-label="Enlarge the station photo"><img data-img="${im}" alt="Past station photo"></button>`))}</div><div class="pdside"><p class="pdsrcline small muted">${s.batch ? 'Past station' : 'Past paper'} · ${REG[s.reg]}</p><form id="pda" autocomplete="off">
        ${js.map((j) => { const q = s.qs[j]; return q.ch?.length ? html`<fieldset class="simch"><legend>${q.q}</legend>${q.ch.map(([a, t]) => html`<button type="button" class="opt" data-pk="${j}:${a}"><span class="l">${a}</span><span>${t}</span></button>`)}</fieldset><div data-ans="${j}"></div>` : html`<div class="pdstq"><label class="field">${q.q}<input class="pdin" data-ty="${j}" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="${j === js.at(-1) ? 'done' : 'next'}"></label><div data-ans="${j}"></div></div>`; })}
        <div class="row pdbtns" id="pdck"><button class="btn primary">${icon('check')} Check answers</button></div></form><div class="pdnext" id="pdnx" hidden><button class="btn primary" data-a="next">${st.i + 1 < st.q.length ? 'Next' : 'Finish'} ${icon('right')}</button></div></div></div>`);
      stages = [...Q.querySelectorAll('[data-pt]')].map((h) => { const p = s.pins[+h.dataset.pt]; const z = pinStage(h, { ...p, alt: 'Past station photo' }, { others: p.pts, word: p.pts.length > 1 ? 'arrows' : 'arrow' }); z.arrows(p.pts, { ring: true }); return z; });
      stage = stages.length ? { toggle: (v) => stages.forEach((z) => z.toggle(v)), whole: () => stages.forEach((z) => z.whole()), arrowOn: () => stages[0].arrowOn(), destroy() {} } : null;
      D.hydrate(Q); if (matchMedia('(hover: hover)').matches) $('.pdin', Q)?.focus({ preventScroll: true });
      step = { open: true, secs: o.t ? Math.max(o.t, 30) * js.length : 0, timeUp: check, key: () => false }; timeOn(step.secs);
      $('form', Q).addEventListener('submit', (e) => { e.preventDefault(); check(); });
      function setMark(j, v) { r.v[j] = v; r.r = Object.values(r.v).filter(Boolean).length; store.setIn('ospe', bid, `${s.key}:${j}`, v); }
      function check() {
        if (done) return; done = true; step.open = false; timeOn(0);
        for (const j of js) {
          const q = s.qs[j]; const v = q.ch?.length ? pick[j] || '' : (typed[j] = Q.querySelector(`[data-ty="${j}"]`)?.value.trim() || ''); const m = q.ch?.length ? (v === keyLetter(q.a) ? 'full' : v ? 'wrong' : 'empty') : best(v, q.a); const ok = m === 'full' ? 1 : 0; setMark(j, ok); store.logDay(bid, 'q');
          if (q.ch?.length) Q.querySelectorAll(`[data-pk^="${j}:"]`).forEach((b) => { b.disabled = true; const l = b.dataset.pk.split(':')[1]; if (l === keyLetter(q.a)) b.classList.add('right'); else if (l === v) b.classList.add('wrong'); });
          else { const inp = Q.querySelector(`[data-ty="${j}"]`); if (inp) inp.readOnly = true; }
          mount(Q.querySelector(`[data-ans="${j}"]`), html`<div class="pdkey ${ok ? 'ok' : m === 'part' ? 'mid' : 'no'}"><b>${q.a}</b>${q.why ? html`<p class="small">${rich(q.why)}</p>` : ''}<div class="row"><span class="small muted">${{ full: 'Matches the key.', part: 'Partly matches. You decide:', none: 'Different words. You decide:', empty: 'No answer.', wrong: 'Not the key.' }[m]}</span><button type="button" class="btn sm mk-ok" data-mk="${j}:1" aria-pressed="${ok === 1}">${icon('check')} Right</button><button type="button" class="btn sm mk-no" data-mk="${j}:0" aria-pressed="${ok === 0}">${icon('x')} Wrong</button></div></div>`);
        }
        const note = [s.src, s.note].filter(Boolean).join('. '); const n = document.createElement('p'); n.className = 'small muted'; n.textContent = note; $('#pdck', Q).replaceWith(n); $('#pdnx', Q).hidden = false; head(); keep(); $('[data-a="next"]', Q).focus({ preventScroll: true });
      }
      Q.onclick = (e) => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.a === 'next') next(); else if (b.dataset.z) openViewer(s.img.map((im) => ({ src: () => D.imgURL(im), cap: done ? s.src : '' })), { start: +b.dataset.z, title: 'Past station' });
        else if (b.dataset.pk && !done) { const [j, l] = b.dataset.pk.split(':'); pick[j] = l; Q.querySelectorAll(`[data-pk^="${j}:"]`).forEach((z) => z.setAttribute('aria-pressed', z === b)); }
        else if (b.dataset.mk) { const [j, v] = b.dataset.mk.split(':'); setMark(+j, +v); b.parentElement.querySelectorAll('button').forEach((z) => z.setAttribute('aria-pressed', z === b)); b.closest('.pdkey').className = `pdkey ${+v ? 'ok' : 'no'}`; head(); keep(); }
      };
      Q.onkeydown = (e) => { if (e.key !== 'Enter' || e.isComposing || !e.target.matches('.pdin')) return; const L = [...Q.querySelectorAll('.pdin')]; const n = L[L.indexOf(e.target) + 1]; if (n && !done && !e.ctrlKey && !e.metaKey) { e.preventDefault(); n.focus(); } };
    }

    listen((e) => {
      if (document.querySelector('dialog[open], .viewer')) return; const typing = e.target.matches?.('input, textarea, select') && !e.target.readOnly; if (e.ctrlKey || e.metaKey || e.altKey || typing) return;
      if (step?.key(e)) { e.preventDefault(); return; }
      if (e.key === 'Enter' && !e.target.matches?.('button, a, summary')) { const b = Q.querySelector('[data-a="next"]'); if (b && b.offsetParent) { e.preventDefault(); b.click(); } }
      else if (stage && /^a$/i.test(e.key)) stage.toggle(); else if (stage && /^w$/i.test(e.key)) stage.whole();
      else if (stage && e.key === ' ' && !e.target.matches?.('button:not([data-a="next"]):not([data-ps]), a, summary')) { e.preventDefault(); if (!peek && stage.arrowOn()) { peek = true; stage.toggle(false); } }
    }, (e) => { if (e.key === ' ' && peek) { e.preventDefault(); peek = false; stage?.toggle(true); } });
    el.onclick = async (e) => {
      if (e.target.closest('[data-leave]')) { keep(); toast('Kept. You can continue it from here.'); el.onclick = null; home(); toTop(); }
      else if (e.target.closest('[data-end]')) { const n = st.q.length - st.i; if (n > 1 && !(await confirmBox('End the drill here?', 'You get your result for the questions you answered.', { ok: 'End it' }))) return; finish(); }
    };
    function finish() {
      clean(); el.onclick = null; Q.onclick = null; store.del(RUN); const R = st.res.filter(Boolean).filter((r) => !(r.k === 'p' && lastOpen(r))); const ok = R.reduce((a, r) => a + r.r, 0); const n = R.reduce((a, r) => a + r.n, 0);
      if (n) store.addResult(bid, { id: store.uid(), at: Date.now(), title: `OSPE pin drill · ${st.title}`, mode: 'ospe', n, right: ok, secs: st.used, byLec: [] }); results(st, R, ok, n);
    }
    const lastOpen = (r) => st.res.indexOf(r) === st.i && step?.open;
    keep(); show();
  }
  function best(v, a) { // a past station's key, with the structure checker's short forms and other names on top
    const m = matchKey(v, a, stVocab); if (m === 'full' || m === 'empty') return m; const names = [a, ...(every.find((q) => q.n.toLowerCase() === a.toLowerCase().replace(/\s*\([^)]*\)/g, '').trim())?.a || [])]; return a.length < 60 && judge(v, names) === 'full' ? 'full' : m;
  }

  function results(st, R, ok, n) {
    const bad = R.filter((r) => r.r < r.n); const by = {}; for (const r of R) { const k = r.k === 's' ? 'Past stations' : KIND[P[r.p].pins[r.j].k]; (by[k] ||= [0, 0]); by[k][0] += r.r; by[k][1] += r.n; }
    mount(el, html`<h1>${n ? `${ok} of ${n}` : 'No answers yet'}</h1><p class="muted">${st.title} · ${n ? pct(ok, n) + '% · ' : ''}${fmtTime(st.used)}</p>
      <div class="row"><button class="btn primary" data-go="retry" ${bad.length ? '' : 'disabled'}>${icon('refresh')} Retry the ${bad.length || ''} I missed</button><button class="btn" data-go="home">New drill</button><a class="btn" href="#/pindrill/models">Study the models</a></div>
      ${Object.keys(by).length ? html`<section class="section"><h2>By type</h2><div class="pdby">${Object.entries(by).map(([k, [a, b]]) => html`<div><span>${k}</span><div class="bar ${a / b >= 0.8 ? 'ok' : ''}"><i style="width:${pct(a, b)}%"></i></div><b>${a}/${b}</b></div>`)}</div></section>` : ''}
      ${bad.length ? html`<section class="section"><h2>To revise</h2><div class="pdrev">${bad.map((r) => { if (r.k === 's') { const s = S[r.s]; return html`<article class="card"><p class="small muted" style="margin:0">Past station · ${s.src}</p>${s.qs.map((q, j) => (r.v[j] === 0 ? html`<p style="margin:8px 0 0">${q.q}<br><b>${q.a}</b></p>` : ''))}<button class="btn sm" data-stv="${s.key}">${icon('image')} See the photo</button></article>`; } const p = P[r.p]; const q = p.pins[r.j]; return html`<article class="card"><p class="small muted" style="margin:0">${p.t} · ${p.code}</p><h3>${q.n}</h3>${q.f ? html`<p class="small">${rich(q.f)}</p>` : ''}<a class="btn sm" href="#/pindrill/m/${p.id}/${r.j}">${icon('pin')} See it on the photo</a></article>`; })}</div></section>` : n ? html`<p class="note ok section">Nothing to revise from this one.</p>` : ''}`);
    toTop(); el.onclick = (e) => {
      const b = e.target.closest('button'); if (!b) return; if (b.dataset.stv) { const s = S[b.dataset.stv]; return openViewer(s.img.map((im) => ({ src: () => D.imgURL(im), cap: s.src })), { title: 'Past station' }); }
      if (b.dataset.go === 'home') { el.onclick = null; home(); toTop(); } else if (b.dataset.go === 'retry') { el.onclick = null; start(shuffle(bad.map((r) => (r.k === 's' ? { s: r.s, js: Object.keys(r.v).filter((j) => !r.v[j]).map(Number) } : { p: r.p, j: r.j, n: P[r.p].pins[r.j].n }))), 'Missed ones again', st.set); }
    };
  }

  // ---------------- mock OSPE: 10 stations, 2 minutes each, two arrows
  function mockPage() {
    clean(); const o = { src: 'mix', ...store.get('pdmock', {}) };
    mount(el, html`<h1>Mock OSPE</h1><p class="muted">Ten stations as in the exam: one on the back, nine split between the upper and the lower limb, two minutes each. Half of the questions ask for the name; the others ask for the nerve, action, attachment or what is lost.</p>${tabs('mock')}${resumeCard('pindrill')}
      <section class="card stack"><div><span class="pdlab">Stations from</span><div class="pdmodes three" role="radiogroup" aria-label="Stations from">${[['mix', 'Everything', 'New stations and past ones'], ['models', 'Lab models', 'Ten new stations each time'], ['bank', 'Test banks', 'Past stations only']].map(([k, t, d]) => html`<button role="radio" data-mk="${k}" aria-checked="${o.src === k}"><b>${t}</b><span class="small muted">${d}</span></button>`)}</div></div>
      <div class="row"><button class="btn primary" data-mgo="120">${icon('clock')} Start, 2 minutes each</button><button class="btn" data-mgo="0">Untimed</button></div><p class="muted small" style="margin-bottom:0">You type your answers and mark yourself against the key at the end. Leave it any time and come back within 3 days.</p></section>`);
    wireResume(el, 'pindrill', (r) => sim(r.stations, r.secs, r), mockPage);
    el.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.mk) { store.set('pdmock', { src: b.dataset.mk }); mockPage(); } else if (b.dataset.mgo) sim(mock(o.src), +b.dataset.mgo); };
  }
  function sim(list, secs, from = null) { clean(); el.onclick = null; const box = document.createElement('div'); el.replaceChildren(box); toTop(); stop = runStations(box, list, { bid, page: 'pindrill', title: 'Mock OSPE', secs, from, onDone: () => { stop = null; mockPage(); toTop(); } }); }
  function mock(src) {
    const ul = Math.random() < 0.5 ? 5 : 4; const want = shuffle([...Array(ul).fill('ul'), ...Array(9 - ul).fill('ll')]); want.splice(Math.floor(Math.random() * 10), 0, 'back'); const used = new Set(); const names = new Set(); const out = [];
    const past = (reg) => { const s = shuffle(stations.filter((x) => x.reg === reg && !used.has(x.key) && x.qs.length > 1))[0]; if (!s) return null; used.add(s.key); return { img: s.img, pins: s.pins, note: '', src: s.src, tag: REG[reg], qs: s.qs, mk: ['ospe', s.key] }; };
    const fresh = (reg) => {
      for (const pl of shuffle(plates.filter((p) => p.reg === reg && !used.has(p.id)))) {
        const L = shuffle(pl.pins.map((q, j) => ({ ...q, j, reg, pl: pl.id })).filter((q) => !q.s && !names.has(q.n))); const a = L[0]; if (!a) continue;
        const b = L.find((q) => q.n !== a.n && !kin(q.n, a.n) && HEAD[q.k] && extra(q) && Math.hypot((q.x - a.x) * pl.w, (q.y - a.y) * pl.h) > 0.06 * Math.max(pl.w, pl.h)); if (!b) continue; const x = extra(b); used.add(pl.id); names.add(a.n).add(b.n);
        const q2 = { 'Nerve (roots)': 'which nerve supplies it?', Action: 'what is its action?', Origin: 'give its origin.', Insertion: 'give its insertion.', Supplies: 'what does it supply?', 'Injury and clinical': 'what is lost if it is damaged?', 'Arises from': 'where does it arise from?', 'Ends in': 'where does it drain?', Function: 'what is its function?', Attachments: 'what does it attach to?' }[x.h];
        return { img: [], pin: { img: `drill_${pl.id}.webp`, w: pl.w, h: pl.h, alt: `${pl.t}, ${pl.code}`, pts: [{ x: a.x, y: a.y, t: 'A' }, { x: b.x, y: b.y, t: 'B' }] }, note: '', src: `${pl.t} · ${pl.code}`, tag: REG[reg], qs: [{ q: 'Name the structure at A.', a: a.n, alt: namesOf(a), why: a.f || '' }, { q: `Structure B: ${q2}`, a: x.a, why: `B = **${b.n}**. ${b.f || ''}` }] };
      } return null;
    };
    want.forEach((reg, i) => { const s = src === 'bank' ? past(reg) : src === 'models' ? fresh(reg) : i % 3 === 1 ? past(reg) || fresh(reg) : fresh(reg); if (s) out.push(s); }); return out;
  }

  // ---------------- study: every photo with its pins
  let filt = 'all';
  function models() {
    clean(); const m = learn(); const L = plates.filter((p) => filt === 'all' || p.reg === filt);
    mount(el, html`<h1>Study the models</h1><p class="muted">Every lab model photo with its pins and no labels. Open one, tap a dot to check yourself.</p>${tabs('models')}<div class="chips wrap" style="margin:18px 0">${[['all', `All ${plates.length}`], ...Object.entries(REG).map(([k, t]) => [k, `${t} ${plates.filter((p) => p.reg === k).length}`])].map(([k, t]) => html`<button class="chip" data-fl="${k}" aria-pressed="${filt === k}">${t}</button>`)}</div>
      <div class="pdgal">${L.map((p) => { const Lp = p.pins.map((q, j) => [q, j]).filter(([q]) => !q.s); const k = Lp.filter(([, j]) => lvl(m, p.id, j) >= 2).length; return html`<a class="pdcard" href="#/pindrill/m/${p.id}"><span class="pic"><img data-img="drill_${p.id}.webp" alt=""></span><b>${p.t}</b><span class="small muted">${p.code} · ${k} of ${Lp.length} known</span>${bar(k, Lp.length)}</a>`; })}</div>`);
    D.hydrate(el); el.onclick = (e) => { const b = e.target.closest('[data-fl]'); if (b) { filt = b.dataset.fl; models(); } };
  }
  function model(id, focusOn) {
    clean(); const p = P[id]; if (!p) return models(); const same = plates; const i = p.i; const prev = same[(i + same.length - 1) % same.length]; const nx = same[(i + 1) % same.length];
    const order = p.pins.map((q, j) => ({ ...q, j })).sort((a, b) => a.y - b.y || a.x - b.x); const open = new Set(); let sel = -1;
    mount(el, html`<div class="pdhead"><a class="btn ghost sm" href="#/pindrill/models">${icon('left')} All photos</a><span class="row"><a class="btn sm" href="#/pindrill/m/${prev.id}" aria-label="Previous photo">${icon('left')}</a><span class="small muted">${i + 1} of ${plates.length}</span><a class="btn sm" href="#/pindrill/m/${nx.id}" aria-label="Next photo">${icon('right')}</a></span></div>
      <div class="pdq study"><div class="pdphoto" id="pdst"></div><div class="pdside"><p class="pdsrcline small muted">${REG[p.reg]} · ${p.code}</p><h1 class="pdask">${p.t}</h1>${p.note ? html`<p class="small muted">${p.note}</p>` : ''}<div class="row pdbtns"><button class="btn primary sm" data-dr>${icon('target')} Drill this photo</button><button class="btn sm" data-all="1">Reveal all</button><button class="btn sm" data-all="0">Hide all</button></div><div id="pdcur" aria-live="polite"></div><ol class="pdlist"></ol></div></div>`);
    stage = pinStage($('#pdst', el), { img: `drill_${p.id}.webp`, w: p.w, h: p.h, alt: `${p.t}, ${p.code}` }, { others: p.pins, word: 'pins', onDot: (k) => pick(k) }); const ol = $('.pdlist', el);
    const draw = () => {
      stage.dots(order.map((q, k) => ({ x: q.x, y: q.y, n: k + 1, on: k === sel, c: open.has(k) ? 'seen' : '' }))); stage.arrows(sel >= 0 ? [{ x: order[sel].x, y: order[sel].y, c: 'n', t: order[sel].n }] : []);
      mount(ol, html`${order.map((q, k) => html`<li><button data-k="${k}" class="${k === sel ? 'on' : ''}"><span class="n">${k + 1}</span>${open.has(k) ? html`<span>${q.n}${q.q ? ' ★' : ''}</span>` : html`<span class="muted">Tap to check</span>`}</button></li>`)}`);
      const q = order[sel]; const info = q?.p ? facts[q.p] || [] : [];
      mount($('#pdcur', el), q ? html`<div class="pdans"><h2>${sel + 1}. ${q.n}</h2>${q.f ? html`<p class="pdfact">${rich(q.f)}</p>` : ''}${q.q ? html`<p class="small pdstar">★ Asked in batch ${q.q.split(' ').map((b) => b.replace('B', '').replace('/', ' & ')).join(', ')}</p>` : ''}${info.length ? html`<details class="pdmore"><summary>Everything about it</summary><dl>${info.map(([h, t]) => html`<div><dt>${h}</dt><dd>${t}</dd></div>`)}</dl></details>` : ''}</div>` : '');
    };
    function pick(k) { if (open.has(k) && sel === k) { open.delete(k); sel = -1; } else { open.add(k); sel = k; } draw(); }
    if (focusOn != null && p.pins[+focusOn]) { sel = order.findIndex((q) => q.j === +focusOn); open.add(sel); draw(); stage.go(order[sel]); } else draw();
    el.onclick = (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.k) { const k = +b.dataset.k; pick(k); if (sel === k && !stage.el.querySelector('.pst-box.zoomed')) stage.repaint(); if (sel === k && matchMedia('(max-width: 899px)').matches) reveal(stage.el); }
      else if (b.dataset.all) { open.clear(); sel = -1; if (b.dataset.all === '1') order.forEach((_, k) => open.add(k)); draw(); }
      else if (b.hasAttribute('data-dr')) { const seen = new Set(); const q = shuffle(p.pins.map((x, j) => ({ p: p.id, j, n: x.n, s0: x.s })).filter((x) => !x.s0 && !seen.has(x.n) && seen.add(x.n))).map(({ s0, ...x }) => x); el.onclick = null; start(q, `${p.t}, ${p.code}`); }
    };
    listen((e) => { if (e.target.matches?.('input') || e.ctrlKey || e.metaKey) return; if (e.key === 'ArrowRight') location.hash = `#/pindrill/m/${nx.id}`; else if (e.key === 'ArrowLeft') location.hash = `#/pindrill/m/${prev.id}`; });
  }

  // ---------------- the past stations with their answers
  function bank(name) {
    clean(); const m = marks();
    if (!name) {
      mount(el, html`<h1>Test bank</h1><p class="muted">Every past OSPE anatomy station we have, from ${BATCHES.length} batches. Drill a batch, or read it with the answers hidden until you tap.</p>${tabs('bank')}<div class="grid wide" style="margin-top:18px">${BATCHES.map(([b]) => { const L = stations.filter((s) => s.batch === b); const g = stProg(L); return html`<article class="card"><div class="spread"><h3 style="margin:0">Batch ${b}</h3><span class="muted small">${L.length} stations</span></div><p class="muted small" style="margin:6px 0 10px">${g.r} of ${g.n} questions right${g.w ? `, ${g.w} missed` : ''}</p>${bar(g.r, g.n)}<div class="row" style="margin-top:14px"><button class="btn primary sm" data-bd="${b}">${icon('target')} Drill</button><a class="btn sm" href="#/pindrill/bank/${encodeURIComponent(b)}">With answers</a></div></article>`; })}</div>
        <p class="small muted" style="margin-top:14px">Students recalled these papers, so a batch has only the stations that were recalled. A station printed in two labs is asked once.</p>`);
      el.onclick = (e) => { const b = e.target.closest('[data-bd]'); if (b) { el.onclick = null; start(stations.filter((s) => s.batch === b.dataset.bd).sort((a, c) => stNo(a.src) - stNo(c.src)).map((s) => ({ s: s.key })), `Batch ${b.dataset.bd}`, { t: 0 }); } }; return;
    }
    const L = stations.filter((s) => s.batch === name).sort((a, c) => stNo(a.src) - stNo(c.src)); if (!L.length) return bank();
    mount(el, html`<p><a class="btn ghost sm" href="#/pindrill/bank">${icon('left')} All batches</a></p><h1>Batch ${name}</h1><div class="row" style="margin-bottom:18px"><button class="btn primary sm" data-bd>${icon('target')} Drill this batch</button><button class="btn sm" data-all="1">Reveal all</button><button class="btn sm" data-all="0">Hide all</button></div>
      <div class="stack">${L.map((s) => html`<article class="card pdst"><div class="shots n${Math.min(2, s.img.length)}">${s.img.map((im, i) => html`<button class="qimg" data-z="${s.key}|${i}" aria-label="Enlarge the photo"><img data-img="${im}" alt="Station photo"></button>`)}</div><div><p class="small muted" style="margin:0 0 6px">${s.src.replace(/^.*· (?=OSPE)/, '')}</p>${s.qs.map((q, j) => html`<div class="pdqa"><p><b>${q.q}</b></p>${q.ch ? html`<p class="small">${q.ch.map(([a, t]) => html`${a}. ${t}<br>`)}</p>` : ''}<details><summary>${m[`${s.key}:${j}`] === 1 ? '✓ ' : m[`${s.key}:${j}`] === 0 ? '✗ ' : ''}Tap for the answer</summary><div class="note ok"><b>${q.a}</b>${q.why ? html`<div class="small">${rich(q.why)}</div>` : ''}</div></details></div>`)}${s.note ? html`<p class="small muted">${s.note}</p>` : ''}</div></article>`)}</div>`);
    D.hydrate(el); el.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.all) el.querySelectorAll('.pdqa details').forEach((d) => { d.open = b.dataset.all === '1'; }); else if (b.dataset.z) { const [k, i] = b.dataset.z.split('|'); openViewer(S[k].img.map((im) => ({ src: () => D.imgURL(im), cap: S[k].src })), { start: +i, title: `Batch ${name}` }); } else if (b.hasAttribute('data-bd')) { el.onclick = null; start(L.map((s) => ({ s: s.key })), `Batch ${name}`, { t: 0 }); } };
  }

  // ---------------- home page controls
  on(el, 'click', '[data-src]', (e, t) => { set.src = t.dataset.src; if (set.src === 'bank' && set.which === 'star') set.which = 'all'; saveSet(); home(); el.querySelector(`[data-src="${set.src}"]`)?.focus({ preventScroll: true }); });
  on(el, 'click', '[data-tog]', (e, t) => { const [k, v] = t.dataset.tog.split(':'); const all = DEF[k]; let L = set[k]; if (L.length === all.length) L = [v]; else L = L.includes(v) ? L.filter((x) => x !== v) : [...L, v]; if (!L.length) L = [...all]; set[k] = L; saveSet(); el.querySelectorAll(`[data-tog^="${k}:"]`).forEach((b) => b.setAttribute('aria-pressed', L.includes(b.dataset.tog.split(':')[1]))); count(); });
  on(el, 'click', '[data-set]', (e, t) => { const [k, v] = t.dataset.set.split(':'); set[k] = v; saveSet(); el.querySelectorAll(`[data-set^="${k}:"]`).forEach((b) => b.setAttribute(b.hasAttribute('aria-checked') ? 'aria-checked' : 'aria-pressed', b === t)); count(); });
  on(el, 'change', '[data-sel]', (e, t) => { const k = t.dataset.sel; set[k] = k === 'order' ? t.value : +t.value; saveSet(); count(); });
  on(el, 'change', '[data-more]', (e, t) => { set.more = t.checked; saveSet(); });
  on(el, 'click', '[data-go]', (e, t) => {
    const k = t.dataset.go; if (k === 'start') start(build(), { all: 'Everything', models: 'Lab models', bank: set.batch ? `Batch ${set.batch}` : 'Test banks' }[set.src]);
    else if (k === 'resume') { const r = store.get(RUN, null); if (r) drillRun({ ...r, res: r.res.slice(0, r.i) }); } else if (k === 'drop') { store.del(RUN); home(); }
    else if (k === 'zero') confirmBox('Reset your progress here?', 'Every pin and every past station goes back to “not answered yet”, on this page and on the OSPE anatomy page. This cannot be undone.', { ok: 'Reset' }).then((yes) => {
      if (!yes) return; Object.keys(learn()).filter((x) => x.startsWith('pd:')).forEach((x) => store.setIn('learn', bid, x, null)); const mk = marks(); stations.forEach((s) => s.qs.forEach((_, j) => { if (mk[`${s.key}:${j}`] != null) store.setIn('ospe', bid, `${s.key}:${j}`, null); })); store.del(RUN); home(); toast('Progress reset');
    });
  });
  const [a, b, c] = rest; if (a === 'models') models(); else if (a === 'm') model(b, c); else if (a === 'bank') bank(b); else if (a === 'mock') mockPage(); else home();
  return clean;
}
