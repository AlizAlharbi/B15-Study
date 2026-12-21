// Important notes: what the doctors said in class, as the batch posted it in the Telegram group
// "B11/15 | Important Notes". Each note keeps its sender's words and credit; our checks against the slides are
// shown under it. Questions written from the notes (and the doctor's in-class quiz) run in the usual quiz.
import * as D from '../data.js';
import * as store from '../store.js';
import { html, mount, icon, on, $, fmtDay, esc, raw, shuffle, pct } from '../ui.js';
import { foldSections } from '../fold.js';
import { block } from './common.js';
import { runQuiz } from './quiz.js';
import { openViewer } from './viewer.js';

export async function noteData() { return (await D.data('bnotes').catch(() => null)) || null; }
/** Notes for one lecture code (a combined code like "1.07 + 1.08" counts for both). */
export async function notesFor(code) {
  const d = await noteData(); if (!d) return [];
  return d.notes.filter((n) => n.lec && (n.lec === code || n.lec.split(' + ').includes(code) || code.split(' + ').includes(n.lec)));
}

// the sender's text, escaped; web links become links that open in a new tab
const dirAuto = (t) => raw(esc(t).replace(/https:\/\/[^\s<]+/g, (u) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`).replace(/\n/g, '<br>'));
const subjOf = (d, id) => d.subjects.find((s) => s.id === id) || { t: id, c: '#64748B' };

/** One note as a card. `qn` = number of questions written from it. */
export function noteCard(d, n, qn = 0, { compact = false } = {}) {
  const s = subjOf(d, n.subj); const tag = (id) => d.tags.find((t) => t.id === id);
  const where = n.lec ? html`<a href="#/lecture/${encodeURIComponent(n.lec.split(' + ')[0])}"><b>${n.lec}</b> · ${n.lecture || ''}</a>` : html`<b>${n.lab || ''}</b>`;
  const code = n.lec ? n.lec.split(' + ').pop() : null;
  const many = n.parts.reduce((a, p) => a + p.imgs.length, 0) > 8;
  return html`<article class="card tnote" id="${n.id}" style="--tn:${s.c}">
    <div class="spread" style="align-items:flex-start;gap:8px"><div class="row" style="gap:6px"><span class="pill tnsubj">${s.t}</span>${n.tags.map((t) => html`<span class="pill ${t === 'exam' ? 'bad' : t === 'skip' ? '' : t === 'fix' ? 'warn' : t === 'extra' ? 'info' : 'ok'}" title="${tag(t)?.d || ''}">${tag(t)?.t || t}</span>`)}</div>
      <a class="muted small" href="#/inotes/n/${n.id}" title="Link to this note">${fmtDay(n.date, { day: 'numeric', month: 'short' })}</a></div>
    <h3 style="margin:10px 0 2px">${n.title}</h3>
    <p class="muted small" style="margin:0 0 10px">${where}${n.lecturer ? html` · ${n.lecturer}` : ''}</p>
    ${n.parts.map((p) => html`<div class="tnpart">
      ${p.text ? html`<div class="tntext" dir="auto">${dirAuto(p.text)}</div>` : ''}
      ${p.imgs.length ? (many && !compact ? html`<details class="tnmore"><summary>${icon('image')} Show the ${p.imgs.length} pictures</summary><div class="tnpics">${p.imgs.map((im, k) => html`<button class="tnpic" data-pic="${n.id}" data-k="${k}" data-part="${n.parts.indexOf(p)}" aria-label="Open picture: ${im.alt}"><img data-img="${im.img}" alt="${im.alt}" loading="lazy"></button>`)}</div></details>`
        : html`<div class="tnpics">${p.imgs.map((im, k) => html`<button class="tnpic" data-pic="${n.id}" data-k="${k}" data-part="${n.parts.indexOf(p)}" aria-label="Open picture: ${im.alt}"><img data-img="${im.img}" alt="${im.alt}" loading="lazy"></button>`)}</div>`) : ''}
      <p class="tnby small">${icon('users')} Shared by <b dir="auto">${p.by}</b></p></div>`)}
    ${n.check.length ? html`<div class="tncheck small"><b>${icon('check')} Checked against the slides</b><ul>${n.check.map((c) => html`<li>${c}</li>`)}</ul></div>` : ''}
    ${(n.slides.length && code) || qn ? html`<div class="row" style="margin-top:10px;gap:6px">${qn ? html`<a class="btn sm primary" href="#/inotes/quiz/n/${n.id}">${icon('quiz')} ${qn} question${qn > 1 ? 's' : ''} from this note</a>` : ''}${code ? n.slides.map((x) => html`<a class="btn sm ghost" href="#/lecture/${encodeURIComponent(code)}/${x}">Slide ${x}</a>`) : ''}</div>` : ''}
  </article>`;
}

/** Open a picture of a note full screen, with the other pictures of the same part. */
export function bindPics(el, d) {
  on(el, 'click', '[data-pic]', (e, t) => {
    const n = d.notes.find((x) => x.id === t.dataset.pic); const p = n?.parts[+t.dataset.part]; if (!p) return;
    openViewer(p.imgs.map((im, i) => ({ src: () => D.imgURL(im.img), cap: `${n.title} · picture ${i + 1} of ${p.imgs.length} · shared by ${p.by}`, alt: im.alt })), { start: +t.dataset.k, title: n.title });
  });
}

export async function render(el, params = []) {
  const [b, d] = await Promise.all([block(), noteData()]);
  if (!d) { mount(el, html`<div class="empty"><h3>Important notes are not on this device yet</h3><p>Reload the page to get the newest content.</p></div>`); return; }
  const bid = b.block.id; const qst = store.qstat(bid);
  const qOf = (id) => d.qs.filter((q) => q.tn === id);
  let stop = null;
  if (params[0] === 'quiz') return quiz(params.slice(1));
  const st = { subj: params[0] === 's' ? params[1] : '', tag: params[0] === 't' ? params[1] : '', q: '' };
  const one = params[0] === 'n' ? d.notes.find((n) => n.id === params[1]) : null;
  if (one) {
    mount(el, html`<p><a href="#/inotes">${icon('left')} All important notes</a></p>${noteCard(d, one, qOf(one.id).length)}`);
    D.hydrate(el); bindPics(el, d); return;
  }
  const total = d.qs.length; const done = d.qs.filter((q) => qst[q.id]?.a).length; const right = d.qs.filter((q) => qst[q.id]?.a && !qst[q.id].wrongLast).length;
  const people = new Set(d.notes.flatMap((n) => n.parts.map((p) => p.by)).filter((x) => !/^Anonymous/.test(x)));
  mount(el, html`<header class="phead"><h1>Important notes</h1>
      <p class="muted" style="max-width:74ch">What the doctors said in class, as the batch posted it in the Telegram group <b>B11/15 | Important Notes</b>: ${d.notes.length} notes, sorted by subject. Every note keeps its sender’s own words and name. Where a note differs from the slides, or came from a chatbot, the check under it says so and names the slide.</p></header>
    <div class="grid tnstart">
      <a class="card link" href="#/inotes/quiz" style="--cat:#E11D48"><h3 style="margin:0 0 4px">${icon('quiz')} Test yourself on the notes</h3><p class="muted small" style="margin:0">${total} questions: the doctor’s in-class quiz on lower limb vessels and nerves, and questions written from the notes. Every answer is checked against the slides.</p><p class="small" style="margin:8px 0 0">${done ? `${done} answered · ${pct(right, done)}% right` : 'Not started'}</p></a>
      <a class="card link" href="#/inotes/t/exam" style="--cat:#C2410C"><h3 style="margin:0 0 4px">${icon('flag')} Will come in the exam</h3><p class="muted small" style="margin:0">${d.notes.filter((n) => n.tags.includes('exam')).length} notes where the doctor said it will come, or showed how past questions came.</p></a>
      <a class="card link" href="#/inotes/t/skip" style="--cat:#64748B"><h3 style="margin:0 0 4px">${icon('x')} Skipped or not needed</h3><p class="muted small" style="margin:0">${d.notes.filter((n) => n.tags.includes('skip')).length} notes on what the doctor skipped or deleted.</p></a>
      <a class="card link" href="#/inotes/t/fix" style="--cat:#B45309"><h3 style="margin:0 0 4px">${icon('pen')} Corrections</h3><p class="muted small" style="margin:0">${d.notes.filter((n) => n.tags.includes('fix')).length} mistakes found in slides or lab handouts.</p></a>
    </div>
    <div class="row tnfilter" style="margin:18px 0 8px"><input type="search" id="tq" placeholder="Search the notes…" aria-label="Search the notes" style="max-width:320px"></div>
    <div class="chips" role="group" aria-label="Subject"><button class="chip" data-subj="" aria-pressed="${!st.subj}">All subjects</button>${d.subjects.filter((s) => d.notes.some((n) => n.subj === s.id)).map((s) => html`<button class="chip" data-subj="${s.id}" aria-pressed="${st.subj === s.id}" style="--block:${s.c}">${s.t} <small>${d.notes.filter((n) => n.subj === s.id).length}</small></button>`)}</div>
    <div class="chips" role="group" aria-label="Kind of note" style="margin-top:8px"><button class="chip" data-tag="" aria-pressed="${!st.tag}">Every kind</button>${d.tags.map((t) => html`<button class="chip" data-tag="${t.id}" aria-pressed="${st.tag === t.id}" title="${t.d}">${t.t} <small>${d.notes.filter((n) => n.tags.includes(t.id)).length}</small></button>`)}</div>
    <div id="tl" class="section"></div>
    <p class="muted small section">Thank you to everyone who shared: ${[...people].join(' · ')}, and the anonymous contributors. Taken from the group on ${fmtDay(d.taken, { day: 'numeric', month: 'long', year: 'numeric' })}.</p>`);
  function draw() {
    const q = st.q.toLowerCase();
    const list = d.notes.filter((n) => (!st.subj || n.subj === st.subj) && (!st.tag || n.tags.includes(st.tag))
      && (!q || [n.title, n.lec, n.lecture, n.lab, n.lecturer, ...n.parts.map((p) => p.text + ' ' + p.by + ' ' + p.imgs.map((i) => i.alt).join(' ')), ...n.check].join(' ').toLowerCase().includes(q)));
    const groups = d.subjects.map((s) => [s, list.filter((n) => n.subj === s.id)]).filter(([, l]) => l.length);
    mount($('#tl', el), list.length ? html`${groups.map(([s, l]) => html`<section class="section" data-fold="${s.id}"><h2 style="display:flex;gap:10px;align-items:center"><span class="tndot" style="background:${s.c}"></span>${s.t} <span class="count-pill">${l.length}</span></h2>
      <div class="tngrid">${l.map((n) => noteCard(d, n, qOf(n.id).length))}</div></section>`)}`
      : html`<div class="empty"><h3>No note matches</h3><p>Try another word, or clear the filters.</p></div>`);
    $('#tl', el).classList.toggle('fold-all', !!(q || st.subj || st.tag)); foldSections($('#tl', el), { key: 'inotes' });
    D.hydrate(el);
  }
  draw(); bindPics(el, d);
  on(el, 'click', '[data-subj]', (e, t) => { st.subj = t.dataset.subj; for (const c of el.querySelectorAll('[data-subj]')) c.setAttribute('aria-pressed', String(c === t)); draw(); });
  on(el, 'click', '[data-tag]', (e, t) => { st.tag = t.dataset.tag; for (const c of el.querySelectorAll('[data-tag]')) c.setAttribute('aria-pressed', String(c === t)); draw(); });
  let tmo; $('#tq', el).addEventListener('input', (e) => { clearTimeout(tmo); tmo = setTimeout(() => { st.q = e.target.value.trim(); draw(); }, 200); });

  function quiz(p) {
    // #/inotes/quiz            choose a set
    // #/inotes/quiz/all | in-class | own | s/<subj> | n/<note id>
    const sets = [
      ['all', 'All questions', d.qs],
      ['in-class', 'The doctor’s in-class quiz (4.01)', d.qs.filter((q) => q.tn === 'tn515')],
      ['own', 'Written from the notes', d.qs.filter((q) => q.tn !== 'tn515')],
      ['missed', 'The ones I missed', d.qs.filter((q) => qst[q.id]?.wrongLast)],
    ];
    const start = (qs, title) => {
      if (!qs.length) return;
      const box = document.createElement('div'); el.replaceChildren(box); stop?.();
      stop = runQuiz(box, { bid, qs, mode: 'tutor', title, onExit: () => { stop?.(); stop = null; location.hash = '#/inotes/quiz'; }, onRetry: (w) => start(w, 'Retry missed questions') });
    };
    if (p[0] === 'n') { const n = d.notes.find((x) => x.id === p[1]); return start(qOf(p[1]), `From the note · ${n?.title || ''}`); }
    if (p[0] === 's') { const s = subjOf(d, p[1]); return start(shuffle(d.qs.filter((q) => d.notes.find((n) => n.id === q.tn)?.subj === p[1])), `Important notes · ${s.t}`); }
    const pick = sets.find((s) => s[0] === p[0]);
    if (pick) return start(pick[0] === 'in-class' ? pick[2] : shuffle(pick[2]), `Important notes · ${pick[1]}`);
    const bySubj = d.subjects.map((s) => [s, d.qs.filter((q) => d.notes.find((n) => n.id === q.tn)?.subj === s.id)]).filter(([, l]) => l.length);
    mount(el, html`<p><a href="#/inotes">${icon('left')} All important notes</a></p><h1>Test yourself on the notes</h1>
      <p class="muted" style="max-width:72ch">Tutor mode: you see the answer and why after each question, with the slide it comes from. A wrong answer also goes to My mistakes, so it comes back for review.</p>
      <div class="grid wide section">${sets.map(([id, t, l]) => html`<a class="card link" href="#/inotes/quiz/${id}" ${l.length ? '' : 'aria-disabled="true"'}><h3 style="margin:0 0 4px">${t}</h3><p class="muted small" style="margin:0">${l.length} question${l.length === 1 ? '' : 's'}${id === 'in-class' ? ' · in the order the doctor asked them' : ''}</p></a>`)}</div>
      <section class="section"><h2>By subject</h2><div class="grid wide">${bySubj.map(([s, l]) => html`<a class="card link" href="#/inotes/quiz/s/${s.id}" style="--cat:${s.c}"><h3 style="margin:0 0 4px"><span class="tndot" style="background:${s.c}"></span> ${s.t}</h3><p class="muted small" style="margin:0">${l.length} questions · ${l.filter((q) => qst[q.id]?.a).length} answered</p></a>`)}</div></section>`);
  }
}
