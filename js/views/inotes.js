// Important notes: what the doctors said in class, as the batch posted it in the Telegram group
// "B11/15 | Important Notes". Each note keeps its sender's words and credit; our checks against the slides are
// shown under it, and a short "In short" line (ours) sits on top. Students tick each note as read (synced map
// `learn`, keys tn:<note id>), go through them one at a time (#/inotes/read), and test themselves (#/inotes/quiz).
import * as D from '../data.js';
import * as store from '../store.js';
import { html, mount, icon, on, $, fmtDay, esc, raw, shuffle, pct, localISO, toTop, toast } from '../ui.js';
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

// ---- read ticks (synced) ----
const rkey = (id) => 'tn:' + id;
export const readMap = (bid) => store.getMap('learn', bid);
export const isRead = (bid, id) => !!readMap(bid)[rkey(id)];
export function setRead(bid, id, yes) { store.setIn('learn', bid, rkey(id), yes ? { at: Date.now() } : null); }

/** Reading order: subject (the group's order), then lecture code, then date. */
const lecKey = (n) => { const m = /^(\d+)\.(\d+)/.exec(n.lec || ''); return m ? +m[1] * 100 + +m[2] : (n.lec ? 9000 : 9500); };
export function ordered(d) {
  const si = (id) => { const i = d.subjects.findIndex((s) => s.id === id); return i < 0 ? 99 : i; };
  return [...d.notes].sort((a, b) => si(a.subj) - si(b.subj) || lecKey(a) - lecKey(b) || String(a.date).localeCompare(String(b.date)));
}

/** Home reminder: a strip with the student's progress, until every note is read or the block ends. */
export async function notesReminder(bid, end) {
  if (end && localISO() > end) return '';
  const d = await noteData(); if (!d) return '';
  const m = readMap(bid); const n = d.notes.length; const r = d.notes.filter((x) => m[rkey(x.id)]).length;
  if (r >= n) return '';
  return html`<a class="card link contstrip tnremind" href="#/inotes/read"><span class="sres-i">${icon('pin')}</span><span class="sres-t"><b>Important notes · ${r} of ${n} read</b><span class="small">Go through every note from the doctors before the final.</span><span class="bar" role="img" aria-label="${pct(r, n)}% read"><i style="width:${pct(r, n)}%"></i></span></span><span class="btn sm primary">${icon('play')} ${r ? 'Continue' : 'Start'}</span></a>`;
}

