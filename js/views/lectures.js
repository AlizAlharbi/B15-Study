import * as D from '../data.js';
import * as store from '../store.js';
import { html, mount, icon, rich, on, localISO, fmtDay, $ } from '../ui.js';
import { block, questions, topics, tierOf, qFoot, reportMistake } from './common.js';
import { noteEditor } from './mynotes.js';
import { preview } from './files.js';
import { lfMount, lfApply, subjectPills, examsOf } from '../lecfilter.js';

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
  let query = '';
  function draw() {
    const m = (l) => !query || (l.title + ' ' + l.code + ' ' + (l.who || '')).toLowerCase().includes(query);
    mount($('#list', el), html`${[...byWeek.entries()].map(([w, ls]) => { const f = ls.filter(m); return f.length ? html`<section class="section" data-lfsec><h2>Week ${w}</h2><div class="grid wide">${f.map((l) => { const n = count(l.code); return html`<a class="card link" data-lf="${l.code}" href="#/lecture/${encodeURIComponent(l.code)}">
        <div class="spread"><span class="pill block">${l.code}</span><span class="small muted">${fmtDay(l.date)}</span></div>
        <h3 style="margin-top:8px">${l.title}</h3><p class="muted small">${l.who || ''}</p><div class="subjpills">${subjectPills(b, l.code)}</div>
        <div class="row small">${ck[l.code]?.r ? html`<span class="pill info">✓ Revised</span>` : ck[l.code]?.s ? html`<span class="pill ok">✓ Studied</span>` : ''}${l.date > today ? html`<span class="pill">Upcoming</span>` : ''}${l.notes ? html`<span class="pill ok">Study notes</span>` : ''}${mset.has(l.code) ? html`<span class="pill block">Margins</span>` : ''}${n ? html`<span class="pill">${n} Qs · ${done(l.code)} done</span>` : html`<span class="pill">No past Qs</span>`}</div></a>`; })}</div></section>` : ''; })}
      ${extra.filter(m).length ? html`<section class="section" data-lfsec><h2>PBL, theme sessions & older papers</h2><div class="grid wide">${extra.filter(m).map((t) => html`<a class="card link" data-lf="${t.code}" href="#/practice/${encodeURIComponent(t.code)}"><span class="pill block">${t.code}</span><h3 style="margin-top:8px">${t.title}</h3><span class="pill">${t.n} Qs</span></a>`)}</div></section>` : ''}<p class="muted" data-lfempty hidden>No lecture matches this filter.</p>`);
    lfApply($('#list', el), b);
  }
  mount(el, html`<h1>Lectures & notes</h1><p class="muted">Every ${b.block.short} session by week. Open one for its study notes, your doctor’s notes and its past questions.</p>
    <label class="field" style="max-width:420px"><span class="sr">Search lectures</span><input type="search" id="q" placeholder="Search lecture, code or doctor…"></label> <a class="btn sm" href="#/checklist" style="margin-top:12px">${icon('check')} Lecture checklist</a><div id="lfbar"></div><div id="list"></div>`);
  draw();
  lfMount($('#lfbar', el), b, [...b.lectures.filter((l) => l.date).map((l) => l.code), ...extra.map((t) => t.code)], () => lfApply($('#list', el), b));
  $('#q', el).addEventListener('input', (e) => { query = e.target.value.trim().toLowerCase(); draw(); });
}

