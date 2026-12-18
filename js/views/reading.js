// Reading tools:
//   highlights - everything you highlighted in the PDF reader, and your reading notes, by file
//   booklet    - make your own printable booklet (save as PDF) from chosen lectures and parts
//   listen     - audio cards: the device reads notes or self-test questions aloud (speech synthesis)
//   changes    - how the exam changed over the years, from the batch labels on the bank's questions
import * as store from '../store.js';
import * as D from '../data.js';
import { html, mount, icon, on, rich, toast, $ } from '../ui.js';
import { block, questions } from './common.js';
import { COLORS } from './reader.js';
import { codesMatch } from './lectures.js';

const plain = (s) => String(s || '').replace(/\*\*/g, '');

export async function render(el, rest, ctx) {
  const b = await block(); const bid = b.block.id;
  if (ctx.view === 'highlights') return highlights(el, bid);
  if (ctx.view === 'booklet') return booklet(el, b, bid);
  if (ctx.view === 'listen') return listen(el, b, bid, rest?.[0]);
  if (ctx.view === 'changes') return changes(el, b);
}

// ------------------------------------------------------------------ highlights
function highlights(el, bid) {
  const files = new Map(D.files().map((f) => [f.id, f]));
  const name = (id) => { const f = files.get(id); return f ? (f.lec && f.note ? f.note : f.name.replace(/\.[^.]+$/, '').replace(/_/g, ' ')) : 'A file no longer on the site'; };
  let q = ''; let col = 'all';
  const draw = () => {
    const m = store.getMap('hl', bid);
    const ids = Object.keys(m).filter((k) => !k.startsWith('n:') && Array.isArray(m[k]) && m[k].length);
    const notes = Object.entries(m).filter(([k, v]) => k.startsWith('n:') && v?.t);
    const match = (h) => (col === 'all' || h.c === col) && (!q || h.t.toLowerCase().includes(q));
    const total = ids.reduce((n, k) => n + m[k].length, 0);
    mount(el.querySelector('#hb'), total || notes.length ? html`
      ${ids.map((k) => { const H = m[k].filter(match).sort((a, c) => a.p - c.p); return H.length ? html`<section class="section"><div class="spread"><h2 style="margin:0">${name(k)}</h2><a class="btn sm" href="#/read/${k}">${icon('eye')} Open</a></div><div class="stack" style="margin-top:8px">${H.map((h) => html`<a class="card hlrow" href="#/read/${k}/${h.p}" style="border-inline-start:6px solid ${COLORS[h.c]?.[1]}"><span class="small muted">Page ${h.p}</span><br>${h.t}</a>`)}</div></section>` : ''; })}
      ${notes.length && !q ? html`<section class="section"><h2>My reading notes</h2><div class="stack">${notes.map(([k, v]) => html`<article class="card"><div class="spread"><b>${name(k.slice(2))}</b><a class="btn sm" href="#/read/${k.slice(2)}">Open</a></div><p style="white-space:pre-wrap;margin:8px 0 0">${v.t}</p></article>`)}</div></section>` : ''}`
      : html`<div class="empty"><h3>No highlights yet</h3><p>Open any PDF in <a href="#/files">Files</a>, choose <b>Read & highlight</b>, select text and pick a colour.</p></div>`);
    $('#hn', el).textContent = `${total} highlight${total === 1 ? '' : 's'}`;
  };
  mount(el, html`<div class="phead spread"><div><h1>My highlights</h1><p class="muted">Everything you marked while reading, file by file. Tap one to jump to its page. <span id="hn"></span></p></div><button class="btn noprint" data-print>${icon('dl')} Print</button></div>
    <div class="row noprint"><label class="field" style="max-width:320px;margin:0"><span class="sr">Filter</span><input id="hq" type="search" placeholder="Filter highlights…"></label>
    <div class="chips"><button class="chip" data-col="all" aria-pressed="true">All</button>${Object.entries(COLORS).map(([k, [n, c]]) => html`<button class="chip" data-col="${k}" aria-pressed="false"><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${c}"></span> ${n}</button>`)}</div></div><div id="hb"></div>`);
  draw();
  on(el, 'input', '#hq', (e) => { q = e.target.value.trim().toLowerCase(); draw(); });
  on(el, 'click', '[data-col]', (e, t) => { col = t.dataset.col; el.querySelectorAll('[data-col]').forEach((x) => x.setAttribute('aria-pressed', x === t)); draw(); });
  on(el, 'click', '[data-print]', () => window.print());
}

// ------------------------------------------------------------------ booklet
async function booklet(el, b, bid) {
  const [notes, qs] = await Promise.all([D.data('notes'), questions()]);
  const lecs = b.lectures.filter((l) => notes?.[l.code] || qs.some((q) => codesMatch(q.lec, l.code)));
  const PARTS = [['notes', 'Study notes, slide by slide'], ['one', 'Only the one-line summaries'], ['hack', 'Memory hacks and clinical links'], ['tables', 'Comparison tables'], ['qs', 'Past questions (answers at the end)'], ['mis', 'Only questions I got wrong'], ['mine', "My doctor's notes"], ['hl', 'My PDF highlights']];
  const cfg = store.get('ui:booklet', { lec: [], parts: ['one', 'hack', 'tables', 'mis', 'mine'] });
  const setup = () => {
    const weeks = [...new Set(lecs.map((l) => l.week))];
    mount(el, html`<div class="phead"><h1>Make a booklet</h1><p class="muted">Pick lectures and what to put in. You get one clean page to print or save as a PDF (in the print window choose “Save as PDF”).</p></div>
      <section class="card section stack"><div class="spread"><h2 style="margin:0">Lectures</h2><span class="row"><button class="btn sm" data-all>All</button><button class="btn sm" data-none>None</button></span></div>
        ${weeks.map((w) => html`<div><b class="small">Week ${w}</b><div class="grid tight" style="margin-top:6px">${lecs.filter((l) => l.week === w).map((l) => html`<label class="check small"><input type="checkbox" name="bl" value="${l.code}" ${cfg.lec.includes(l.code) ? 'checked' : ''}> ${l.code} ${l.title}</label>`)}</div></div>`)}</section>
      <section class="card section stack"><h2 style="margin:0">What to include</h2><div class="grid tight">${PARTS.map(([k, t]) => html`<label class="check small"><input type="checkbox" name="bp" value="${k}" ${cfg.parts.includes(k) ? 'checked' : ''}> ${t}</label>`)}</div>
        <div class="row end"><button class="btn primary" data-make>${icon('dl')} Make my booklet</button></div></section>`);
  };
  const make = async () => {
    cfg.lec = [...el.querySelectorAll('input[name=bl]:checked')].map((x) => x.value); cfg.parts = [...el.querySelectorAll('input[name=bp]:checked')].map((x) => x.value); store.set('ui:booklet', cfg);
    if (!cfg.lec.length) return toast('Pick at least one lecture'); if (!cfg.parts.length) return toast('Pick at least one part');
    const has = (k) => cfg.parts.includes(k); const qst = store.qstat(bid); const mis = store.mistakes(bid);
    const { allNotes } = await import('./mynotes.js'); const mine = allNotes(bid);
    const hl = store.getMap('hl', bid); const files = D.files();
    const key = []; let qn = 0;
    const sel = lecs.filter((l) => cfg.lec.includes(l.code));
    const body = sel.map((l) => {
      const n = notes?.[l.code]; const S = n?.slides || [];
      const lq = qs.filter((q) => codesMatch(q.lec, l.code) && !q.short && q.ch?.length && (has('qs') || (has('mis') && (mis[q.id] || qst[q.id]?.wrongLast))));
      const myN = mine.filter((x) => x.lec === l.code);
      const myH = files.filter((f) => String(f.lec || '').split(',').map((s) => s.trim()).includes(l.code)).flatMap((f) => (hl[f.id] || []).map((h) => ({ ...h, f })));
      return html`<section class="bk-lec"><h2>${l.code} · ${l.title}</h2>
        ${has('notes') ? S.map((s) => html`<div class="bk-sl"><h3>Slide ${s.s} · ${rich(s.t)}</h3><ul>${s.b.map((x) => html`<li>${rich(x)}</li>`)}</ul>${s.one ? html`<p><b>In one line:</b> ${rich(s.one)}</p>` : ''}</div>`) : ''}
        ${!has('notes') && has('one') ? html`<ul>${S.filter((s) => s.one).map((s) => html`<li><b>${s.s}.</b> ${rich(s.one)}</li>`)}</ul>` : ''}
        ${has('hack') ? S.filter((s) => s.hack || s.clin).map((s) => html`${s.hack ? html`<div class="hack small"><b>Hack (slide ${s.s}):</b> ${rich(s.hack)}</div>` : ''}${s.clin ? html`<div class="clin small"><b>Clinical (slide ${s.s}):</b> ${rich(s.clin)}</div>` : ''}`) : ''}
        ${has('tables') && !has('notes') ? S.filter((s) => s.table).map((s) => html`<h3>${rich(s.t)} <span class="muted small">slide ${s.s}</span></h3><table class="small"><thead><tr>${s.table[0].map((c) => html`<th>${rich(c)}</th>`)}</tr></thead><tbody>${s.table[1].map((r) => html`<tr>${r.map((c) => html`<td>${rich(c)}</td>`)}</tr>`)}</tbody></table>`) : ''}
        ${has('mine') && myN.length ? html`<h3>My doctor's notes</h3>${myN.map((x) => html`<p style="white-space:pre-wrap">${x.text}</p>`)}` : ''}
        ${has('hl') && myH.length ? html`<h3>My highlights</h3><ul>${myH.map((h) => html`<li>${h.t} <span class="muted small">(p. ${h.p})</span></li>`)}</ul>` : ''}
        ${lq.length ? html`<h3>${has('qs') ? 'Past questions' : 'Questions I got wrong'}</h3><ol class="bk-q" start="${qn + 1}">${lq.map((q) => { qn++; key.push([qn, q]); return html`<li><p>${q.stem}</p><ol type="A">${q.ch.map(([, t]) => html`<li>${t}</li>`)}</ol></li>`; })}</ol>` : ''}
      </section>`;
    });
    mount(el, html`<div class="noprint row" style="margin-bottom:12px"><button class="btn" data-back>${icon('left')} Change</button><button class="btn primary" data-print>${icon('dl')} Print or save as PDF</button></div>
      <article class="booklet"><h1>My MSK booklet</h1><p class="muted small">${sel.length} lecture${sel.length > 1 ? 's' : ''} · made ${new Date().toLocaleDateString()} · B15 Study</p>${body}
      ${key.length ? html`<section class="bk-lec"><h2>Answers</h2><p class="small">${key.map(([n, q]) => html`<span style="display:inline-block;min-width:110px">${n}. ${q.key.join('/')} </span>`)}</p></section>` : ''}</article>`);
    window.scrollTo({ top: 0 });
  };
  setup();
  on(el, 'click', '[data-all]', () => el.querySelectorAll('input[name=bl]').forEach((x) => { x.checked = true; }));
  on(el, 'click', '[data-none]', () => el.querySelectorAll('input[name=bl]').forEach((x) => { x.checked = false; }));
  on(el, 'click', '[data-make]', make);
  on(el, 'click', '[data-back]', setup);
  on(el, 'click', '[data-print]', () => window.print());
}

// ------------------------------------------------------------------ audio cards
async function listen(el, b, bid, pre) {
  const notes = (await D.data('notes')) || {};
  const lecs = b.lectures.filter((l) => notes[l.code]);
  const synth = window.speechSynthesis;
  if (!synth) { mount(el, html`<h1>Listen</h1><p class="muted">This browser can't read aloud. Try Safari or Chrome.</p>`); return; }
  const cfg = store.get('ui:listen', { lec: lecs[0]?.code, mode: 'notes', rate: 1, gap: 4 });
  if (pre && notes[pre]) cfg.lec = pre;
  let items = []; let i = 0; let playing = false; let timer = null;
  const build = () => {
    const S = notes[cfg.lec]?.slides || [];
    items = cfg.mode === 'self'
      ? S.flatMap((s) => (s.self || []).map(([q, a]) => ({ s: s.s, show: plain(q), say: [plain(q), plain(a)], ans: plain(a) })))
      : S.filter((s) => s.one || s.b?.length).map((s) => ({ s: s.s, show: plain(s.t), say: [`Slide ${s.s}. ${plain(s.t)}.`, plain(s.one || s.b.slice(0, 3).join('. ')) + (s.hack ? ` Memory hack: ${plain(s.hack)}` : '')], ans: plain(s.one || s.b.slice(0, 3).join(' · ')) }));
    i = Math.min(i, Math.max(0, items.length - 1));
  };
  // The clearest voice the device has: the natural / online voices first (Edge "Online (Natural)", Chrome "Google",
  // Apple's enhanced ones), then any English one. The student can pick another; the choice is remembered.
  const score = (v) => (/natural|neural|online|premium|enhanced/i.test(v.name) ? 40 : 0) + (/google/i.test(v.name) ? 25 : 0) + (/samantha|daniel|serena|karen|moira|aria|jenny|sonia|libby|ryan/i.test(v.name) ? 15 : 0) + (/^en(-|_)GB/i.test(v.lang) ? 6 : /^en(-|_)US/i.test(v.lang) ? 5 : 0) + (v.localService ? 0 : 3);
  const voices = () => synth.getVoices().filter((v) => /^en/i.test(v.lang)).sort((a, b) => score(b) - score(a));
  const voice = () => voices().find((v) => v.name === cfg.voice) || voices()[0];
  // Read symbols and short forms as words, so the voice does not spell them out or stumble.
  const SAY = [[/→|->|⇒/g, ' leads to '], [/←/g, ' from '], [/↑/g, ' increased '], [/↓/g, ' decreased '], [/\s\+\s/g, ' plus '], [/\s=\s/g, ' equals '], [/\s&\s/g, ' and '], [/\be\.g\./gi, 'for example'], [/\bi\.e\./gi, 'that is'], [/\bvs\.?\b/gi, 'versus'], [/\bw\/o\b/gi, 'without'], [/\bw\/\s/gi, 'with '], [/\s\/\s/g, ' or '], [/[*_#`•·]/g, ' '], [/\(\s*\)/g, ''], [/\s{2,}/g, ' ']];
  const clean = (t) => SAY.reduce((x, [re, w]) => x.replace(re, w), String(t)).trim();
  // Chrome stops long utterances after about 15 s, so the text goes sentence by sentence.
  const chunks = (t) => clean(t).match(/[^.!?;:]+[.!?;:]*/g)?.map((x) => x.trim()).filter(Boolean) || [];
  const say1 = (t) => new Promise((res) => { const u = new SpeechSynthesisUtterance(t); u.rate = cfg.rate; u.pitch = 1; const v = voice(); if (v) { u.voice = v; u.lang = v.lang; } else u.lang = 'en-GB'; u.onend = res; u.onerror = res; synth.speak(u); });
  const speak = async (t) => { for (const c of chunks(t)) { if (!playing) return; await say1(c); } };
  if (synth.onvoiceschanged !== undefined) synth.onvoiceschanged = () => { if (!playing) draw(); };
  let shown = false;
  const draw = () => {
    const it = items[i];
    mount(el, html`<div class="phead"><h1>Listen</h1><p class="muted">Audio cards: your device reads a lecture aloud, slide by slide, or asks its self-test questions and gives the answer after a pause. Good for the car or a walk.</p></div>
      <div class="row"><label class="field" style="flex:1 1 300px;max-width:520px;margin:0">Lecture<select id="ll">${lecs.map((l) => html`<option value="${l.code}" ${l.code === cfg.lec ? 'selected' : ''}>${l.code} ${l.title}</option>`)}</select></label>
        <div class="seg" role="group"><button data-mode="notes" aria-pressed="${cfg.mode === 'notes'}">Notes</button><button data-mode="self" aria-pressed="${cfg.mode === 'self'}">Self-test</button></div>
        <label class="field" style="max-width:140px;margin:0">Speed<select id="lr">${[0.8, 0.9, 1, 1.1, 1.2, 1.4].map((r) => html`<option value="${r}" ${r === cfg.rate ? 'selected' : ''}>${r}×</option>`)}</select></label>
        ${voices().length ? html`<label class="field" style="max-width:300px;margin:0">Voice<select id="lv">${voices().map((v) => html`<option value="${v.name}" ${v === voice() ? 'selected' : ''}>${v.name.replace(/^Microsoft |^Google /, '')}</option>`)}</select></label>` : ''}</div>
      <p class="small muted" style="margin-top:8px">Tip: voices marked Natural or Online sound clearest (Edge and Chrome have them; on iPhone add an Enhanced voice in Settings › Accessibility › Spoken Content).</p>
      ${it ? html`<article class="card section listen-card"><span class="pill">${i + 1} / ${items.length} · slide ${it.s}</span><h2 style="margin:10px 0">${it.show}</h2>${cfg.mode === 'notes' || shown ? html`<p>${it.ans}</p>` : html`<p class="muted">Answer in your head…</p>`}
        <div class="row" style="margin-top:12px"><button class="btn" data-prev aria-label="Back">${icon('left')}</button><button class="btn primary" data-play>${playing ? 'Pause' : html`${icon('play')} Play`}</button><button class="btn" data-next aria-label="Next">${icon('right')}</button><a class="btn ghost" href="#/lecture/${encodeURIComponent(cfg.lec)}/${it.s}">Open the slide</a></div></article>`
        : html`<p class="note section">This lecture has no ${cfg.mode === 'self' ? 'self-test questions' : 'notes'} to read.</p>`}`);
  };
  const stop = () => { playing = false; clearTimeout(timer); synth.cancel(); };
  const run = async () => {
    while (playing && i < items.length) {
      shown = false; draw(); const it = items[i];
      await speak(it.say[0]); if (!playing) return;
      if (cfg.mode === 'self') await new Promise((r) => { timer = setTimeout(r, cfg.gap * 1000); });
      if (!playing) return; shown = true; draw();
      await speak(it.say[1]); if (!playing) return;
      await new Promise((r) => { timer = setTimeout(r, 800); });
      if (i < items.length - 1) i++; else { playing = false; draw(); return; }
    }
  };
  build(); draw();
  const save = () => store.set('ui:listen', cfg);
  on(el, 'change', '#ll', (e) => { stop(); cfg.lec = e.target.value; i = 0; save(); build(); draw(); });
  on(el, 'change', '#lr', (e) => { cfg.rate = +e.target.value; save(); });
  on(el, 'change', '#lv', (e) => { cfg.voice = e.target.value; save(); if (!playing) { playing = true; say1('This is the voice.').then(() => { playing = false; }); } });
  on(el, 'click', '[data-mode]', (e, t) => { stop(); cfg.mode = t.dataset.mode; i = 0; save(); build(); draw(); });
  on(el, 'click', '[data-play]', () => { if (playing) { stop(); draw(); } else { playing = true; draw(); run(); } });
  on(el, 'click', '[data-next]', () => { stop(); i = Math.min(items.length - 1, i + 1); shown = false; draw(); });
  on(el, 'click', '[data-prev]', () => { stop(); i = Math.max(0, i - 1); shown = false; draw(); });
  return stop;
}

// ------------------------------------------------------------------ year changes
async function changes(el, b) {
  const qs = await questions();
  const num = (p) => { const m = String(p).match(/B(\d+)/); return m ? +m[1] : null; };
  const RECENT = 12; // batches 12 and later count as recent
  const rows = b.lectures.map((l) => {
    const lq = qs.filter((q) => codesMatch(q.lec, l.code));
    const bs = lq.flatMap((q) => (q.papers || []).map(num)).filter((x) => x != null);
    return { l, n: lq.length, recent: lq.filter((q) => (q.papers || []).some((p) => num(p) >= RECENT)).length, last: bs.length ? Math.max(...bs) : null };
  });
  const none = rows.filter((r) => !r.n);
  const renamed = b.lectures.filter((l) => l.bankTitle && l.bankTitle !== l.title);
  const old = qs.filter((q) => q.lec === 'APP');
  const hot = rows.filter((r) => r.n >= 3).sort((x, y) => y.recent / y.n - x.recent / x.n || y.recent - x.recent).slice(0, 10);
  const cold = rows.filter((r) => r.n >= 3 && r.recent === 0);
  mount(el, html`<div class="phead"><h1>What changed over the years</h1><p class="muted">Read from the batch labels on the past-paper questions (for example “Final B12/8”). Batch ${RECENT} and later count as recent. This shows what the papers asked, not what this year's exam will ask.</p></div>
    <section class="section"><h2>New this year: no past questions</h2>${none.length ? html`<div class="stack">${none.map((r) => html`<a class="card link" href="#/lecture/${encodeURIComponent(r.l.code)}"><b>${r.l.code} · ${r.l.title}</b><p class="small muted" style="margin:4px 0 0">No past-paper question is filed under this lecture. It may be new, renamed or merged, so study it from the slides.</p></a>`)}</div>` : html`<p class="muted">Every lecture has past questions.</p>`}</section>
    ${renamed.length ? html`<section class="section"><h2>Renamed lectures</h2><div class="card" style="padding:4px 16px">${renamed.map((l) => html`<div class="labrow"><span><b>${l.code}</b> ${l.title}</span><span class="small muted">was: ${l.bankTitle}</span></div>`)}</div></section>` : ''}
    <section class="section"><h2>Asked most in recent batches</h2><div class="scroll"><table class="small"><thead><tr><th>Lecture</th><th>Questions</th><th>From B${RECENT}+</th><th>Latest batch</th></tr></thead><tbody>${hot.map((r) => html`<tr><td><a href="#/lecture/${encodeURIComponent(r.l.code)}">${r.l.code} ${r.l.title}</a></td><td>${r.n}</td><td><b>${r.recent}</b></td><td>B${r.last}</td></tr>`)}</tbody></table></div></section>
    ${cold.length ? html`<section class="section"><h2>Not asked in recent batches</h2><p class="small muted">Asked before batch ${RECENT} only. Still in this year's schedule, so still examinable.</p><div class="stack">${cold.map((r) => html`<a class="card link" href="#/lecture/${encodeURIComponent(r.l.code)}"><b>${r.l.code} · ${r.l.title}</b> <span class="small muted">${r.n} questions · latest B${r.last}</span></a>`)}</div></section>` : ''}
    <section class="section"><h2>Topics that left the schedule</h2><p class="muted small">${old.length} questions from older papers on topics that are not in the 2026 schedule. They are kept under “Older papers” in the Question bank.</p><a class="btn" href="#/practice">Open the Question bank</a></section>`);
}
