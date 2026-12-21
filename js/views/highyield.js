// High-yield: the "last night" view. Only what earns marks fastest: the questions examiners repeated, the one-line
// point of every slide, the memory hacks, the clinical links, the look-alikes and the key numbers. All of it is
// already in the study notes and the bank; nothing new is written here.
//   #/highyield            lectures ranked by how often they were examined (or by week), with your progress
//   #/highyield/top[/weak] every repeated question of the block, most repeated first (weak = the ones you missed)
//   #/highyield/<code>     one lecture; "Test me" covers the answers and the slide lines
import * as store from '../store.js';
import { html, mount, icon, on, rich, pct } from '../ui.js';
import { block, questions, tierOf, emptyState } from './common.js';
import * as D from '../data.js';
import { codesMatch } from './lectures.js';
import { lfMount, lfMatch, lfOn } from '../lecfilter.js';
import { foldSections, currentWeek } from '../fold.js';

const SKIP = /objectives|outline|what this lecture covers|learning outcomes|references?$|thank|questions\??$/i;
const ansOf = (q) => (q.short ? q.key : `${q.key[0]}. ${(q.ch.find((c) => c[0] === q.key[0]) || [, ''])[1]}`);
const lname = (l) => `${l.code.startsWith('Case') || l.code === 'APP' || l.code.includes('·') ? '' : l.code + ' '}${l.title}`;