// the sender's text, escaped; web links become links that open in a new tab
const dirAuto = (t) => raw(esc(t).replace(/https:\/\/[^\s<]+/g, (u) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`).replace(/\n/g, '<br>'));
const subjOf = (d, id) => d.subjects.find((s) => s.id === id) || { t: id, c: '#64748B' };
const TAGC = { exam: 'bad', fix: 'warn', skip: '', extra: 'info' };
const tagPills = (d, n) => n.tags.map((t) => { const g = d.tags.find((x) => x.id === t); return html`<span class="pill tntag ${TAGC[t] ?? 'ok'}" title="${g?.d || ''}">${g?.t || t}</span>`; });
const whereOf = (n) => (n.lec ? `${n.lec} · ${n.lecture || ''}` : (n.lab || '').replace(/^Lab · /, 'Lab · '));

/** The body of a note: the senders' parts, pictures, our check, and the buttons. */
function noteBody(d, n, qn, { compact = false } = {}) {
  const code = n.lec ? n.lec.split(' + ').pop() : null;
  const many = n.parts.reduce((a, p) => a + p.imgs.length, 0) > 8;
  const pics = (p) => html`<div class="tnpics">${p.imgs.map((im, k) => html`<button class="tnpic" data-pic="${n.id}" data-k="${k}" data-part="${n.parts.indexOf(p)}" aria-label="Open picture: ${im.alt}"><img data-img="${im.img}" alt="${im.alt}" loading="lazy"></button>`)}</div>`;
  return html`${n.parts.map((p) => html`<div class="tnpart">
      ${p.text ? html`<div class="tntext" dir="auto">${dirAuto(p.text)}</div>` : ''}
      ${p.imgs.length ? (many && !compact ? html`<details class="tnmore"><summary>${icon('image')} Show the ${p.imgs.length} pictures</summary>${pics(p)}</details>` : pics(p)) : ''}
      <p class="tnby small">${icon('users')} Shared by <b dir="auto">${p.by}</b> · ${fmtDay(n.date, { day: 'numeric', month: 'short' })}</p></div>`)}
    ${n.check.length ? html`<div class="tncheck small"><b>${icon('check')} Checked against the slides</b><ul>${n.check.map((c) => html`<li>${c}</li>`)}</ul></div>` : ''}
    ${(n.slides.length && code) || qn ? html`<div class="row tnacts">${qn ? html`<a class="btn sm primary" href="#/inotes/quiz/n/${n.id}">${icon('quiz')} ${qn} question${qn > 1 ? 's' : ''} from this note</a>` : ''}${code ? n.slides.map((x) => html`<a class="btn sm ghost" href="#/lecture/${encodeURIComponent(code)}/${x}">Slide ${x}</a>`) : ''}</div>` : ''}`;
}

/** One note as a full card. `qn` = number of questions written from it. With `bid`, a read tick is shown. */
export function noteCard(d, n, qn = 0, { compact = false, bid = null } = {}) {
  const s = subjOf(d, n.subj); const read = bid ? isRead(bid, n.id) : false;
  const where = n.lec ? html`<a href="#/lecture/${encodeURIComponent(n.lec.split(' + ')[0])}"><b>${n.lec}</b> · ${n.lecture || ''}</a>` : html`<b>${n.lab || ''}</b>`;
  return html`<article class="card tnote" id="${n.id}" style="--tn:${s.c}">
    <div class="tnhead"><h3><a href="#/inotes/n/${n.id}">${n.title}</a></h3>
      ${bid ? html`<button class="tnck" data-read="${n.id}" aria-pressed="${read}" aria-label="${read ? 'Read. Tap to mark as not read' : 'Mark as read'}" title="${read ? 'Read' : 'Mark as read'}">${icon('check')}</button>` : ''}</div>
    <p class="muted small tnwhere">${where}${n.lecturer ? html` · ${n.lecturer}` : ''}</p>
    <div class="row tntags"><span class="pill tnsubj">${s.t}</span>${tagPills(d, n)}</div>
    ${n.gist ? html`<p class="tngist"><b>In short</b> ${n.gist}</p>` : ''}
    ${noteBody(d, n, qn, { compact })}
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
  const all = ordered(d);
  const readN = () => { const m = readMap(bid); return all.filter((n) => m[rkey(n.id)]).length; };
  const nextUnread = (from = -1) => { const m = readMap(bid); return all.slice(from + 1).find((n) => !m[rkey(n.id)]) || all.find((n) => !m[rkey(n.id)]) || null; };
  let stop = null;
  if (params[0] === 'quiz') return quiz(params.slice(1));
  if (params[0] === 'read') return reader(params[1]);
  const st = { subj: params[0] === 's' ? params[1] : '', tag: params[0] === 't' ? params[1] : '', q: '' };
  const one = params[0] === 'n' ? d.notes.find((n) => n.id === params[1]) : null;
  if (one) return single(one);

  const total = d.qs.length; const done = d.qs.filter((q) => qst[q.id]?.a).length; const right = d.qs.filter((q) => qst[q.id]?.a && !qst[q.id].wrongLast).length;
  const people = new Set(d.notes.flatMap((n) => n.parts.map((p) => p.by)).filter((x) => !/^Anonymous/.test(x)));
  const kinds = [['', 'All'], ['unread', 'Not read yet'], ...d.tags.map((t) => [t.id, t.t])];
  const kindN = (id) => (id === 'unread' ? all.length - readN() : id ? d.notes.filter((n) => n.tags.includes(id)).length : all.length);
  mount(el, html`<header class="phead"><h1>Important notes</h1>
      <p class="muted" style="max-width:70ch">What the doctors said in class, from the batch’s Telegram group <b>B11/15 | Important Notes</b>. Each note starts with a one-line summary; tap it to read the whole note, then tick it.</p></header>
    <section class="card tnprog" aria-label="Your progress">
      <div class="tnprog-t"><b id="tnpn"></b><span class="muted small" id="tnps"></span></div>
      <div class="bar"><i id="tnpb"></i></div>
      <div class="row tnprog-b"><a class="btn primary" id="tnpgo" href="#/inotes/read">${icon('play')} <span></span></a><a class="btn" href="#/inotes/quiz">${icon('quiz')} Test yourself · ${total}</a><a class="btn ghost" href="#/inotes/t/exam">${icon('flag')} Will come in the exam · ${kindN('exam')}</a></div>
      <p class="muted small" style="margin:8px 0 0">${done ? `Questions: ${done} of ${total} answered · ${pct(right, done)}% right.` : 'The questions include the doctor’s in-class quiz on lower limb vessels and nerves; every answer is checked against the slides.'}</p>
    </section>
    <div class="tnfilter section"><input type="search" id="tq" placeholder="Search the notes…" aria-label="Search the notes">
      <div class="chips" role="group" aria-label="Show">${kinds.map(([id, t]) => html`<button class="chip" data-tag="${id}" aria-pressed="${st.tag === id}">${t} <small data-kn="${id}">${kindN(id)}</small></button>`)}</div>
      <div class="chips" role="group" aria-label="Subject"><button class="chip" data-subj="" aria-pressed="${!st.subj}">All subjects</button>${d.subjects.filter((s) => d.notes.some((n) => n.subj === s.id)).map((s) => html`<button class="chip" data-subj="${s.id}" aria-pressed="${st.subj === s.id}" style="--block:${s.c}"><span class="tndot" style="background:${s.c}"></span>${s.t} <small>${d.notes.filter((n) => n.subj === s.id).length}</small></button>`)}</div></div>
    <div id="tl"></div>
    <p class="muted small section">Thank you to everyone who shared: ${[...people].join(' · ')}, and the anonymous contributors. Taken from the group on ${fmtDay(d.taken, { day: 'numeric', month: 'long', year: 'numeric' })}. The “In short” lines and the checks are ours; the notes are the senders’ own words.</p>`);

  function paintProg() {
    const r = readN(); const n = all.length;
    $('#tnpn', el).textContent = r >= n ? `All ${n} notes read` : `${r} of ${n} notes read`;
    $('#tnps', el).textContent = r >= n ? ' · well done. Test yourself next.' : ` · ${n - r} to go`;
    $('#tnpb', el).style.width = pct(r, n) + '%';
    $('#tnpgo span', el).textContent = r >= n ? 'Read them again' : r ? 'Continue reading' : 'Start reading, one at a time';
    const k = el.querySelector('[data-kn="unread"]'); if (k) k.textContent = n - r;
  }
  const row = (n) => { const read = isRead(bid, n.id); const s = subjOf(d, n.subj); return html`<details class="tnrow ${read ? 'is-read' : ''}" id="${n.id}" data-id="${n.id}" style="--tn:${s.c}">
      <summary><button class="tnck" data-read="${n.id}" aria-pressed="${read}" aria-label="${read ? 'Read. Tap to mark as not read' : 'Mark as read'}">${icon('check')}</button>
        <span class="tnrt"><b>${n.title}</b><small class="muted">${whereOf(n)}${n.lecturer ? ` · ${n.lecturer}` : ''}</small>
          ${n.gist ? html`<span class="tngist-s">${n.gist}</span>` : ''}
          <span class="row tntags">${tagPills(d, n)}${n.parts.some((p) => p.imgs.length) ? html`<span class="tnmeta">${icon('image')} ${n.parts.reduce((a, p) => a + p.imgs.length, 0)}</span>` : ''}${qOf(n.id).length ? html`<span class="tnmeta">${icon('quiz')} ${qOf(n.id).length}</span>` : ''}</span></span>
        <span class="tnchev" aria-hidden="true">${icon('right')}</span></summary>
      <div class="tnbody"></div></details>`; };
  function draw() {
    const q = st.q.toLowerCase(); const m = readMap(bid);
    const list = all.filter((n) => (!st.subj || n.subj === st.subj) && (!st.tag || (st.tag === 'unread' ? !m[rkey(n.id)] : n.tags.includes(st.tag)))
      && (!q || [n.title, n.gist, n.lec, n.lecture, n.lab, n.lecturer, ...n.parts.map((p) => p.text + ' ' + p.by + ' ' + p.imgs.map((i) => i.alt).join(' ')), ...n.check].join(' ').toLowerCase().includes(q)));
    const groups = d.subjects.map((s) => [s, list.filter((n) => n.subj === s.id)]).filter(([, l]) => l.length);
    mount($('#tl', el), list.length ? html`${groups.map(([s, l]) => html`<section class="section" data-fold="${s.id}"><h2 style="display:flex;gap:10px;align-items:center"><span class="tndot" style="background:${s.c}"></span>${s.t} <span class="count-pill">${l.filter((n) => m[rkey(n.id)]).length}/${l.length} read</span></h2>
      <div class="tnlist">${l.map(row)}</div></section>`)}`
      : html`<div class="empty"><h3>${st.tag === 'unread' && !q && !st.subj ? 'You have read every note' : 'No note matches'}</h3><p>${st.tag === 'unread' && !q && !st.subj ? 'Well done. Test yourself on them next.' : 'Try another word, or clear the filters.'}</p></div>`);
    $('#tl', el).classList.toggle('fold-all', !!(q || st.subj || st.tag)); foldSections($('#tl', el), { key: 'inotes' });
    paintProg();
  }
  draw(); bindPics(el, d);
  // open a note: fill its body the first time
  el.addEventListener('toggle', (e) => {
    const r = e.target; if (!r.classList?.contains('tnrow') || !r.open) return;
    const body = r.querySelector('.tnbody'); if (body.childElementCount) return;
    const n = d.notes.find((x) => x.id === r.dataset.id); if (!n) return;
    mount(body, html`${noteBody(d, n, qOf(n.id).length)}<div class="row tnfoot"><button class="btn sm primary" data-readnext="${n.id}">${icon('check')} Read · next note</button><a class="btn sm ghost" href="#/inotes/n/${n.id}">Open on its own page</a></div>`);
    D.hydrate(body);
  }, true);
  const tick = (id, yes) => {
    setRead(bid, id, yes);
    for (const c of el.querySelectorAll(`[data-read="${id}"]`)) { c.setAttribute('aria-pressed', String(yes)); c.setAttribute('aria-label', yes ? 'Read. Tap to mark as not read' : 'Mark as read'); }
    el.querySelector(`.tnrow[data-id="${id}"]`)?.classList.toggle('is-read', yes);
    const sec = el.querySelector(`.tnrow[data-id="${id}"]`)?.closest('[data-fold]');
    if (sec) { const p = sec.querySelector('.count-pill'); const rows = [...sec.querySelectorAll('.tnrow')]; if (p) p.textContent = `${rows.filter((x) => x.classList.contains('is-read')).length}/${rows.length} read`; }
    paintProg();
  };
  on(el, 'click', '[data-read]', (e, t) => { e.preventDefault(); e.stopPropagation(); tick(t.dataset.read, t.getAttribute('aria-pressed') !== 'true'); });
  on(el, 'click', '[data-readnext]', (e, t) => {
    const id = t.dataset.readnext; tick(id, true);
    const r = el.querySelector(`.tnrow[data-id="${id}"]`); if (r) r.open = false;
    const rows = [...el.querySelectorAll('.tnrow')]; const i = rows.indexOf(r);
    const nx = rows.slice(i + 1).find((x) => !x.classList.contains('is-read')) || rows[i + 1];
    if (nx) { const sec = nx.closest('[data-fold]'); if (sec?.classList.contains('folded')) sec.querySelector('.foldh')?.click(); nx.open = true; nx.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
    else { r?.scrollIntoView({ block: 'center' }); toast('That was the last note in this list'); }
  });
  on(el, 'click', '[data-subj]', (e, t) => { st.subj = t.dataset.subj; for (const c of el.querySelectorAll('[data-subj]')) c.setAttribute('aria-pressed', String(c === t)); draw(); });
  on(el, 'click', '[data-tag]', (e, t) => { st.tag = t.dataset.tag; for (const c of el.querySelectorAll('[data-tag]')) c.setAttribute('aria-pressed', String(c === t)); draw(); });
  let tmo; $('#tq', el).addEventListener('input', (e) => { clearTimeout(tmo); tmo = setTimeout(() => { st.q = e.target.value.trim(); draw(); }, 200); });
  return undefined;

  /** One note on its own page, with read tick and previous / next. */
  function single(n) {
    const i = all.indexOf(n); const prev = all[i - 1]; const next = all[i + 1];
    mount(el, html`<p><a href="#/inotes">${icon('left')} All important notes</a></p>${noteCard(d, n, qOf(n.id).length, { bid })}
      <div class="row tnpager">${prev ? html`<a class="btn" href="#/inotes/n/${prev.id}">${icon('left')} Previous</a>` : ''}<a class="btn primary" href="#/inotes/read/${n.id}">${icon('play')} Read one at a time from here</a>${next ? html`<a class="btn" href="#/inotes/n/${next.id}">Next ${icon('right')}</a>` : ''}</div>`);
    D.hydrate(el); bindPics(el, d);
    on(el, 'click', '[data-read]', (e, t) => { const yes = t.getAttribute('aria-pressed') !== 'true'; setRead(bid, t.dataset.read, yes); t.setAttribute('aria-pressed', String(yes)); });
  }

  /** Go through the notes one at a time. Starts at the given note, or at the first one not read yet. */
  function reader(startId) {
    let i = Math.max(0, all.findIndex((n) => n.id === startId));
    if (!startId) { const u = nextUnread(); i = u ? all.indexOf(u) : 0; }
    const draw1 = () => {
      const n = all[i]; const r = readN(); const s = subjOf(d, n.subj);
      mount(el, html`<div class="tnreader">
        <div class="spread tnrbar"><a href="#/inotes">${icon('left')} All notes</a><span class="muted small">Note ${i + 1} of ${all.length} · ${s.t}</span></div>
        <div class="bar" role="img" aria-label="${r} of ${all.length} read"><i style="width:${pct(r, all.length)}%"></i></div>
        <p class="muted small" style="margin:6px 0 12px">${r} of ${all.length} read${r >= all.length ? ' · all done' : ''}</p>
        ${noteCard(d, n, qOf(n.id).length, { bid })}
        <div class="qbar tnrnav"><button class="btn" data-prev ${i ? '' : 'disabled'}>${icon('left')} Back</button><button class="btn primary" data-next>${icon('check')} ${i < all.length - 1 ? 'Read · next' : 'Read · finish'}</button><button class="btn ghost" data-skip ${i < all.length - 1 ? '' : 'disabled'} title="Next note without ticking this one">Skip</button></div></div>`);
      D.hydrate(el); toTop();
      if (location.hash !== `#/inotes/read/${n.id}`) history.replaceState(null, '', `#/inotes/read/${n.id}`);
    };
    draw1(); bindPics(el, d);
    on(el, 'click', '[data-read]', (e, t) => { const yes = t.getAttribute('aria-pressed') !== 'true'; setRead(bid, t.dataset.read, yes); draw1(); });
    on(el, 'click', '[data-prev]', () => { if (i > 0) { i--; draw1(); } });
    on(el, 'click', '[data-skip]', () => { if (i < all.length - 1) { i++; draw1(); } });
    on(el, 'click', '[data-next]', () => {
      setRead(bid, all[i].id, true);
      if (i < all.length - 1) { i++; draw1(); return; }
      const u = nextUnread(); if (u) { toast('A few notes are still not ticked: here is the first'); i = all.indexOf(u); draw1(); return; }
      mount(el, html`<div class="empty"><h3>${icon('award')} You have read all ${all.length} important notes</h3><p>Now test yourself on them: ${d.qs.length} questions, each checked against the slides.</p><div class="row" style="justify-content:center"><a class="btn primary" href="#/inotes/quiz">${icon('quiz')} Test yourself</a><a class="btn" href="#/inotes">All notes</a></div></div>`);
    });
  }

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
