import * as store from '../store.js';
import { html, mount, icon, on, $, fmtDay, fmtTime, localISO, pct, raw, toast } from '../ui.js';
import { block, questions, aiQuestions } from './common.js';
import { runQuiz } from './quiz.js';
import { SUBJECTS, subjectsOf, examsOf } from '../lecfilter.js';

/** Weighted sample without replacement: questions asked more often are more likely (like the real paper's high-yield topics). */
function sample(pool, n, prefer) {
  const p = pool.map((q) => ({ q, k: Math.random() ** (1 / (1 + Math.log2(Math.max(1, q.n || 1)))) + (prefer?.(q) ? 1 : 0) }));
  return p.sort((a, b) => b.k - a.k).slice(0, n).map((x) => x.q);
}
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
/** n questions spread over the groups (lectures, PBL cases, theme subjects): every group gets one before any gets a second. */
function spread(pool, n, groupOf, prefer) {
  const g = new Map(); for (const q of sample(pool, pool.length, prefer)) { const k = groupOf(q); (g.get(k) || g.set(k, []).get(k)).push(q); }
  const keys = shuffle([...g.keys()]); const out = [];
  while (out.length < n && keys.some((k) => g.get(k).length)) for (const k of keys) { if (out.length >= n) break; const x = g.get(k).shift(); if (x) out.push(x); }
  return out;
}
const isCase = (q) => /^Case /.test(q.lec);
const isTheme = (q) => q.lec === 'EBM·PPD·CDT' || /^EBM\b/.test(q.lec);
const themeKind = (q) => { const t = (q.papers || []).join(' '); return /\(CDT/.test(t) ? 'CDT' : /\(PPD/.test(t) ? 'PPD' : 'EBM'; };

/** The paper(s) a bank label names, e.g. "Final B4/8 (EBM)" -> { kind: 'Final', batch: '4&8' }. */
function papersOf(label) {
  const out = [];
  for (const part of String(label).split(/,\s*(?=(?:Mid|Final) B)/)) {
    const m = /^(Mid|Final) B(.+?)(?:\s+\(.*)?$/.exec(part.trim()); if (!m) continue;
    const makeup = /make-up$/i.test(m[2]);
    let batch = m[2].replace(/\s*make-up$/i, '').replace(/\s+/g, '').replace(/[/-]/g, '&');
    if (m[1] === 'Final' && batch === '7M') batch = '7M&3F'; // the same paper, labelled two ways in the bank
    out.push({ kind: m[1], batch, makeup, key: `${m[1]}:${batch}${makeup ? ':makeup' : ''}` });
  }
  return out;
}
/** Every past paper the bank can rebuild: its MCQs in bank order. Recalled questions without choices are left out. */
export function pastPapers(qs) {
  const m = new Map();
  for (const q of qs) {
    if (q.short) continue;
    for (const p of new Map(q.papers.flatMap(papersOf).map((x) => [x.key, x])).values()) {
      const e = m.get(p.key) || m.set(p.key, { ...p, qs: [], own: false }).get(p.key);
      e.qs.push(q);
    }
  }
  const num = (b) => Math.max(...(b.match(/\d+/g) || [0]).map(Number));
  return [...m.values()].filter((p) => p.qs.length >= 5).map((p) => ({ ...p, own: p.qs.every((q) => q.own), name: `${p.kind === 'Mid' ? 'Midterm' : 'Final'} · Batch ${p.batch.replace(/&/g, ' & ')}${p.makeup ? ' (make-up)' : ''}` }))
    .sort((a, b) => (a.kind === b.kind ? num(b.batch) - num(a.batch) || b.qs.length - a.qs.length : a.kind === 'Final' ? -1 : 1));
}

export async function render(el) {
  const [b, qs] = await Promise.all([block(), questions()]);
  const bid = b.block.id; let stop = null; let ai = null;
  const loadAI = async () => (ai ||= (await aiQuestions()).filter((q) => !q.short && q.ch?.length));
  const mcq = qs.filter((q) => !q.short && q.lec !== 'APP');
  const order = new Map(b.lectures.map((l, i) => [l.code, i]));
  const weekByCode = new Map(b.lectures.map((l) => [l.code, l.week]));
  const weekOf = (lec) => { for (const c of String(lec).split(' + ')) if (weekByCode.get(c)) return weekByCode.get(c); return null; };
  const midCodes = new Set(b.lectures.filter((l) => l.week && l.week <= 3).map((l) => l.code));
  const isMid = (q) => q.lec.split(' + ').some((c) => midCodes.has(c)) || ['Case 1', 'Case 2', 'Case 3'].includes(q.lec);
  const isLec = (q) => !isCase(q) && !isTheme(q) && q.lec !== 'APP';
  const cfg = () => ({ src: 'bank', pref: 'any', ...store.get('exam:cfg', {}) });
  const SRC = [['bank', 'Past papers'], ['mix', 'Past papers + AI practice'], ['ai', 'AI practice only']];
  const PREF = [['any', 'Any'], ['new', 'Not answered yet'], ['missed', 'Missed before']];
  // the questions the options allow; a part with nothing from the chosen source falls back to past papers
  async function cands() {
    const c = cfg(); if (c.src === 'bank') return mcq;
    const a = (await loadAI()).filter((q) => q.lec !== 'APP'); return c.src === 'ai' ? a : [...mcq, ...a];
  }
  const pick = (list, fallback) => (list.length ? list : fallback);
  function prefer() {
    const c = cfg(); const s = store.qstat(bid);
    if (c.pref === 'new') return (q) => !s[q.id]?.a;
    if (c.pref === 'missed') return (q) => !!s[q.id] && (s[q.id].wrongLast || s[q.id].c < s[q.id].a);
    return null;
  }
  // Block book: final written = 60 MCQs (6 from PBL) + the theme MCQs (6, 2 per discipline), 2 min each; midterm = 50 MCQs (6 from PBL).
  const PRESETS = [
    { id: 'full', name: 'Full final, as on the day', desc: 'The block book’s paper: 60 written MCQs from every lecture of the block (6 of them from the PBL cases), then the 6 theme MCQs (CDT, PPD & EBM) that are sat with it. 2 min per MCQ = 132 min. Each question = 0.5% of the block grade (30% ÷ 60 and 3% ÷ 6).', n: 66, w: 0.5, exam: 'full', hero: true,
      build: async (P, pf) => { const lec = spread(pick(P.filter(isLec), mcq.filter(isLec)), 54, (q) => q.lec, pf); const pbl = spread(pick(P.filter(isCase), mcq.filter(isCase)), 6, (q) => q.lec, pf); const th = spread(pick(P.filter(isTheme), mcq.filter(isTheme)), 6, themeKind, pf);
        const w = shuffle([...lec, ...pbl]); return { list: [...w, ...th], parts: [{ name: 'Written paper', from: 0, to: w.length - 1, w: 0.5, of: 30 }, { name: 'Theme MCQs', from: w.length, to: w.length + th.length - 1, w: 0.5, of: 3 }] }; } },
    { id: 'final', name: 'Final written only', desc: '60 MCQs: 54 spread over every lecture + 6 PBL · 120 min · 0.5% each (30% ÷ 60).', n: 60, w: 0.5, exam: 'final',
      build: async (P, pf) => ({ list: shuffle([...spread(pick(P.filter(isLec), mcq.filter(isLec)), 54, (q) => q.lec, pf), ...spread(pick(P.filter(isCase), mcq.filter(isCase)), 6, (q) => q.lec, pf)]) }) },
    { id: 'mid', name: 'Midterm-style (weeks 1–3)', desc: '50 MCQs: 44 from weeks 1–3 + 6 from PBL cases 1–3 · 100 min · 0.5% each (25% ÷ 50, block book §2.2). Good for revising the first half.', n: 50, w: 0.5, exam: 'mid',
      build: async (P, pf) => ({ list: shuffle([...spread(pick(P.filter((q) => isLec(q) && isMid(q)), mcq.filter((q) => isLec(q) && isMid(q))), 44, (q) => q.lec, pf), ...spread(pick(P.filter((q) => isCase(q) && isMid(q)), mcq.filter((q) => isCase(q) && isMid(q))), 6, (q) => q.lec, pf)]) }) },
    { id: 'theme', name: 'Theme MCQs (CDT, PPD & EBM)', desc: '6 MCQs · 12 min · 0.5% each (3% ÷ 6). Spread over the theme subjects; the past papers have no CDT questions, so these are PPD and EBM.', n: 6, w: 0.5, exam: 'theme',
      build: async (P, pf) => ({ list: spread(pick(P.filter(isTheme), mcq.filter(isTheme)), 6, themeKind, pf) }) },
    { id: 'after', name: 'Since the midterm (weeks 4–8)', desc: '40 MCQs from the lectures after the midterm, one per lecture before any repeats · 80 min. The part of the block you have not been examined on yet.', n: 40, w: null, exam: 'after',
      build: async (P, pf) => ({ list: shuffle(spread(pick(P.filter((q) => isLec(q) && (weekOf(q.lec) || 0) >= 4), mcq.filter((q) => isLec(q) && (weekOf(q.lec) || 0) >= 4)), 40, (q) => q.lec, pf)) }) },
    { id: 'quick', name: 'Quick 20', desc: '20 MCQs spread over the whole block · 40 min. A short daily check.', n: 20, w: null,
      build: async (P, pf) => ({ list: spread(pick(P.filter((q) => isLec(q) || isCase(q)), mcq), 20, (q) => q.lec, pf) }) },
  ];
  const papers = pastPapers(qs);
  const fmtD = (t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ' · ' + new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  // the custom exam's lecture list, grouped by week, counted from the chosen source
  async function groups() {
    const P = await cands(); const m = new Map();
    for (const q of P) { const t = m.get(q.lec) || m.set(q.lec, { code: q.lec, title: q.lecture, n: 0 }).get(q.lec); t.n++; }
    const G = new Map(); const add = (k, name, t) => (G.get(k) || G.set(k, { k, name, items: [] }).get(k)).items.push(t);
    for (const t of m.values()) { const w = weekOf(t.code); if (w) add('w' + w, 'Week ' + w, t); else if (/^Case/.test(t.code)) add('pbl', 'PBL cases', t); else if (isTheme({ lec: t.code })) add('theme', 'Theme (CDT, PPD & EBM)', t); }
    const rank = (c) => (order.has(c) ? order.get(c) : order.has(c.split(' + ')[0]) ? order.get(c.split(' + ')[0]) : /^Case/.test(c) ? 500 + parseInt(c.slice(5)) : 800);
    const gr = (k) => (k[0] === 'w' ? +k.slice(1) : k === 'pbl' ? 20 : 30);
    return [...G.values()].map((g) => ({ ...g, items: g.items.sort((a, c) => rank(a.code) - rank(c.code)) })).sort((a, c) => gr(a.k) - gr(c.k));
  }
  let sel = new Set(store.get('exam:sel', [])); const openG = new Set();
  async function home() {
    const active = store.get('exam:active', null); const hist = store.results(bid); const c = cfg();
    const last = (key) => hist.find((r) => r.exam === 'paper:' + key);
    const ex = hist.filter((r) => r.mode === 'exam' && r.n >= 5).slice(0, 12).reverse();
    const fin = b.block.exams?.find((x) => x.id === 'final' && x.date); const days = fin ? Math.ceil((new Date(fin.date + 'T00:00:00') - new Date(localISO() + 'T00:00:00')) / 864e5) : null;
    const lecAgg = {}; for (const r of ex) for (const l of r.byLec || []) { const a = lecAgg[l.lec] || (lecAgg[l.lec] = { lec: l.lec, title: l.title, n: 0, r: 0 }); a.n += l.n; a.r += l.r; }
    const weak = Object.values(lecAgg).filter((a) => a.n >= 4 && a.lec !== 'APP' && a.r / a.n < 0.75).sort((a, c2) => a.r / a.n - c2.r / c2.n).slice(0, 4);
    const pc = (r) => Math.round(r.right / r.n * 100); const last5 = ex.slice(-5); const avg = last5.length ? Math.round(last5.reduce((a, r) => a + pc(r), 0) / last5.length) : null;
    const attempts = hist.filter((r) => r.qa?.ids?.length);
    const record = ex.length ? html`<section class="card section exrec"><div class="spread"><h2 style="margin:0">Your exam record</h2><span class="muted small">${ex.length} timed exam${ex.length > 1 ? 's' : ''}</span></div>
      <div class="exrec-g"><div class="exnums"><div><b>${Math.max(...ex.map(pc))}%</b><span>best</span></div><div><b>${avg}%</b><span>average of your last ${last5.length}</span></div>${days != null && days >= 0 ? html`<div><b>${days}</b><span>day${days === 1 ? '' : 's'} to the final</span></div>` : ''}</div>
      <svg class="exbars" viewBox="0 0 ${Math.max(ex.length, 10) * 40} 130" role="img" aria-label="Your last exams, percent right"><line x1="0" x2="${Math.max(ex.length, 10) * 40}" y1="${110 - 60 * 0.9}" y2="${110 - 60 * 0.9}" class="exline"/><text x="${Math.max(ex.length, 10) * 40 - 2}" y="${110 - 60 * 0.9 - 4}" class="d" style="text-anchor:end">60%</text>${raw(ex.map((r, i) => { const h = Math.max(3, pc(r) * 0.9); return `<g><rect x="${i * 40 + 8}" y="${110 - h}" width="24" height="${h}" rx="4" class="${pc(r) >= 75 ? 'g' : pc(r) >= 60 ? 'a' : 'r'}"><title>${String(r.title).replace(/[<&"]/g, '')} · ${r.right}/${r.n}</title></rect><text x="${i * 40 + 20}" y="${104 - h}">${pc(r)}</text><text x="${i * 40 + 20}" y="126" class="d">${new Date(r.at).getDate()}/${new Date(r.at).getMonth() + 1}</text></g>`; }).join(''))}</svg></div>
      ${weak.length ? html`<p class="small" style="margin:6px 0 0"><span class="muted">Weakest in your exams:</span> ${weak.map((a) => html`<a class="chip" href="#/practice/${encodeURIComponent(a.lec)}">${a.lec} · ${Math.round(a.r / a.n * 100)}%</a> `)}</p>` : ''}
      ${attempts.length ? html`<details class="exatt" ${attempts.length <= 3 ? 'open' : ''}><summary><b>Open a past attempt</b> <span class="muted small">· see every answer again, or sit the same questions again</span></summary><div class="stack" style="margin-top:10px">${attempts.map((r) => html`<div class="exatt-r"><span class="sres-t"><b>${r.title}</b><small class="muted">${fmtD(r.at)} · ${r.right}/${r.n} · ${fmtTime(r.secs)}</small></span><span class="pill ${pc(r) >= 70 ? 'ok' : pc(r) >= 50 ? 'warn' : 'bad'}">${pc(r)}%</span><span class="row" style="gap:6px"><button class="btn sm" data-rv="${r.id}">${icon('eye')} Review</button><button class="btn sm" data-again="${r.id}">${icon('refresh')} Sit again</button></span></div>`)}</div></details>` : ''}</section>` : '';
    const groupsL = await groups();
    const card = (p) => html`<article class="card ${p.hero ? 'exhero' : ''}"><h3>${p.hero ? html`<span class="pill block" style="margin-right:6px">Block book</span>` : ''}${p.name}</h3><p class="muted small">${p.desc}</p><div class="spread"><span class="pill">${p.n} Qs · ${p.n * 2} min</span><button class="btn primary" data-p="${p.id}">${icon('clock')} Start</button></div></article>`;
    mount(el, html`<div class="phead"><h1>Exam simulator</h1><p class="muted">Timed like the real thing (block book: 2 minutes per MCQ). No answers until you submit, then a review screen before you hand in. Your exam is saved if you leave, so you can resume it.</p></div>
      ${Array.isArray(active?.qids) ? html`<div class="note info spread" style="margin-top:12px"><span><b>Unfinished exam:</b> ${active.title} · ${Object.keys(active.ans || {}).length}/${active.qids.length} answered · saved ${fmtDay(localISO(new Date(active.at || Date.now())))}</span><span class="row"><button class="btn primary sm" data-resume>${icon('play')} Resume</button><button class="btn sm" data-discard>Discard</button></span></div>` : ''}
      ${record}
      <section class="section"><h2>Sit a mock exam</h2>
        <div class="card exopts"><div><b class="small">Questions from</b><div class="seg" role="group" aria-label="Questions from">${SRC.map(([k, t]) => html`<button data-src="${k}" aria-pressed="${c.src === k}">${t}</button>`)}</div></div>
          <div><b class="small">Prefer</b><div class="seg" role="group" aria-label="Prefer">${PREF.map(([k, t]) => html`<button data-pref="${k}" aria-pressed="${c.pref === k}">${t}</button>`)}</div></div>
          <p class="small muted" style="margin:0;grid-column:1/-1">${c.src === 'bank' ? 'Real questions from past batches’ papers, the ones asked most often more likely.' : c.src === 'mix' ? 'Past-paper questions and AI practice questions written from the lecture slides (marked ✦ in the review). AI practice questions cover lectures the past papers rarely ask about.' : 'Only AI practice questions written from the slides (marked ✦ in the review). PBL and parts the AI set does not cover still come from past papers.'}${c.pref === 'new' ? ' Questions you have never answered come first.' : c.pref === 'missed' ? ' Questions you got wrong before come first; the rest are filled in as usual.' : ''}</p></div>
        <div class="grid wide" style="margin-top:14px">${PRESETS.map(card)}</div></section>
      <div class="card section spread"><span><b>How the exam looks</b><br><span class="small muted">“Exam hall” is laid out like a computer-based exam screen: full screen, questions down the side, grey answer rows with an eye to cross a choice out, a colour highlighter, timers and alarms, notes, flag for review.</span></span>
        <div class="seg" role="group" aria-label="Exam look"><button data-look="hall" aria-pressed="${store.settings().hall !== false}">Exam hall</button><button data-look="b15" aria-pressed="${store.settings().hall === false}">B15 style</button></div></div>
      <a class="card spread section" href="#/adaptive" style="text-decoration:none;color:inherit"><span><b>${icon('target')} Adaptive test</b><br><span class="small muted">Questions that get harder when you answer right and easier when you miss. 10, 20, 30, or until it is sure; whole block or chosen weeks. Ends with a predicted score and range, your level by subject, and the lectures to go back to.</span></span><span class="btn primary sm">Start</span></a>
      <section class="section"><h2>Sit a real past paper</h2>
        <p class="muted" style="max-width:70ch">One batch’s own exam, timed at 2 minutes per question, no answers until you submit. These papers were recalled by students, so each one is as complete as that batch’s recall, the original order is not known, and recalled questions without choices are left out.</p>
        ${['Final', 'Mid'].map((kind) => { const list = papers.filter((p) => p.kind === kind); return list.length ? html`<h3 style="margin:22px 0 10px">${kind === 'Final' ? 'Finals' : 'Midterms (weeks 1–3)'}</h3><div class="papers">${list.map((p) => { const r = last(p.key); return html`<button class="paper" data-paper="${p.key}"><span class="sres-t"><b>${p.name.split(' · ')[1]}${p.own ? ' · our midterm' : ''}</b><small class="muted">${p.qs.length} questions · ${p.qs.length * 2} min</small></span>${r ? html`<span class="pill ${pct(r.right, r.n) >= 70 ? 'ok' : pct(r.right, r.n) >= 50 ? 'warn' : 'bad'}">last ${pct(r.right, r.n)}%</span>` : html`<span class="pill">not sat</span>`}</button>`; })}</div>` : ''; })}
      </section>
      <section class="card section stack" id="custom"><div class="spread"><h2 style="margin:0">Custom exam</h2><span class="row" style="gap:6px"><button class="btn sm" data-csel="all">All</button><button class="btn sm" data-csel="after">Weeks 4–8</button><button class="btn sm" data-csel="none">Clear</button></span></div>
        <p class="small muted" style="margin:0">Pick whole weeks or single lectures. Questions are spread over what you pick, one per lecture before any repeats. Uses the source and preference chosen above.</p>
        ${(() => { const items = groupsL.flatMap((g) => g.items); const subs = SUBJECTS.map((x) => ({ ...x, cs: items.filter((t) => subjectsOf(b, t.code).includes(x.id)).map((t) => t.code) })).filter((x) => x.cs.length);
          const ex = [['mid', 'Midterm part'], ['new', 'New since the midterm']].map(([k, t]) => ({ k, t, cs: items.filter((it) => examsOf(b, it.code).has(k)).map((it) => it.code) })).filter((x) => x.cs.length);
          return html`<div class="lfrow"><span class="lflab">Subject</span><div class="chips wrap">${subs.map((x) => { const on2 = x.cs.every((c) => sel.has(c)); return html`<button class="chip" data-csubj="${x.cs.join('|')}" aria-pressed="${on2}" style="--cat:${x.c}"><span class="dot" style="background:${x.c}"></span>${x.t} <span class="muted small">${x.cs.length}</span></button>`; })}</div></div>
            ${ex.length ? html`<div class="lfrow"><span class="lflab">Exam</span><div class="chips wrap">${ex.map((x) => html`<button class="chip" data-csubj="${x.cs.join('|')}" aria-pressed="${x.cs.every((c) => sel.has(c))}">${x.t} <span class="muted small">${x.cs.length}</span></button>`)}</div></div>` : ''}
            <p class="small muted" style="margin:0">Tap a subject or exam to tick all its lectures (tap again to untick). Mix as many as you like.</p>`; })()}
        <div class="exweeks">${groupsL.map((g) => { const all = g.items.every((t) => sel.has(t.code)); const some = g.items.some((t) => sel.has(t.code)); const op = openG.has(g.k); return html`<div class="exwk" data-g="${g.k}"><div class="exwk-h"><label class="check"><input type="checkbox" data-wk="${g.k}" ${all ? 'checked' : ''} ${!all && some ? 'data-mixed' : ''}> <b>${g.name}</b></label><button class="btn ghost sm" data-wopen="${g.k}" aria-expanded="${op}"><span data-wcount>${g.items.length} ${g.k === 'pbl' ? 'case' : g.k === 'theme' ? 'question set' : 'lecture'}${g.items.length > 1 ? 's' : ''} · ${g.items.reduce((a, t) => a + t.n, 0)} Qs${some ? ` · ${g.items.filter((t) => sel.has(t.code)).length} picked` : ''}</span> <span data-wch aria-hidden="true">${op ? '▴' : '▾'}</span></button></div>
          <div class="grid tight exwk-b" ${op ? '' : 'hidden'}>${g.items.map((t) => html`<label class="check small"><input type="checkbox" name="lec" value="${t.code}" ${sel.has(t.code) ? 'checked' : ''}> <span><b>${t.code}</b> ${t.title} <span class="muted">(${t.n})</span></span></label>`)}</div></div>`; })}</div>
        <div class="row" style="align-items:end"><label class="field" style="max-width:180px">Questions<input type="number" id="cn" min="5" max="200" value="${store.get('exam:cn', 30)}"></label><label class="check"><input type="checkbox" id="untimed"> Untimed</label><span class="muted small" id="cavail"></span></div>
        <div class="row end"><button class="btn primary" data-custom>${icon('play')} Start custom exam</button></div></section>`);
    el.querySelectorAll('[data-mixed]').forEach((i) => { i.indeterminate = true; });
    avail();
  }
  async function avail() {
    el.querySelectorAll('[data-csubj]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.csubj.split('|').every((c) => sel.has(c)))));
    const P = await cands(); const n = sel.size ? P.filter((q) => sel.has(q.lec)).length : P.filter((q) => isLec(q) || isCase(q)).length;
    const a = el.querySelector('#cavail'); if (a) a.textContent = `${n} questions to pick from${sel.size ? ` in ${sel.size} lecture${sel.size > 1 ? 's' : ''}` : ' (nothing ticked = the whole block)'}`;
  }
  const saveSel = () => { store.set('exam:sel', [...sel]); };
  function startWith(list, title, secs, w, examName, resume, parts) {
    const qids = list.map((q) => q.id); const sig = qids.join(',');
    if (!resume) store.set('exam:active', { sig, qids, title, left: secs, ans: {}, flags: [], i: 0, at: Date.now(), secs, w, examName, parts: parts || null });
    else { const a = store.get('exam:active'); store.set('exam:active', { ...a, qids }); }
    const box = document.createElement('div'); el.replaceChildren(box); window.scrollTo({ top: 0 });
    stop = runQuiz(box, { bid, qs: list, mode: 'exam', hall: store.settings().hall !== false, seconds: secs, title, sig, weightPerQ: w, examName, parts: parts || null, keepAnswers: true, weekOf, onLeave: () => { stop?.(); stop = null; home(); window.scrollTo({ top: 0 }); }, onExit: () => { stop?.(); location.hash = '#/progress'; }, onRetry: retry });
  }
  function retry(wr) { stop?.(); const b2 = document.createElement('div'); el.replaceChildren(b2); stop = runQuiz(b2, { bid, qs: wr, mode: 'tutor', title: 'Retry missed questions', onExit: () => { location.hash = '#/progress'; } }); }
  async function byIds(ids) { let m = new Map(qs.map((q) => [q.id, q])); if (ids.some((id) => !m.has(id))) for (const q of await loadAI()) m.set(q.id, q); return ids.map((id) => m.get(id)).filter(Boolean); }
  async function openAttempt(r) {
    const v = r.qa; const list = await byIds(v.ids); const ids = v.ids; const ans = {}, tq = {}, conf = {}, first = {}, chg = {}; const C = { s: 'sure', u: 'unsure', g: 'guess' };
    ids.forEach((id, k) => { if (v.a[k]) ans[id] = v.a[k]; if (v.t?.[k]) tq[id] = v.t[k]; if (C[v.c?.[k]]) conf[id] = C[v.c[k]]; if (v.fa?.[k]) { first[id] = v.fa[k]; chg[id] = 1; } });
    const box = document.createElement('div'); el.replaceChildren(box); window.scrollTo({ top: 0 });
    stop = runQuiz(box, { bid, qs: list, mode: 'exam', title: r.title, parts: v.parts, weekOf, review: { res: r, ans, tq, conf, first, chg, flags: (v.f || []).map((k) => ids[k]) }, onExit: () => { stop = null; home(); window.scrollTo({ top: 0 }); }, onRetry: retry });
  }
  await home();
  on(el, 'click', '[data-p]', async (e, t) => { const p = PRESETS.find((x) => x.id === t.dataset.p); const { list, parts } = await p.build(await cands(), prefer()); startWith(list, p.name, list.length * 120, p.w, p.exam, false, parts); });
  on(el, 'click', '[data-paper]', (e, t) => { const p = papers.find((x) => x.key === t.dataset.paper); if (p) startWith(p.qs, `${p.name} · past paper`, p.qs.length * 120, null, 'paper:' + p.key); });
  on(el, 'click', '[data-src]', (e, t) => { store.set('exam:cfg', { ...cfg(), src: t.dataset.src }); home(); });
  on(el, 'click', '[data-pref]', (e, t) => { store.set('exam:cfg', { ...cfg(), pref: t.dataset.pref }); home(); });
  on(el, 'click', '[data-rv]', (e, t) => { const r = store.results(bid).find((x) => x.id === t.dataset.rv); if (r?.qa) openAttempt(r); });
  on(el, 'click', '[data-again]', async (e, t) => { const r = store.results(bid).find((x) => x.id === t.dataset.again); if (!r?.qa) return; const list = await byIds(r.qa.ids); startWith(list, r.title, r.secs === 0 ? 0 : list.length * 120, r.weight, r.exam, false, r.qa.parts); });
  // ticking a week or a lecture updates the list in place (no redraw, so nothing jumps)
  function syncWeek(g) {
    const all = [...g.querySelectorAll('input[name=lec]')]; const w = g.querySelector('[data-wk]'); const n = all.filter((i) => i.checked).length;
    w.checked = n === all.length; w.indeterminate = n > 0 && n < all.length;
    const c = g.querySelector('[data-wcount]'); if (c) c.textContent = c.textContent.replace(/ · \d+ picked$/, '') + (n ? ` · ${n} picked` : '');
  }
  el.addEventListener('change', (e) => {
    const t = e.target;
    if (t.matches?.('[data-wk]')) { const g = t.closest('.exwk'); g.querySelectorAll('input[name=lec]').forEach((i) => { i.checked = t.checked; t.checked ? sel.add(i.value) : sel.delete(i.value); }); saveSel(); syncWeek(g); avail(); }
    else if (t.matches?.('input[name=lec]')) { t.checked ? sel.add(t.value) : sel.delete(t.value); saveSel(); syncWeek(t.closest('.exwk')); avail(); }
    else if (t.id === 'cn') store.set('exam:cn', Math.max(5, Math.min(200, +t.value || 30)));
  });
  on(el, 'click', '[data-wopen]', (e, t) => { const k = t.dataset.wopen; const op = !openG.has(k); op ? openG.add(k) : openG.delete(k); const g = t.closest('.exwk'); g.querySelector('.exwk-b').hidden = !op; t.setAttribute('aria-expanded', op); t.querySelector('[data-wch]').textContent = op ? '▴' : '▾'; });
  on(el, 'click', '[data-csel]', async (e, t) => {
    const gs = await groups(); const k = t.dataset.csel; sel = new Set();
    if (k === 'all') gs.forEach((g) => g.items.forEach((x) => sel.add(x.code)));
    if (k === 'after') gs.filter((g) => g.k[0] === 'w' && +g.k.slice(1) >= 4).forEach((g) => g.items.forEach((x) => sel.add(x.code)));
    saveSel(); el.querySelectorAll('.exwk').forEach((g) => { g.querySelectorAll('input[name=lec]').forEach((i) => { i.checked = sel.has(i.value); }); syncWeek(g); }); avail();
  });
  // tick or untick every lecture of a subject (or of the midterm / new part)
  on(el, 'click', '[data-csubj]', (e, t) => {
    const cs = t.dataset.csubj.split('|'); const all = cs.every((c) => sel.has(c)); cs.forEach((c) => (all ? sel.delete(c) : sel.add(c)));
    saveSel(); el.querySelectorAll('.exwk').forEach((g) => { g.querySelectorAll('input[name=lec]').forEach((i) => { i.checked = sel.has(i.value); }); syncWeek(g); });
    avail();
  });
  on(el, 'click', '[data-custom]', async () => {
    const P = await cands(); const pool = sel.size ? P.filter((q) => sel.has(q.lec)) : P.filter((q) => isLec(q) || isCase(q));
    if (!pool.length) return toast('No questions in what you picked from this source');
    const n = Math.max(1, Math.min(+$('#cn', el).value || 30, pool.length));
    const list = spread(pool, n, (q) => q.lec, prefer()); startWith(shuffle(list), `Custom exam · ${n} questions`, $('#untimed', el).checked ? 0 : n * 120, null, null);
  });
  on(el, 'click', '[data-resume]', async () => {
    const a = store.get('exam:active'); const list = await byIds(a.qids);
    startWith(list, a.title, a.left, a.w, a.examName, true, a.parts);
  });
  on(el, 'click', '[data-look]', (e, t) => { store.saveSettings({ hall: t.dataset.look === 'hall' }); el.querySelectorAll('[data-look]').forEach((b2) => b2.setAttribute('aria-pressed', b2 === t)); });
  on(el, 'click', '[data-discard]', () => { store.del('exam:active'); home(); });
  return () => stop?.();
}