export async function render(el, params) {
  const [b, qs, notes, cmp, labs] = await Promise.all([block(), questions(), D.data('notes').catch(() => null), D.data('compare').catch(() => null), D.data('labvalues').catch(() => null)]);
  const bid = b.block.id; const qst = store.qstat(bid);
  const lecs = b.lectures.filter((l) => l.date || qs.some((q) => q.lec === l.code)).map((l) => {
    const lq = qs.filter((q) => q.lec === l.code || codesMatch(q.lec, l.code)); const n = notes?.[l.code] || notes?.[l.code.split(' + ')[0]];
    return { ...l, lq, rep: lq.filter((q) => q.n >= 2), occ: lq.reduce((a, q) => a + q.n, 0), slides: (n?.slides || []).filter((s) => s.s > 1 && !SKIP.test(s.t || '')) };
  }).filter((l) => l.lq.length || l.slides.length);
  // a lecture taught as two codes (e.g. 1.07 + 1.08) has one bank topic: keep the combined entry only
  const combined = new Set(lecs.filter((l) => l.code.includes(' + ')).flatMap((l) => l.code.split(' + ')));
  const isLecture = (l) => !!l.date || l.code.includes(' + ');
  const list = lecs.filter((l) => !(combined.has(l.code) && !l.slides.length)).sort((x, y) => (x.code === 'APP') - (y.code === 'APP') || y.occ - x.occ);
  const lecOf = (q) => list.find((l) => l.lq.includes(q));
  const status = (q) => { const s = qst[q.id]; return !s?.a ? 'new' : s.wrongLast ? 'wrong' : 'right'; };
  const allRep = list.flatMap((l) => l.rep).filter((q, i, a) => a.indexOf(q) === i).sort((x, y) => y.n - x.n);
  const weak = allRep.filter((q) => status(q) === 'wrong');
  let test = !!store.get('ui:hyTest', false);

  if (params[0] === 'top') return top(params[1] === 'weak');
  const cur = params[0] ? list.find((l) => l.code === params[0]) || lecs.find((l) => l.code === params[0]) : null;
  if (cur) return one(cur);

  // ------------------------------------------------------------- the list
  let sort = store.get('ui:hySort', 'exam'); let f = '';
  const max = Math.max(1, ...list.map((l) => l.occ));
  const row = (l, i) => { const done = l.lq.filter((q) => qst[q.id]?.a).length; const right = l.lq.filter((q) => status(q) === 'right').length;
    return html`<a class="hyl" href="#/highyield/${encodeURIComponent(l.code)}"><span class="hyrank">${sort === 'exam' ? i + 1 : l.week ? 'W' + l.week : '·'}</span>
      <span class="hymain"><b>${lname(l)}</b><span class="hyheat" aria-hidden="true"><i style="width:${(100 * l.occ) / max}%"></i></span>
      <small class="muted">${l.rep.length ? `${l.rep.length} repeated` : 'no repeated questions'} · ${l.occ ? `asked ${l.occ}×` : 'not asked yet'}${l.slides.length ? ` · ${l.slides.filter((s) => s.one).length} slide points` : ''}</small></span>
      <span class="hyme">${done ? html`<b class="${pct(right, done) >= 70 ? 'ok' : pct(right, done) >= 40 ? 'warn' : 'bad'}">${pct(right, done)}%</b><small class="muted">${done}/${l.lq.length} done</small>` : html`<small class="muted">${l.lq.length ? `${l.lq.length} Qs` : ''}</small>`}</span></a>`; };
  const draw = () => {
    const m = (l) => (!f || lname(l).toLowerCase().includes(f)) && lfMatch(b, l.code);
    const L = list.filter(m);
    let body;
    if (sort === 'week') { const ws = [...new Set(L.map((l) => l.week || 0))].sort((x, y) => (x || 99) - (y || 99)); body = html`${ws.map((w) => html`<section class="section" data-fold="${w}"><h2>${w ? `Week ${w}` : 'Other'}</h2><div class="hylist">${L.filter((l) => (l.week || 0) === w).sort((x, y) => y.occ - x.occ).map(row)}</div></section>`)}`; }
    else body = html`<div class="hylist">${L.map((l) => row(l, list.indexOf(l)))}</div>`;
    const box = mount(el.querySelector('#hyl'), L.length ? body : html`<p class="muted">Nothing matches.</p>`);
    box.classList.toggle('fold-all', !!f || lfOn()); if (sort === 'week') foldSections(box, { key: 'highyield', open: currentWeek(b) });
  };
  mount(el, html`<header class="phead"><h1>High-yield</h1><p class="muted" style="max-width:72ch">The last-night view: what past exams asked again and again, the one line to remember from every slide, memory hacks, look-alikes and key numbers.</p></header>
    <div class="hyhero section"><div><b>${allRep.length}</b><span>repeated questions</span></div><div><b>${allRep.filter((q) => q.n >= 3).length}</b><span>asked 3 times or more</span></div><div><b>${weak.length}</b><span>you missed</span></div>
      <span class="row"><a class="btn primary" href="#/highyield/top">${icon('bolt')} The repeated questions</a>${weak.length ? html`<a class="btn" href="#/highyield/top/weak">${icon('redo')} The ones I missed</a>` : ''}</span></div>
    <div class="spread section" style="gap:10px;flex-wrap:wrap"><label class="field" style="margin:0;flex:1 1 220px;max-width:380px"><span class="sr">Find a lecture</span><input id="hyf" type="search" placeholder="Find a lecture…" autocomplete="off"></label>
      <div class="seg" role="group" aria-label="Order"><button data-sort="exam" aria-pressed="${sort === 'exam'}">Most examined</button><button data-sort="week" aria-pressed="${sort === 'week'}">By week</button></div></div>
    <div id="lfbar"></div><div id="hyl" class="section"></div>`);
  lfMount(el.querySelector('#lfbar'), b, list.map((l) => l.code), () => draw());
  draw();
  on(el, 'input', '#hyf', (e) => { f = e.target.value.trim().toLowerCase(); draw(); });
  on(el, 'click', '[data-sort]', (e, t) => { sort = t.dataset.sort; store.set('ui:hySort', sort); for (const x of el.querySelectorAll('[data-sort]')) x.setAttribute('aria-pressed', String(x === t)); draw(); });
  return;

  // ------------------------------------------------------------- a question card (cover the answer in Test me)
  function qcard(q, withLec) {
    const l = withLec ? lecOf(q) : null; const st = status(q);
    return html`<div class="card hy-q ${test ? 'cover' : ''}" data-q="${q.id}"><div class="spread" style="align-items:flex-start;gap:12px"><span>${l ? html`<a class="src" href="#/highyield/${encodeURIComponent(l.code)}">${l.code}</a> ` : ''}${q.stem}</span><span class="row" style="flex:none;gap:6px">${st !== 'new' ? html`<span class="hydot ${st}" title="${st === 'right' ? 'You got it right last time' : 'You missed it last time'}"></span>` : ''}<span class="pill ${tierOf(q.n)[1]}">${tierOf(q.n)[0]}</span></span></div>
      <button class="hyans" data-reveal ${test ? '' : 'tabindex="-1"'}><b>${ansOf(q)}</b>${q.why ? html`<span class="small muted">${rich(q.why)}</span>` : ''}</button></div>`;
  }
  function modeBar() {
    return html`<div class="seg noprint" role="group" aria-label="Mode"><button data-mode="0" aria-pressed="${!test}">${icon('book')} Read</button><button data-mode="1" aria-pressed="${test}">${icon('eye')} Test me</button></div>`;
  }
  function bindMode(redraw) {
    on(el, 'click', '[data-mode]', (e, t) => { test = t.dataset.mode === '1'; store.set('ui:hyTest', test); redraw(); });
    on(el, 'click', '[data-reveal]', (e, t) => { if (test) t.closest('.cover')?.classList.toggle('shown'); });
    on(el, 'click', '[data-print]', () => window.print());
  }

  // ------------------------------------------------------------- every repeated question
  function top(onlyWeak) {
    let tier = 0; let shown = 30;
    const draw2 = () => {
      const base = onlyWeak ? weak : allRep; const L = base.filter((q) => !tier || (tier === 4 ? q.n >= 4 : q.n === tier));
      mount(el, html`<p class="noprint"><a href="#/highyield">${icon('left')} High-yield</a></p>
        <header class="phead"><h1>${onlyWeak ? 'Repeated questions you missed' : 'The repeated questions'}</h1><p class="muted">${onlyWeak ? 'Questions asked in more than one exam that you got wrong last time.' : 'Every question asked in more than one past exam, the most repeated first.'} Use “Test me” to hide the answers.</p></header>
        <div class="spread section" style="gap:10px">${modeBar()}<div class="chips" role="group" aria-label="How often">${[[0, 'All'], [4, '×4 or more'], [3, '×3'], [2, '×2']].map(([k, t]) => html`<button class="chip" data-tier="${k}" aria-pressed="${tier === k}">${t} <small>${k ? base.filter((q) => (k === 4 ? q.n >= 4 : q.n === k)).length : base.length}</small></button>`)}</div></div>
        <div class="stack section" style="gap:8px">${L.slice(0, shown).map((q) => qcard(q, true))}</div>
        ${L.length > shown ? html`<p class="section"><button class="btn" data-moreq>Show more (${L.length - shown} left)</button></p>` : ''}
        ${!L.length ? emptyState('Nothing here', onlyWeak ? 'You have not missed any repeated question. Well done.' : 'No questions in this group.') : ''}`);
    };
    draw2(); bindMode(draw2);
    on(el, 'click', '[data-tier]', (e, t) => { tier = +t.dataset.tier; shown = 30; draw2(); });
    on(el, 'click', '[data-moreq]', () => { shown += 30; draw2(); });
  }

  // ------------------------------------------------------------- one lecture
  function one(l) {
    const k = list.indexOf(l); const rep = [...l.rep].sort((x, y) => y.n - x.n); const once = l.lq.filter((q) => q.n < 2);
    const ones = l.slides.filter((s) => s.one); const hacks = l.slides.filter((s) => s.hack); const clin = l.slides.filter((s) => s.clin);
    const codes = l.code.split(' + ').map((c) => c.trim());
    const looks = (cmp?.items || []).filter((x) => codes.includes(x.lec));
    const nums = (labs || []).filter((x) => x.refs?.some((r) => codes.includes(r.lec)));
    const done = l.lq.filter((q) => qst[q.id]?.a).length; const right = l.lq.filter((q) => status(q) === 'right').length;
    const isLec = isLecture(l); const c0 = encodeURIComponent(codes[0]);
    const secs = [rep.length && ['rep', 'Asked more than once', rep.length], ones.length && ['ones', 'One line per slide', ones.length], looks.length && ['looks', 'Tell them apart', looks.length], nums.length && ['nums', 'Key numbers', nums.length], hacks.length && ['hacks', 'Memory hacks', hacks.length], clin.length && ['clin', 'Clinical links', clin.length], once.length && ['once', 'Asked once', once.length]].filter(Boolean);
    const draw3 = () => {
      mount(el, html`<p class="noprint"><a href="#/highyield">${icon('left')} All lectures</a></p>
        <span class="pill block">High-yield${k >= 0 ? ` · no. ${k + 1} most examined` : ''}</span>
        <h1 style="margin-top:8px">${lname(l)}</h1>
        <p class="muted">${l.occ ? `Asked ${l.occ} times in past exams (${l.lq.length} different questions)` : 'Not asked in past exams yet'}${done ? ` · you answered ${done}, ${pct(right, done)}% right` : ''}</p>
        <div class="row noprint">${l.lq.length ? html`<a class="btn primary" href="#/practice/${encodeURIComponent(l.code)}">${icon('quiz')} Practise its ${l.lq.length} questions</a>` : ''}${isLec ? html`<a class="btn" href="#/teach/${c0}">${icon('play')} Teach me</a><a class="btn" href="#/lecture/${c0}">${icon('book')} Full lecture</a><a class="btn" href="#/flashcards/${c0}">${icon('cards')} Flashcards</a>` : ''}<button class="btn ghost" data-print>${icon('dl')} Print</button></div>
        <div class="hybar section noprint">${modeBar()}<nav class="chips" aria-label="Sections">${secs.map(([id, t, n]) => html`<a class="chip" href="#hy-${id}" data-go="${id}">${t} <small>${n}</small></a>`)}</nav></div>
        ${rep.length ? html`<section class="section" id="hy-rep"><h2>Asked more than once <span class="count-pill">${rep.length}</span></h2><p class="muted small" style="margin-top:0">If you only have ten minutes, know these.</p>
          <div class="stack" style="gap:8px">${rep.map((q) => qcard(q))}</div></section>` : ''}
        ${ones.length ? html`<section class="section" id="hy-ones"><h2>One line per slide <span class="count-pill">${ones.length}</span></h2>${test ? html`<p class="small muted" style="margin-top:0">Say the line for each slide, then tap to check.</p>` : ''}
          <div class="card"><ol class="hy-ones">${ones.map((s) => html`<li class="${test ? 'cover' : ''}"><a class="muted small" href="#/lecture/${c0}/${s.s}">Slide ${s.s} · ${rich(s.t)}</a><button class="hyans" data-reveal ${test ? '' : 'tabindex="-1"'}>${rich(s.one)}</button></li>`)}</ol></div></section>` : isLec ? html`<section class="section"><div class="note">The slide notes for this lecture are not published yet, so only its questions are here.</div></section>` : ''}
        ${looks.length ? html`<section class="section" id="hy-looks"><h2>Tell them apart <span class="count-pill">${looks.length}</span></h2><div class="grid wide" style="gap:10px">${looks.map((x) => html`<a class="card link" href="#/compare/${x.id}"><b>${x.t}</b><br><span class="small muted">Slide ${x.s} · side by side, then a quiz</span></a>`)}</div></section>` : ''}
        ${nums.length ? html`<section class="section" id="hy-nums"><h2>Key numbers <span class="count-pill">${nums.length}</span></h2><div class="card"><dl class="hynums">${nums.map((x) => html`<div class="${test ? 'cover' : ''}"><dt>${x.name}</dt><dd><button class="hyans" data-reveal ${test ? '' : 'tabindex="-1"'}>${x.v}</button></dd></div>`)}</dl></div></section>` : ''}
        ${hacks.length ? html`<section class="section" id="hy-hacks"><h2>Memory hacks <span class="count-pill">${hacks.length}</span></h2><div class="stack" style="gap:8px">${hacks.map((s) => html`<div class="hack"><span class="muted small">Slide ${s.s} · ${rich(s.t)}</span><br>${rich(s.hack)}</div>`)}</div></section>` : ''}
        ${clin.length ? html`<section class="section" id="hy-clin"><h2>Clinical links <span class="count-pill">${clin.length}</span></h2><div class="stack" style="gap:8px">${clin.map((s) => html`<div class="clin"><span class="muted small">Slide ${s.s} · ${rich(s.t)}</span><br>${rich(s.clin)}</div>`)}</div></section>` : ''}
        ${once.length ? html`<section class="section" id="hy-once"><details class="card" ${test ? 'open' : ''}><summary><b>Asked once</b> <span class="count-pill">${once.length}</span></summary><div class="stack" style="gap:8px;margin-top:12px">${once.map((q) => qcard(q))}</div></details></section>` : ''}
        ${!l.lq.length && !ones.length ? emptyState('Nothing here yet', 'This lecture has no past questions and no published notes yet.') : ''}
        <div class="spread section noprint">${k > 0 ? html`<a class="btn" href="#/highyield/${encodeURIComponent(list[k - 1].code)}">${icon('left')} ${list[k - 1].code}</a>` : html`<span></span>`}${k >= 0 && k < list.length - 1 ? html`<a class="btn" href="#/highyield/${encodeURIComponent(list[k + 1].code)}">${list[k + 1].code} ${icon('right')}</a>` : ''}</div>`);
    };
    draw3(); bindMode(draw3);
    on(el, 'click', '[data-go]', (e, t) => { e.preventDefault(); el.querySelector('#hy-' + t.dataset.go)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  }
}