async function lecture(el, code, slideNo) {
  const [b, qs, notes] = await Promise.all([block(), questions(), D.data('notes')]);
  const l = b.lectures.find((x) => x.code === code) || { code, title: code };
  const n = notes?.[code];
  const lq = qs.filter((q) => codesMatch(q.lec, code)).sort((a, b2) => b2.n - a.n);
  const qst = store.qstat(b.block.id); const qnt = store.qnotes(b.block.id);
  const events = b.events.filter((e) => e.code === code);
  const ckKey = `check:${b.block.id}`; const ck = store.get(ckKey, {})[code] || {};
  const margins = D.files().filter((f) => (f.lec || '').split(',').includes(code));
  mount(el, html`<p><a href="#/lectures">${icon('left')} All lectures</a></p>
    <span class="pill block">${code}</span>
    <h1 style="margin-top:8px">${l.title}</h1>${(() => { const x = examsOf(b, code); const pills = subjectPills(b, code); return x.size || pills.s ? html`<div class="subjpills" style="margin:-4px 0 10px">${pills}${x.has('mid') ? html`<span class="pill">In the midterm</span>` : ''}${x.has('final') ? html`<span class="pill">In the final</span>` : ''}</div>` : ''; })()}
    <p class="muted">${[l.who, events[0] ? fmtDay(events[0].date, { weekday: 'long', day: 'numeric', month: 'long' }) + ' · ' + events[0].start : ''].filter(Boolean).join(' · ')}</p>
    <div class="row"><a class="btn primary" href="#/practice/${encodeURIComponent(code)}" ${lq.length ? '' : 'aria-disabled="true"'}>${icon('quiz')} Practise ${lq.length} past questions</a><a class="btn" href="#/flashcards/${encodeURIComponent(code)}">${icon('cards')} Flashcards</a><a class="btn" href="#/highyield/${encodeURIComponent(code)}">${icon('star')} High-yield</a><a class="btn" href="#my">${icon('note')} My doctor’s notes</a>${D.aiUsable() && margins.some((f) => /slides/i.test(f.cat)) ? html`<a class="btn" href="#/ai/${encodeURIComponent(code)}">${icon('spark')} Ask B15 AI</a>` : ''}</div>
    ${margins.length ? html`<div class="note info" style="margin-top:16px;display:flex;gap:10px;align-items:center;flex-wrap:wrap"><span style="flex:1 1 260px"><b>Files for this lecture</b>${margins.some((f) => /margins/i.test(f.cat)) ? html` · the margins version has every past bank question beside its slide, with explanations and high-yield points.` : ''}</span>${margins.sort((x, y) => (/margins/i.test(y.cat) ? 1 : 0) - (/margins/i.test(x.cat) ? 1 : 0)).map((f) => html`<button class="btn ${/margins/i.test(f.cat) ? 'primary' : ''} sm" data-mf="${f.id}">${icon('eye')} ${/margins/i.test(f.cat) ? 'Margins' : /slides/i.test(f.cat) ? 'Original slides' : f.cat}${/\(([^()]+?) (version|part)\)/.test(f.note || '') ? ' · ' + f.note.match(/\(([^()]+?) (version|part)\)/)[1] : ''}</button>`)}</div>` : ''}
    <div class="row" style="margin-top:14px"><span class="small muted">My checklist:</span><button class="tick" data-t="s" aria-pressed="${String(!!ck.s)}">${icon('check')} Studied</button><button class="tick rev" data-t="r" aria-pressed="${String(!!ck.r)}">${icon('check')} Revised</button></div>

    ${n ? html`<div class="row" style="margin-top:12px"><a class="btn sm" href="#/mindmap/${encodeURIComponent(code)}">${icon('map')} Mind map</a><a class="btn sm" href="#/listen/${encodeURIComponent(code)}">${icon('volume')} Listen</a></div>` : ''}<div id="m3d"></div><div id="related"></div><div id="tnotes"></div>
    <section class="section" id="my"><h2>${icon('note')} Doctor’s notes</h2><p class="muted small">What the doctor stressed in class — saved on this device. Use “Share” to send them to your group, or to the site owner to publish for everyone.</p><div id="ne"></div></section>

    ${n ? html`<section class="section"><h2>${icon('book')} Study notes (slide by slide)</h2><p class="muted small">From the annotated lecture “${n.source.replace(/_/g, ' ')}” (slides first; tags show anything added from textbooks).</p>
      <div class="stack">${n.slides.map((s) => html`<details class="card slide-note" id="slide-${s.s}" ${s.s <= 2 || String(s.s) === slideNo ? 'open' : ''}><summary><b>Slide ${s.s} · ${rich(s.t)}</b></summary><div class="rich" style="margin-top:10px">
        <ul>${s.b.map((x) => html`<li>${rich(x)}</li>`)}</ul>
        ${s.table ? html`<div class="scroll"><table><thead><tr>${s.table[0].map((c) => html`<th>${rich(c)}</th>`)}</tr></thead><tbody>${s.table[1].map((r) => html`<tr>${r.map((c) => html`<td>${rich(c)}</td>`)}</tr>`)}</tbody></table></div>` : ''}
        ${s.one ? html`<p class="small"><b>In one line:</b> ${rich(s.one)}</p>` : ''}
        ${s.hack ? html`<div class="hack small"><b>Memory hack:</b> ${rich(s.hack)}</div>` : ''}
        ${s.clin ? html`<div class="clin small" style="margin-top:8px"><b>Clinical link:</b> ${rich(s.clin)}</div>` : ''}
        ${s.self.length ? html`<div style="margin-top:8px">${s.self.map(([q, a]) => html`<details class="small"><summary>Self-test: ${rich(q)}</summary><p>${rich(a)}</p></details>`)}</div>` : ''}
        <p style="margin:10px 0 0" class="noprint"><a class="btn sm ghost" href="#/ai/${encodeURIComponent(code)}/${encodeURIComponent(`Explain slide ${s.s} (“${String(s.t).replace(/\*\*/g, '')}”) of this lecture simply, as if to a first-year student, in a few short points. Use only what the lecture says.`)}">${icon('spark')} Explain it simply</a></p>
      </div></details>`)}</div></section>` : html`<section class="section"><div class="note">Slide-by-slide study notes for this lecture aren’t published yet. Its past questions and your own notes are below.</div></section>`}

    <section class="section"><h2>${icon('quiz')} Past questions (${lq.length})</h2>
      ${lq.length ? html`<div class="stack">${lq.map((q, i) => { const [t, c] = tierOf(q.n); const st = qst[q.id]; return html`<details class="card"><summary><span class="pill ${c}">${t}</span> ${st?.a ? html`<span class="pill ${st.wrongLast ? 'bad' : 'ok'}">${st.wrongLast ? 'missed last time' : 'got it'}</span>` : ''} <b>${i + 1}.</b> ${q.stem}</summary>
        <div style="margin-top:10px">${q.ch.map((c2) => html`<div class="${c2[0] === q.key[0] ? 'pill ok' : ''}" style="margin:4px 0;${c2[0] === q.key[0] ? 'display:block;border-radius:10px;padding:8px 10px' : 'padding:2px 10px'}"><b>${c2[0]}.</b> ${c2[1]}</div>`)}
        ${q.short ? html`<p><b>Answer:</b> ${q.key}</p>` : ''}<p class="small"><b>Why:</b> ${q.why || '—'}</p>${qnt[q.id] ? html`<div class="mynote small"><b>My note:</b> ${qnt[q.id]}</div>` : ''}<p class="muted small">${q.papers.join(' · ')}</p>${qFoot(q)}</div></details>`; })}</div>` : html`<p class="muted">No past bank questions are tagged to this lecture.</p>`}</section>`);
  on(el, 'click', '[data-report]', (e, t) => { const q = lq.find((x) => x.id === t.dataset.report); if (q) reportMistake(q); });
  const ne = $('#ne', el);
  noteEditor(ne, b.block.id, code, l.title);
  // the batch's important notes for this lecture (from the Telegram group), each with its sender
  import('./inotes.js').then(async (m) => {
    const d = await m.noteData(); const mine = await m.notesFor(code); const box = el.querySelector('#tnotes'); if (!d || !mine.length || !box) return;
    mount(box, html`<section class="section"><h2>${icon('pin')} Important notes from the batch <span class="count-pill">${mine.length}</span></h2><p class="muted small">What the doctor said in class, as classmates posted it in the Important Notes group. <a href="#/inotes">All important notes</a></p>
      <div class="tngrid">${mine.map((n) => m.noteCard(d, n, d.qs.filter((q) => q.tn === n.id).length, { compact: false }))}</div></section>`);
    D.hydrate(box); m.bindPics(box, d);
  }).catch(() => {});
  if (slideNo) { const d = el.querySelector(`#slide-${CSS.escape(slideNo)}`); if (d) { d.open = true; setTimeout(() => d.scrollIntoView({ block: 'start' }), 60); } }
  import('../lab3d/specfind.js').then(async (m) => { // the structures of this lecture on the lab models in 3D
    const ps = await m.partsOfLecture(code); const box = el.querySelector('#m3d'); if (!ps.length || !box) return;
    mount(box, html`<section class="section"><h2>${icon('cube')} On the lab models in 3D <span class="count-pill">${ps.length}</span></h2><p class="muted small">The structures of this lecture on the anatomy-lab specimens: tap one to see it in place, turn it and take it apart.</p><div class="chips wrap">${ps.slice(0, 24).map((p) => html`<a class="chip" href="${p.href}">${p.name} <span class="muted small">· ${p.code}</span></a>`)}</div></section>`);
  }).catch(() => {});
  import('../crosslinks.js').then(async (m) => {
    const rel = await m.related(code); const box = el.querySelector('#related'); if (!rel.length || !box) return;
    const title = (c) => b.lectures.find((x) => x.code === c)?.title || c;
    mount(box, html`<section class="section"><h2>${icon('route')} Related lectures</h2><p class="muted small">These lectures share key terms with this one, so the exam can link them.</p><div class="stack">${rel.map((r) => html`<div class="card"><a href="#/lecture/${encodeURIComponent(r.code)}"><b>${r.code} · ${title(r.code)}</b></a><div class="small" style="margin-top:6px">${r.shared.slice(0, 6).map((x) => html`<a class="pill" href="#/lecture/${encodeURIComponent(r.code)}/${x.there}" title="Slide ${x.there} there">${x.t}</a> `)}${r.shared.length > 6 ? html`<span class="muted">+${r.shared.length - 6} more</span>` : ''}</div></div>`)}</div></section>`);
  }).catch(() => {});
  on(el, 'click', '[data-mf]', (e, t) => preview(D.files().find((f) => f.id === t.dataset.mf)));
  on(el, 'click', '.tick[data-t]', (e, t) => {
    const m = store.tickLecture(b.block.id, code, t.dataset.t);
    for (const x of el.querySelectorAll('.tick[data-t]')) x.setAttribute('aria-pressed', String(!!m[code][x.dataset.t]));
  });
}
