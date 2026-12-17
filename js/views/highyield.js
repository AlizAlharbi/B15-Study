// High-yield: the "last night" view of a lecture. Only what earns marks fastest: the questions examiners repeated,
// the one-line point of every slide, the memory hacks and the clinical links. All of it is already in the study notes
// and the bank; nothing new is written here.
import * as store from '../store.js';
import { html, mount, icon, on, rich, pct } from '../ui.js';
import { block, questions, tierOf, emptyState } from './common.js';
import * as D from '../data.js';
import { codesMatch } from './lectures.js';

const SKIP = /objectives|outline|what this lecture covers|learning outcomes|references?$|thank|questions\??$/i;

export async function render(el, params) {
  const [b, qs, notes] = await Promise.all([block(), questions(), D.data('notes').catch(() => null)]);
  const bid = b.block.id; const qst = store.qstat(bid);
  const lecs = b.lectures.filter((l) => l.date || qs.some((q) => q.lec === l.code)).map((l) => {
    const lq = qs.filter((q) => q.lec === l.code || codesMatch(q.lec, l.code)); const n = notes?.[l.code] || notes?.[l.code.split(' + ')[0]];
    return { ...l, lq, rep: lq.filter((q) => q.n >= 2), occ: lq.reduce((a, q) => a + q.n, 0), slides: (n?.slides || []).filter((s) => s.s > 1 && !SKIP.test(s.t || '')) };
  }).filter((l) => l.lq.length || l.slides.length);
  // a lecture taught as two codes (e.g. 1.07 + 1.08) has one bank topic: keep the combined entry only
  const combined = new Set(lecs.filter((l) => l.code.includes(' + ')).flatMap((l) => l.code.split(' + ')));
  const isLecture = (l) => !!l.date || l.code.includes(' + ');
  // real lectures and cases first; the pile of older papers has no single topic, so it goes last
  const list = lecs.filter((l) => !(combined.has(l.code) && !l.slides.length)).sort((x, y) => (x.code === 'APP') - (y.code === 'APP') || y.occ - x.occ);
  const cur = params[0] ? list.find((l) => l.code === params[0]) || lecs.find((l) => l.code === params[0]) : null;
  if (cur) return one(cur);

  mount(el, html`<header class="phead"><h1>High-yield</h1><p class="muted" style="max-width:72ch">The last-night view of each lecture: the questions that were repeated in past exams, the one-line point of every slide and the memory hacks. Most examined lectures first.</p></header>
    <div class="stack" style="gap:8px;max-width:860px">${list.map((l, i) => html`<a class="lp hy-row" href="#/highyield/${encodeURIComponent(l.code)}"><span class="lpc">${i + 1}</span><span class="lpt"><b>${l.code.startsWith('Case') || l.code === 'APP' || l.code.includes('·') ? '' : l.code + ' '}${l.title}</b><small class="muted">${l.rep.length ? `${l.rep.length} repeated ${l.rep.length === 1 ? 'question' : 'questions'}` : 'no repeated questions'}${l.slides.length ? ` · ${l.slides.filter((s) => s.one).length} slide points` : isLecture(l) ? ' · slide notes not added yet' : ''}</small></span><span class="lpn">${l.occ ? `asked ${l.occ}×` : 'not asked yet'}</span></a>`)}</div>`);

  function one(l) {
    const k = list.indexOf(l); const rep = [...l.rep].sort((x, y) => y.n - x.n); const once = l.lq.filter((q) => q.n < 2);
    const ones = l.slides.filter((s) => s.one); const hacks = l.slides.filter((s) => s.hack); const clin = l.slides.filter((s) => s.clin);
    const done = l.lq.filter((q) => qst[q.id]?.a).length; const right = l.lq.filter((q) => qst[q.id]?.a && !qst[q.id].wrongLast).length;
    const isLec = isLecture(l);
    const ansOf = (q) => (q.short ? q.key : `${q.key[0]}. ${(q.ch.find((c) => c[0] === q.key[0]) || [, ''])[1]}`);
    mount(el, html`<p class="noprint"><a href="#/highyield">${icon('left')} All lectures</a></p>
      <span class="pill block">High-yield${k >= 0 ? ` · no. ${k + 1} most examined` : ''}</span>
      <h1 style="margin-top:8px">${l.code.startsWith('Case') || l.code.includes('·') || l.code === 'APP' ? '' : l.code + ' '}${l.title}</h1>
      <p class="muted">${l.occ ? `Asked ${l.occ} times in past exams (${l.lq.length} different questions)` : 'Not asked in past exams yet'}${done ? ` · you answered ${done}, ${pct(right, done)}% right` : ''}</p>
      <div class="row noprint">${l.lq.length ? html`<a class="btn primary" href="#/practice/${encodeURIComponent(l.code)}">${icon('quiz')} Practise its ${l.lq.length} questions</a>` : ''}${isLec ? html`<a class="btn" href="#/lecture/${encodeURIComponent(l.code.split(' + ')[0])}">${icon('book')} Full lecture page</a><a class="btn" href="#/flashcards/${encodeURIComponent(l.code.split(' + ')[0])}">${icon('cards')} Flashcards</a>` : ''}<button class="btn" data-print>${icon('dl')} Print or save as PDF</button></div>
      ${rep.length ? html`<section class="section"><h2>Asked more than once <span class="count-pill">${rep.length}</span></h2><p class="muted small" style="margin-top:0">If you only have ten minutes, know these.</p>
        <div class="stack" style="gap:8px">${rep.map((q) => html`<div class="card hy-q"><div class="spread" style="align-items:flex-start;gap:12px"><span>${q.stem}</span><span class="pill ${tierOf(q.n)[1]}" style="flex:none">${tierOf(q.n)[0]}</span></div><p style="margin:8px 0 0"><b>${ansOf(q)}</b></p>${q.why ? html`<p class="small muted" style="margin:4px 0 0">${q.why}</p>` : ''}</div>`)}</div></section>` : ''}
      ${ones.length ? html`<section class="section"><h2>One line per slide <span class="count-pill">${ones.length}</span></h2>
        <div class="card"><ol class="hy-ones">${ones.map((s) => html`<li><span class="muted small">Slide ${s.s} · ${rich(s.t)}</span><br>${rich(s.one)}</li>`)}</ol></div></section>` : isLec ? html`<section class="section"><div class="note">The slide notes for this lecture are not published yet, so only its questions are here.</div></section>` : ''}
      ${hacks.length ? html`<section class="section"><h2>Memory hacks <span class="count-pill">${hacks.length}</span></h2><div class="stack" style="gap:8px">${hacks.map((s) => html`<div class="hack"><span class="muted small">Slide ${s.s}</span><br>${rich(s.hack)}</div>`)}</div></section>` : ''}
      ${clin.length ? html`<section class="section"><h2>Clinical links <span class="count-pill">${clin.length}</span></h2><div class="stack" style="gap:8px">${clin.map((s) => html`<div class="clin"><span class="muted small">Slide ${s.s}</span><br>${rich(s.clin)}</div>`)}</div></section>` : ''}
      ${once.length ? html`<section class="section"><details class="card"><summary><b>Asked once</b> <span class="count-pill">${once.length}</span></summary><div class="stack" style="gap:10px;margin-top:12px">${once.map((q) => html`<div><span>${q.stem}</span><br><b>${ansOf(q)}</b></div>`)}</div></details></section>` : ''}
      ${!l.lq.length && !ones.length ? emptyState('Nothing here yet', 'This lecture has no past questions and no published notes yet.') : ''}
      <div class="spread section noprint">${k > 0 ? html`<a class="btn" href="#/highyield/${encodeURIComponent(list[k - 1].code)}">${icon('left')} ${list[k - 1].code}</a>` : html`<span></span>`}${k >= 0 && k < list.length - 1 ? html`<a class="btn" href="#/highyield/${encodeURIComponent(list[k + 1].code)}">${list[k + 1].code} ${icon('right')}</a>` : ''}</div>`);
    on(el, 'click', '[data-print]', () => window.print());
  }
}
