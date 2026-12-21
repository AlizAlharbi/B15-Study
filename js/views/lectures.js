import * as D from '../data.js';
import * as store from '../store.js';
import { html, mount, icon, rich, on, localISO, fmtDay, $ } from '../ui.js';
import { block, questions, aiQuestions, topics, tierOf, qFoot, reportMistake, slideImg } from './common.js';
import { noteEditor } from './mynotes.js';
import { preview } from './files.js';
import { lfMount, lfApply, subjectPills, examsOf } from '../lecfilter.js';
import { foldSections, currentWeek } from '../fold.js';

const showPics = () => store.get('ui:lecPics', true) !== false;
export const codesMatch = (bankCode, code) => bankCode.split(' + ').includes(code);

export async function render(el, params, ctx) {
  if (ctx.view === 'lecture' && params[0]) return lecture(el, params[0], params[1]);
  const [b, tps] = await Promise.all([block(), topics()]);
  const today = localISO(); const qst = store.qstat(b.block.id); const qs = await questions(); const ck = store.get(`check:${b.block.id}`, {});
  const byWeek = new Map();
  for (const l of b.lectures.filter((l) => l.date)) (byWeek.get(l.week) || byWeek.set(l.week, []).get(l.week)).push(l);
  const extra = tps.filter((t) => !b.lectures.some((l) => l.date && codesMatch(t.code, l.code)));
  const mset = new Set(D.files().filter((f) => /margins/i.test(f.cat)).flatMap((f) => (f.lec || '').split(',')).filter(Boolean));
  const count = (code) => qs.filter((q) => codesMatch(q.lec, code)).length;
  const done = (code) => qs.filter((q) => codesMatch(q.lec, code) && qst[q.id]?.a).length;
  let query = ''; const now = currentWeek(b);
  function draw() {
    const m = (l) => !query || (l.title + ' ' + l.code + ' ' + (l.who || '')).toLowerCase().includes(query);
    mount($('#list', el), html`${[...byWeek.entries()].map(([w, ls]) => { const f = ls.filter(m); return f.length ? html`<section class="section" data-lfsec data-fold="${w}"><h2>Week ${w}${w === now ? html` <span class="pill info">this week</span>` : ''}</h2><div class="grid wide">${f.map((l) => { const n = count(l.code); return html`<a class="card link" data-lf="${l.code}" href="#/lecture/${encodeURIComponent(l.code)}">
        <div class="spread"><span class="pill block">${l.code}</span><span class="small muted">${fmtDay(l.date)}</span></div>
        <h3 style="margin-top:8px">${l.title}</h3><p class="muted small">${l.who || ''}</p><div class="subjpills">${subjectPills(b, l.code)}</div>
        <div class="row small">${ck[l.code]?.r ? html`<span class="pill info">✓ Revised</span>` : ck[l.code]?.s ? html`<span class="pill ok">✓ Studied</span>` : ''}${l.date > today ? html`<span class="pill">Upcoming</span>` : ''}${l.notes ? html`<span class="pill ok">Study notes</span>` : ''}${mset.has(l.code) ? html`<span class="pill block">Margins</span>` : ''}${n ? html`<span class="pill">${n} Qs · ${done(l.code)} done</span>` : html`<span class="pill">No past Qs</span>`}</div></a>`; })}</div></section>` : ''; })}
      ${extra.filter(m).length ? html`<section class="section" data-lfsec data-fold="x"><h2>PBL, theme sessions & older papers</h2><div class="grid wide">${extra.filter(m).map((t) => html`<a class="card link" data-lf="${t.code}" href="#/practice/${encodeURIComponent(t.code)}"><span class="pill block">${t.code}</span><h3 style="margin-top:8px">${t.title}</h3><span class="pill">${t.n} Qs</span></a>`)}</div></section>` : ''}<p class="muted" data-lfempty hidden>No lecture matches this filter.</p>`);
    const list = $('#list', el); list.classList.toggle('fold-all', !!query); foldSections(list, { key: 'lectures', open: now }); lfApply(list, b);
  }
  mount(el, html`<h1>Lectures & notes</h1><p class="muted">Every ${b.block.short} session by week. Open one for its study notes, your doctor’s notes and its past questions.</p>
    <label class="field" style="max-width:420px"><span class="sr">Search lectures</span><input type="search" id="q" placeholder="Search lecture, code or doctor…"></label> <a class="btn sm" href="#/checklist" style="margin-top:12px">${icon('check')} Lecture checklist</a><div id="lfbar"></div><div id="list"></div>`);
  draw();
  lfMount($('#lfbar', el), b, [...b.lectures.filter((l) => l.date).map((l) => l.code), ...extra.map((t) => t.code)], () => lfApply($('#list', el), b));
  $('#q', el).addEventListener('input', (e) => { query = e.target.value.trim().toLowerCase(); draw(); });
}

