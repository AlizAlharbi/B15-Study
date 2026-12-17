// Teach me (#/teach, #/teach/<lecture code>): one lecture taught in small steps, the way a tutor would.
// Each step: learn one slide (its key points, the line to remember, the memory hack and the slide picture), then
// check it straight away (an AI practice question written from that slide, or the slide's own self-test question),
// and every five slides a short recap of what was learnt. Only the site's notes and questions are used.
import * as D from '../data.js';
import * as store from '../store.js';
import { html, mount, icon, on, rich, shuffle, $ } from '../ui.js';
import { block, aiQuestions } from './common.js';

const KEY = (bid) => `teach:${bid}`;
const plain = (s) => String(s || '').replace(/\*\*/g, '');

export async function render(el, params) {
  const [b, notes, ai] = await Promise.all([block(), D.data('notes'), aiQuestions()]);
  const bid = b.block.id; const lecs = b.lectures.filter((l) => notes?.[l.code]?.slides?.some((s) => s.b?.length || s.one));
  const prog = store.get(KEY(bid), {});
  const code = params[0] && lecs.some((l) => l.code === params[0]) ? params[0] : null;
  if (!code) {
    const cont = lecs.filter((l) => prog[l.code]?.i > 0 && !prog[l.code]?.done);
    const weeks = [...new Set(lecs.map((l) => l.week).filter(Boolean))].sort((x, y) => x - y);
    mount(el, html`<div class="phead"><h1>Teach me</h1><p class="muted">Pick a lecture and it is taught to you in small steps: one slide at a time, a quick check right after it, and a recap every five slides. About 15 minutes a lecture.</p></div>
      ${cont.length ? html`<section class="section"><h2>Carry on</h2><div class="tgrid">${cont.map((l) => tile(l, prog[l.code]))}</div></section>` : ''}
      ${weeks.map((w) => html`<section class="section"><h2>Week ${w}</h2><div class="tgrid">${lecs.filter((l) => l.week === w).map((l) => tile(l, prog[l.code]))}</div></section>`)}`);
    return;
  }
  const lec = lecs.find((l) => l.code === code);
  const slides = notes[code].slides.filter((s) => s.b?.length || s.one);
  const parts = code.split('+').map((s) => s.trim());
  const qOf = (s) => ai.filter((q) => parts.includes(q.lec) && q.src?.s === s.s);
  const img = (s) => { const m = D.manifest()?.img || {}; const c = code.replace(/\./g, '-').replace(/\s/g, ''); return [`ai_${c}_${s.s}.webp`, `sl_${c}_${s.s}.webp`].find((n) => m[n]) || null; };
  // steps: learn, check, learn, check … with a recap after every fifth slide
  const steps = []; slides.forEach((s, k) => { steps.push({ t: 'learn', s }); steps.push({ t: 'check', s }); if ((k + 1) % 5 === 0 || k === slides.length - 1) steps.push({ t: 'recap', from: Math.max(0, k - 4), to: k }); });
  steps.push({ t: 'end' });
  const st = prog[code] || { i: 0, right: 0, seen: 0 }; if (st.i >= steps.length) st.i = 0;
  const save = () => { prog[code] = st; store.set(KEY(bid), prog); };
  let answered = null;

  const draw = () => {
    const step = steps[st.i]; const n = slides.length; const at = step.s ? slides.indexOf(step.s) + 1 : n;
    const head = html`<div class="teach-top"><a href="#/teach" class="btn ghost sm">${icon('left')} All lectures</a><div class="teach-bar" aria-label="Progress ${Math.round((st.i / (steps.length - 1)) * 100)}%"><i style="width:${(st.i / (steps.length - 1)) * 100}%"></i></div><span class="small muted">${Math.min(at, n)} / ${n} slides</span></div>
      <p class="eyebrow" style="margin:14px 0 4px">${code} · ${lec.title}</p>`;
    let body;
    if (step.t === 'learn') {
      const s = step.s; const im = img(s);
      body = html`<article class="card teach-card fade-in"><span class="pill">Slide ${s.s} · learn</span><h2 style="margin:10px 0 12px">${plain(s.t)}</h2>
        ${im ? html`<img class="teach-img" data-img="${im}" alt="Slide ${s.s}">` : ''}
        ${s.b?.length ? html`<ul class="teach-pts">${s.b.map((x) => html`<li>${rich(x)}</li>`)}</ul>` : ''}
        ${s.one ? html`<div class="teach-one"><b>Remember:</b> ${rich(s.one)}</div>` : ''}
        ${s.hack ? html`<div class="teach-hack">${icon('spark')} <span><b>Memory hack:</b> ${rich(s.hack)}</span></div>` : ''}
        ${s.clin ? html`<p class="small"><b>Clinical link:</b> ${rich(s.clin)}</p>` : ''}
        <div class="row teach-go"><button class="btn" data-back ${st.i ? '' : 'disabled'}>${icon('left')} Back</button><button class="btn primary" data-next>Got it, check me ${icon('right')}</button><a class="btn ghost" href="#/lecture/${encodeURIComponent(code)}/${s.s}">Open in the notes</a></div></article>`;
    } else if (step.t === 'check') {
      const s = step.s; const qs = qOf(s); const q = qs.length ? qs[(st.i * 7) % qs.length] : null; const self = s.self?.[0];
      if (q) {
        const ch = answered?.order || shuffle(q.ch.map((c) => c[0]));
        if (!answered) answered = { order: ch, pick: null };
        body = html`<article class="card teach-card fade-in"><span class="pill test">Quick check · slide ${s.s}</span><h2 style="margin:10px 0 14px;font-size:1.15rem">${q.stem}</h2>
          <div class="teach-ch">${ch.map((L) => { const c = q.ch.find((x) => x[0] === L); const pk = answered.pick; const cls = pk ? (L === q.key ? 'ok' : L === pk ? 'bad' : '') : ''; return html`<button class="teach-opt ${cls}" data-pick="${L}" ${pk ? 'disabled' : ''}>${c[1]}</button>`; })}</div>
          ${answered.pick ? html`<div class="teach-why ${answered.pick === q.key ? 'ok' : 'bad'}"><b>${answered.pick === q.key ? 'Right.' : 'Not quite.'}</b> ${q.why}${answered.pick !== q.key && q.wrong?.[answered.pick] ? html`<br><span class="small">Your choice: ${q.wrong[answered.pick]}</span>` : ''}</div>
          <div class="row teach-go"><button class="btn primary" data-next>Next ${icon('right')}</button></div>` : html`<p class="small muted" style="margin-top:10px">An AI practice question written from this slide.</p>`}</article>`;
      } else if (self) {
        body = html`<article class="card teach-card fade-in"><span class="pill test">Quick check · slide ${s.s}</span><h2 style="margin:10px 0 14px;font-size:1.15rem">${plain(self[0])}</h2>
          ${answered?.shown ? html`<div class="teach-why"><b>Answer:</b> ${rich(self[1])}</div><p class="small muted">Did you have it?</p><div class="row teach-go"><button class="btn" data-self="0">Not yet</button><button class="btn primary" data-self="1">I knew it ${icon('right')}</button></div>`
          : html`<p class="muted">Say the answer in your head, then check.</p><div class="row teach-go"><button class="btn primary" data-show>Show the answer</button><button class="btn ghost" data-next>Skip</button></div>`}</article>`;
      } else { st.i++; save(); return draw(); }
    } else if (step.t === 'recap') {
      const ss = slides.slice(step.from, step.to + 1).filter((s) => s.one || s.b?.[0]);
      body = html`<article class="card teach-card fade-in teach-recap"><span class="pill ok">Recap · slides ${slides[step.from].s}–${slides[step.to].s}</span><h2 style="margin:10px 0 12px">What you just learnt</h2>
        <ol>${ss.map((s) => html`<li><b>${plain(s.t)}:</b> ${rich(s.one || s.b[0])}</li>`)}</ol>
        <div class="row teach-go"><button class="btn primary" data-next>Carry on ${icon('right')}</button></div></article>`;
    } else {
      st.done = true; save();
      body = html`<article class="card teach-card fade-in" style="text-align:center"><h2>Lecture done</h2><p class="muted">${n} slides learnt${st.seen ? ` · ${st.right} of ${st.seen} checks right` : ''}.</p>
        <div class="row" style="justify-content:center"><a class="btn primary" href="#/aiq/${encodeURIComponent(parts[0])}">${icon('quiz')} 20 questions on it</a><a class="btn" href="#/flashcards">${icon('cards')} Flashcards</a><button class="btn ghost" data-restart>Start again</button></div></article>`;
    }
    mount(el, html`${head}${body}`); D.hydrate?.(el);
    el.querySelector('.teach-card')?.scrollIntoView({ block: 'nearest' });
  };
  const next = () => { answered = null; st.i = Math.min(steps.length - 1, st.i + 1); save(); draw(); };
  on(el, 'click', '[data-next]', next);
  on(el, 'click', '[data-back]', () => { answered = null; st.i = Math.max(0, st.i - 1); while (st.i > 0 && steps[st.i].t !== 'learn') st.i--; save(); draw(); });
  on(el, 'click', '[data-pick]', (e, t) => { if (answered.pick) return; const step = steps[st.i]; const qs = qOf(step.s); const q = qs[(st.i * 7) % qs.length]; answered.pick = t.dataset.pick; st.seen++; if (answered.pick === q.key) st.right++; save(); draw(); });
  on(el, 'click', '[data-show]', () => { answered = { shown: true }; draw(); });
  on(el, 'click', '[data-self]', (e, t) => { st.seen++; if (t.dataset.self === '1') st.right++; next(); });
  on(el, 'click', '[data-restart]', () => { Object.assign(st, { i: 0, right: 0, seen: 0, done: false }); save(); draw(); });
  const key = (e) => { if (e.target.closest('input,textarea,select')) return; if (e.key === 'ArrowRight' || e.key === 'Enter') { const b2 = el.querySelector('[data-next]'); if (b2) { e.preventDefault(); b2.click(); } } };
  document.addEventListener('keydown', key);
  draw();
  return () => document.removeEventListener('keydown', key);
}

function tile(l, p) {
  return html`<a class="card link tcard" href="#/teach/${encodeURIComponent(l.code)}"><span class="pill">${l.code}</span><b>${l.title}</b>${p?.done ? html`<span class="small ok">Done${p.seen ? ` · ${p.right}/${p.seen} right` : ''}</span>` : p?.i ? html`<span class="small muted">In progress</span>` : html`<span class="small muted">Start</span>`}</a>`;
}
void $;
