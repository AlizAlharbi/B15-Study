// PBL cases: one page per case with the case in one look, its learning objectives, the full summary (page by page),
// its past questions and your own notes. The text comes from the batch's PBL summary files.
import * as D from '../data.js';
import * as store from '../store.js';
import { html, mount, icon, on, $, fmtDay, localISO, pct, rich } from '../ui.js';
import { block, questions } from './common.js';
import { noteEditor } from './mynotes.js';
import { openViewer } from './viewer.js';
import { preview } from './files.js';

const when = (c) => c.sessions.map((s) => `${s.t} ${fmtDay(s.date, { weekday: 'short', day: 'numeric', month: 'short' })}`).join(' · ');

export async function render(el, params) {
  const [b, qs, cases] = await Promise.all([block(), questions(), D.need('pbl')]);
  const bid = b.block.id; const today = localISO(); const qst = store.qstat(bid);
  const qOf = (c) => qs.filter((q) => q.lec === c.code);
  const fileOf = (c) => (c.file ? D.files().find((f) => f.name === c.file) : null);
  const pblItem = b.block.grading?.groups.flatMap((g) => g.items).find((i) => i.kind === 'pbl');
  const cur = params[0] ? cases.find((c) => String(c.n) === params[0]) : null;
  if (cur) return one(cur);

  const onePagers = D.files().filter((f) => /PBL/i.test(f.cat) && /one[_ ]page/i.test(f.name));
  mount(el, html`<header class="phead"><h1>PBL cases</h1><p class="muted" style="max-width:72ch">Every case of the block with its learning objectives answered, its past questions and your own notes.${pblItem ? html` PBL participation is <b>${pblItem.weight}%</b> of the block grade (each session is marked out of 12), and PBL questions also come in the written exams (block book).` : ''}</p></header>
    <div class="grid wide">${cases.map((c) => { const q = qOf(c); const done = q.filter((x) => qst[x.id]?.a).length; const next = c.sessions.find((s) => s.date >= today);
      return html`<a class="card link pblcard" href="#/pbl/${c.n}"><div class="spread"><span class="pill block">Case ${c.n} · Week ${c.week}</span>${next ? html`<span class="pill warn">${next.date === today ? 'Today' : 'Next: ' + fmtDay(next.date, { weekday: 'short', day: 'numeric', month: 'short' })}</span>` : html`<span class="pill ok">Sessions done</span>`}</div>
        <h3 style="margin:10px 0 4px">${c.title || 'Case ' + c.n}</h3><p class="muted small" style="margin:0 0 10px">${when(c)}</p>
        <div class="row small">${c.objectives.length ? html`<span class="pill">${c.objectives.length} objectives</span>` : html`<span class="pill">Summary not published yet</span>`}${q.length ? html`<span class="pill">${q.length} past questions · ${done} done</span>` : html`<span class="pill">No past questions tagged</span>`}</div></a>`; })}</div>
    ${onePagers.length ? html`<section class="section"><h2>One-page summaries</h2><div class="stack" style="gap:8px;max-width:640px">${onePagers.map((f) => html`<button class="row-btn" data-file="${f.id}"><span class="sres-i">${icon('folder')}</span><span class="sres-t"><b>${f.name.replace(/\.[^.]+$/, '').replace(/_/g, ' ')}</b><small class="muted">${f.pages ? f.pages + ' pages · ' : ''}tap to open</small></span></button>`)}</div></section>` : ''}`);
  on(el, 'click', '[data-file]', (e, t) => { const f = D.files().find((x) => x.id === t.dataset.file); if (f) preview(f); });

  function one(c) {
    const q = qOf(c).sort((x, y) => y.n - x.n); const done = q.filter((x) => qst[x.id]?.a).length; const right = q.filter((x) => qst[x.id]?.a && !qst[x.id].wrongLast).length;
    const f = fileOf(c); const k = cases.indexOf(c);
    const pages = () => c.pages.map((im, i) => ({ src: () => D.imgURL(im), cap: `Case ${c.n} summary · page ${i + 1} of ${c.pages.length}`, alt: `PBL case ${c.n} summary, page ${i + 1}` }));
    const read = (p) => openViewer(pages(), { start: Math.max(0, (p || 1) - 1), title: `PBL ${c.n} summary` });
    mount(el, html`<p><a href="#/pbl">${icon('left')} All PBL cases</a></p>
      <span class="pill block">Case ${c.n} · Week ${c.week}</span>
      <h1 style="margin-top:8px">${c.title || 'Case ' + c.n}</h1><p class="muted">${when(c)}</p>
      <div class="row">${c.pages.length ? html`<button class="btn primary" data-read="1">${icon('book')} Read the full summary</button>` : ''}${q.length ? html`<a class="btn" href="#/practice/${encodeURIComponent(c.code)}">${icon('quiz')} Practise ${q.length} past questions</a>` : ''}${c.hy ? html`<button class="btn" data-read="${c.hy}">${icon('star')} High-yield</button>` : ''}${c.last ? html`<button class="btn" data-read="${c.last}">${icon('flag')} Most important page</button>` : ''}${f ? html`<button class="btn" data-pdf>${icon('dl')} PDF</button>` : ''}</div>
      ${!c.objectives.length ? html`<div class="note section">The summary for this case is not published yet. The session dates are above, and you can already keep your own notes for it below.</div>` : html`
      <div class="grid wide section" style="align-items:start">
        <section class="card"><h2 style="margin-top:0">The case in one look</h2>${c.frame.map((x) => html`<p style="margin:0 0 10px">${x.h ? html`<b>${x.h}:</b> ` : ''}${x.t}</p>`)}</section>
        <section class="card"><h2 style="margin-top:0">Learning objectives</h2><p class="muted small" style="margin-top:0">Tap an objective to open the summary at its answer.</p>
          <div class="stack" style="gap:8px">${c.objectives.map((o) => html`<button class="row-btn" data-read="${o.p}"><span class="lpc" style="flex:none;min-width:22px">${o.n}</span><span class="sres-t"><b>${o.t}</b>${o.more.length ? html`<small class="muted">also: ${o.more.join(' · ')}</small>` : ''}</span><small class="muted" style="flex:none">p. ${o.p}</small></button>`)}</div></section>
      </div>
      <section class="section"><h2>The summary, page by page</h2><div class="thumbs pages">${c.pages.map((im, i) => html`<button class="thumb" data-read="${i + 1}" aria-label="Open page ${i + 1}"><img data-img="${im}" alt="Summary page ${i + 1}"><span>Page ${i + 1}${i + 1 === c.hy ? ' · high-yield' : i + 1 === c.last ? ' · most important' : c.qpage && i + 1 >= c.qpage && i + 1 < c.last ? ' · questions' : ''}</span></button>`)}</div></section>`}
      ${q.length ? html`<section class="section"><div class="spread"><h2 style="margin:0">Past questions <span class="count-pill">${q.length}</span></h2><span class="muted small">${done} answered${done ? ` · ${pct(right, done)}% right` : ''}</span></div>
        <div class="stack" style="margin-top:12px">${q.slice(0, 5).map((x, i) => html`<details class="card"><summary><b>${i + 1}.</b> ${x.stem}</summary><div style="margin-top:10px">${x.ch.map((c2) => html`<div class="${c2[0] === x.key[0] && !x.short ? 'pill ok' : ''}" style="margin:4px 0;${c2[0] === x.key[0] && !x.short ? 'display:block;border-radius:10px;padding:8px 10px' : 'padding:2px 10px'}"><b>${c2[0]}.</b> ${c2[1]}</div>`)}${x.short ? html`<p><b>Answer:</b> ${x.key}</p>` : ''}<p class="small"><b>Why:</b> ${rich(x.why || '—')}</p><p class="muted small">${x.papers.join(' · ')}</p></div></details>`)}</div>
        ${q.length > 5 ? html`<p style="margin-top:12px"><a class="btn sm" href="#/practice/${encodeURIComponent(c.code)}">${icon('quiz')} Practise all ${q.length}</a></p>` : ''}</section>` : html`<section class="section"><div class="note">No past bank questions are tagged to this case yet.</div></section>`}
      <section class="section" id="my"><h2>${icon('note')} My notes for this case</h2><p class="muted small">What your tutor stressed, saved on this device.</p><div id="ne"></div></section>
      <div class="spread section">${k > 0 ? html`<a class="btn" href="#/pbl/${cases[k - 1].n}">${icon('left')} Case ${cases[k - 1].n}</a>` : html`<span></span>`}${k < cases.length - 1 ? html`<a class="btn" href="#/pbl/${cases[k + 1].n}">Case ${cases[k + 1].n} ${icon('right')}</a>` : ''}</div>`);
    D.hydrate(el);
    noteEditor($('#ne', el), bid, c.code, c.title || c.code);
    on(el, 'click', '[data-read]', (e, t) => read(+t.dataset.read));
    on(el, 'click', '[data-pdf]', () => f && preview(f));
  }
}