async function lecture(el, code, slideNo) {
  const [b, qs, notes, aiq] = await Promise.all([block(), questions(), D.data('notes'), aiQuestions()]);
  const l = b.lectures.find((x) => x.code === code) || { code, title: code };
  const n = notes?.[code]; const bid = b.block.id; const enc = encodeURIComponent(code);
  const lq = qs.filter((q) => codesMatch(q.lec, code)).sort((a, b2) => b2.n - a.n); const aq = aiq.filter((q) => codesMatch(q.lec, code));
  const qst = store.qstat(bid); const qnt = store.qnotes(bid); const did = (list) => list.filter((q) => qst[q.id]?.a).length;
  const events = b.events.filter((e) => e.code === code);
  const ck = store.get(`check:${bid}`, {})[code] || {};
  const margins = D.files().filter((f) => (f.lec || '').split(',').includes(code));
  // the lectures before and after this one, in schedule order
  const order = b.lectures.filter((x) => x.date); const at = order.findIndex((x) => x.code === code); const prev = at > 0 ? order[at - 1] : null; const next = at >= 0 ? order[at + 1] : null;
  const pics = (n?.slides || []).map((s) => ({ s, im: slideImg(code, s.s) })).filter((x) => x.im);
  const act = (href, ic, t, d, main) => html`<a class="lact ${main ? 'prime' : ''}" href="${href}">${icon(ic)}<span><b>${t}</b><small>${d}</small></span></a>`;
  mount(el, html`<div class="spread lnav"><a href="#/lectures">${icon('left')} All lectures</a><span class="row">${prev ? html`<a class="btn ghost sm" href="#/lecture/${encodeURIComponent(prev.code)}" title="${prev.title}">${icon('left')} ${prev.code}</a>` : ''}${next ? html`<a class="btn ghost sm" href="#/lecture/${encodeURIComponent(next.code)}" title="${next.title}">${next.code} ${icon('right')}</a>` : ''}</span></div>
    <span class="pill block">${code}</span>
    <h1 style="margin-top:8px">${l.title}</h1>${(() => { const x = examsOf(b, code); const pills = subjectPills(b, code); return x.size || pills.s ? html`<div class="subjpills" style="margin:-4px 0 10px">${pills}${x.has('mid') ? html`<span class="pill">In the midterm</span>` : ''}${x.has('final') ? html`<span class="pill">In the final</span>` : ''}</div>` : ''; })()}
    <p class="muted">${[l.who, events[0] ? fmtDay(events[0].date, { weekday: 'long', day: 'numeric', month: 'long' }) + ' · ' + events[0].start : ''].filter(Boolean).join(' · ')}</p>
    <div class="lacts">
      ${n ? act(`#/teach/${enc}`, 'present', 'Teach me', `${n.slides.length} slides, step by step`, true) : ''}
      ${lq.length ? act(`#/practice/${enc}`, 'quiz', 'Past questions', `${did(lq)} of ${lq.length} done`, !n) : ''}
      ${aq.length ? act(`#/aiq/${enc}`, 'spark', 'AI questions', `${did(aq)} of ${aq.length} done`) : ''}
      ${n || lq.length ? act(`#/flashcards/${enc}`, 'cards', 'Flashcards', 'Quick recall') : ''}
      ${n || lq.length ? act(`#/highyield/${enc}`, 'star', 'High-yield', 'The last-night view') : ''}
      ${n ? act(`#/mindmap/${enc}`, 'map', 'Mind map', 'All of it at a glance') : ''}
      ${n ? act(`#/listen/${enc}`, 'volume', 'Listen', 'Read aloud to you') : ''}
      ${D.aiUsable() && margins.some((f) => /slides/i.test(f.cat)) ? act(`#/ai/${enc}`, 'spark', 'Ask B15 AI', 'About this lecture') : ''}</div>
    ${margins.length ? html`<div class="note info" style="margin-top:16px;display:flex;gap:10px;align-items:center;flex-wrap:wrap"><span style="flex:1 1 260px"><b>Files for this lecture</b>${margins.some((f) => /margins/i.test(f.cat)) ? html` · the margins version has every past bank question beside its slide, with explanations and high-yield points.` : ''}</span>${margins.sort((x, y) => (/margins/i.test(y.cat) ? 1 : 0) - (/margins/i.test(x.cat) ? 1 : 0)).map((f) => html`<button class="btn ${/margins/i.test(f.cat) ? 'primary' : ''} sm" data-mf="${f.id}">${icon('eye')} ${/margins/i.test(f.cat) ? 'Margins' : /slides/i.test(f.cat) ? 'Original slides' : f.cat}${/\(([^()]+?) (version|part)\)/.test(f.note || '') ? ' · ' + f.note.match(/\(([^()]+?) (version|part)\)/)[1] : ''}</button>`)}</div>` : ''}
    <div class="row" style="margin-top:14px"><span class="small muted">My checklist:</span><button class="tick" data-t="s" aria-pressed="${String(!!ck.s)}">${icon('check')} Studied</button><button class="tick rev" data-t="r" aria-pressed="${String(!!ck.r)}">${icon('check')} Revised</button></div>
    <div class="chips ljump noprint" role="group" aria-label="Jump to a part of this page"><span class="small muted">On this page:</span>${n ? html`<button class="chip" data-jump="notes">Study notes</button>` : ''}${lq.length ? html`<button class="chip" data-jump="pq">Past questions</button>` : ''}<button class="chip" data-jump="tnotes" hidden>Batch notes</button><button class="chip" data-jump="m3d" hidden>3D models</button><button class="chip" data-jump="my">Doctor’s notes</button><button class="chip" data-jump="related" hidden>Related lectures</button></div>

    ${n ? html`<section class="section" id="notes"><div class="spread"><h2 style="margin:0">${icon('book')} Study notes (slide by slide)</h2><span class="row noprint"><button class="btn sm" data-allnotes>Open all</button>${pics.length ? html`<button class="btn sm" data-picson aria-pressed="${showPics()}">${icon('image')} Slide pictures</button>` : ''}</span></div><p class="muted small">From the annotated lecture “${n.source.replace(/_/g, ' ')}” (slides first; tags show anything added from textbooks).</p>
      <div class="stack ${showPics() ? '' : 'nopics'}" id="nlist">${n.slides.map((s) => { const im = slideImg(code, s.s); return html`<details class="card slide-note" id="slide-${s.s}" ${s.s <= 2 || String(s.s) === slideNo ? 'open' : ''}><summary><b>Slide ${s.s} · ${rich(s.t)}</b></summary><div class="snbody"><div class="rich">
        <ul>${s.b.map((x) => html`<li>${rich(x)}</li>`)}</ul>
        ${s.table ? html`<div class="scroll" tabindex="0"><table><thead><tr>${s.table[0].map((c) => html`<th>${rich(c)}</th>`)}</tr></thead><tbody>${s.table[1].map((r) => html`<tr>${r.map((c) => html`<td>${rich(c)}</td>`)}</tr>`)}</tbody></table></div>` : ''}
        ${s.one ? html`<p class="small"><b>In one line:</b> ${rich(s.one)}</p>` : ''}
        ${s.hack ? html`<div class="hack small"><b>Memory hack:</b> ${rich(s.hack)}</div>` : ''}
        ${s.clin ? html`<div class="clin small" style="margin-top:8px"><b>Clinical link:</b> ${rich(s.clin)}</div>` : ''}
        ${s.self.length ? html`<div style="margin-top:8px">${s.self.map(([q, a]) => html`<details class="small"><summary>Self-test: ${rich(q)}</summary><p>${rich(a)}</p></details>`)}</div>` : ''}
        <p style="margin:10px 0 0" class="noprint row"><a class="btn sm ghost" href="#/teach/${enc}/${s.s}">${icon('present')} Teach me from here</a>${D.aiShown() ? html`<a class="btn sm ghost" href="#/ai/${enc}/${encodeURIComponent(`Explain slide ${s.s} (“${String(s.t).replace(/\*\*/g, '')}”) of this lecture simply, as if to a first-year student, in a few short points. Use only what the lecture says.`)}">${icon('spark')} Explain it simply</a>` : ''}</p></div>
        ${im ? html`<button type="button" class="slidepic snpic" data-snpic="${s.s}" aria-label="Open slide ${s.s} full screen"><img data-lazy="${im}" alt="Slide ${s.s}"><span>${icon('zoom')} Slide ${s.s}</span></button>` : ''}
      </div></details>`; })}</div></section>` : html`<section class="section"><div class="note">Slide-by-slide study notes for this lecture are not here yet. ${lq.length ? 'Its past questions and your own notes are below.' : 'They come once its slides are on the site.'}</div></section>`}

    ${lq.length ? html`<section class="section" id="pq"><div class="spread"><h2 style="margin:0">${icon('quiz')} Past questions <span class="count-pill">${lq.length}</span></h2><a class="btn primary sm noprint" href="#/practice/${enc}">${icon('play')} Practise them</a></div><p class="muted small">Most asked first. Tap a question to see its choices and answer.</p>
      <div class="stack">${lq.map((q, i) => { const [t, c] = tierOf(q.n); const st = qst[q.id]; return html`<details class="card"><summary><span class="pill ${c}">${t}</span> ${st?.a ? html`<span class="pill ${st.wrongLast ? 'bad' : 'ok'}">${st.wrongLast ? 'missed last time' : 'got it'}</span>` : ''} <b>${i + 1}.</b> ${q.stem}</summary>
        <div style="margin-top:10px">${q.ch.map((c2) => html`<div class="${c2[0] === q.key[0] ? 'pill ok' : ''}" style="margin:4px 0;${c2[0] === q.key[0] ? 'display:block;border-radius:10px;padding:8px 10px' : 'padding:2px 10px'}"><b>${c2[0]}.</b> ${c2[1]}</div>`)}
        ${q.short ? html`<p><b>Answer:</b> ${q.key}</p>` : ''}<p class="small"><b>Why:</b> ${rich(q.why || '—')}</p>${qnt[q.id] ? html`<div class="mynote small"><b>My note:</b> ${qnt[q.id]}</div>` : ''}<p class="muted small">${q.papers.join(' · ')}</p>${qFoot(q)}</div></details>`; })}</div></section>` : ''}
    <div id="tnotes"></div><div id="m3d"></div>
    <section class="section" id="my"><h2>${icon('note')} Doctor’s notes</h2><p class="muted small">What the doctor stressed in class, saved on this device. Use “Share” to send them to your group, or to the site owner to publish for everyone.</p><div id="ne"></div></section>
    <div id="related"></div>
    ${prev || next ? html`<nav class="lpn section noprint" aria-label="Previous and next lecture">${prev ? html`<a class="card link" href="#/lecture/${encodeURIComponent(prev.code)}"><small class="muted">${icon('left')} Previous</small><b>${prev.code} · ${prev.title}</b></a>` : html`<span></span>`}${next ? html`<a class="card link" href="#/lecture/${encodeURIComponent(next.code)}" style="text-align:end"><small class="muted">Next ${icon('right')}</small><b>${next.code} · ${next.title}</b></a>` : ''}</nav>` : ''}`);
  // slide pictures load only when their note is open
  const loadPics = (d) => { if (!showPics()) return; for (const im of d.querySelectorAll('img[data-lazy]')) { im.dataset.img = im.dataset.lazy; im.removeAttribute('data-lazy'); } D.hydrate(d); };
  for (const d of el.querySelectorAll('.slide-note')) { if (d.open) loadPics(d); d.addEventListener('toggle', () => { if (d.open) loadPics(d); }); }
  on(el, 'click', '[data-snpic]', async (e, t) => {
    const { openViewer } = await import('./viewer.js'); const i = pics.findIndex((x) => String(x.s.s) === t.dataset.snpic);
    openViewer(pics.map((x) => ({ src: () => D.imgURL(x.im), cap: `Slide ${x.s.s} · ${String(x.s.t).replace(/\*\*/g, '')}`, alt: `Slide ${x.s.s} of ${l.title}` })), { title: `${code} ${l.title}`, start: Math.max(0, i) });
  });
  on(el, 'click', '[data-allnotes]', (e, t) => { const o = t.textContent === 'Open all'; for (const d of el.querySelectorAll('.slide-note')) d.open = o; t.textContent = o ? 'Close all' : 'Open all'; });
  on(el, 'click', '[data-picson]', (e, t) => { const o = !showPics(); store.set('ui:lecPics', o); t.setAttribute('aria-pressed', String(o)); el.querySelector('#nlist').classList.toggle('nopics', !o); if (o) for (const d of el.querySelectorAll('.slide-note[open]')) loadPics(d); });
  on(el, 'click', '[data-jump]', (e, t) => el.querySelector('#' + t.dataset.jump)?.scrollIntoView({ block: 'start' }));
  const reveal = (id) => { const c = el.querySelector(`[data-jump="${id}"]`); if (c) c.hidden = false; };
  on(el, 'click', '[data-report]', (e, t) => { const q = lq.find((x) => x.id === t.dataset.report); if (q) reportMistake(q); });
  const ne = $('#ne', el);
  noteEditor(ne, bid, code, l.title);
  // the batch's important notes for this lecture (from the Telegram group), each with its sender
  import('./inotes.js').then(async (m) => {
    const d = await m.noteData(); const mine = await m.notesFor(code); const box = el.querySelector('#tnotes'); if (!d || !mine.length || !box) return;
    mount(box, html`<section class="section"><h2>${icon('pin')} Important notes from the batch <span class="count-pill">${mine.length}</span></h2><p class="muted small">What the doctor said in class, as classmates posted it in the Important Notes group. <a href="#/inotes">All important notes</a></p>
      <div class="tngrid">${mine.map((n) => m.noteCard(d, n, d.qs.filter((q) => q.tn === n.id).length, { compact: false }))}</div></section>`);
    D.hydrate(box); m.bindPics(box, d); reveal('tnotes');
  }).catch(() => {});
  if (slideNo) { const d = el.querySelector(`#slide-${CSS.escape(slideNo)}`); if (d) { d.open = true; setTimeout(() => d.scrollIntoView({ block: 'start' }), 60); } }
  import('../lab3d/specfind.js').then(async (m) => { // the structures of this lecture on the lab models in 3D
    const ps = await m.partsOfLecture(code); const box = el.querySelector('#m3d'); if (!ps.length || !box) return;
    mount(box, html`<section class="section"><h2>${icon('cube')} On the lab models in 3D <span class="count-pill">${ps.length}</span></h2><p class="muted small">The structures of this lecture on the anatomy-lab specimens: tap one to see it in place, turn it and take it apart.</p><div class="chips wrap">${ps.slice(0, 24).map((p) => html`<a class="chip" href="${p.href}">${p.name} <span class="muted small">· ${p.code}</span></a>`)}</div></section>`); reveal('m3d');
  }).catch(() => {});
  import('../crosslinks.js').then(async (m) => {
    const rel = await m.related(code); const box = el.querySelector('#related'); if (!rel.length || !box) return;
    const title = (c) => b.lectures.find((x) => x.code === c)?.title || c;
    mount(box, html`<section class="section"><h2>${icon('route')} Related lectures</h2><p class="muted small">These lectures share key terms with this one, so the exam can link them.</p><div class="stack">${rel.map((r) => html`<div class="card"><a href="#/lecture/${encodeURIComponent(r.code)}"><b>${r.code} · ${title(r.code)}</b></a><div class="small" style="margin-top:6px">${r.shared.slice(0, 6).map((x) => html`<a class="pill" href="#/lecture/${encodeURIComponent(r.code)}/${x.there}" title="Slide ${x.there} there">${x.t}</a> `)}${r.shared.length > 6 ? html`<span class="muted">+${r.shared.length - 6} more</span>` : ''}</div></div>`)}</div></section>`); reveal('related');
  }).catch(() => {});
  on(el, 'click', '[data-mf]', (e, t) => preview(D.files().find((f) => f.id === t.dataset.mf)));
  on(el, 'click', '.tick[data-t]', (e, t) => {
    const m = store.tickLecture(bid, code, t.dataset.t);
    for (const x of el.querySelectorAll('.tick[data-t]')) x.setAttribute('aria-pressed', String(!!m[code][x.dataset.t]));
  });
}
