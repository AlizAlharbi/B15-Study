// OSCE trainer: animated walkthrough, recall mode, a timed 5-minute station with a checklist, and an order-the-steps game.
import * as D from '../data.js';
import * as store from '../store.js';
import { html, mount, icon, on, fmtTime, shuffle, pct, toast, $ } from '../ui.js';
import { block } from './common.js';
import { deckFor } from './cds.js';

const PHASES = ['Prepare', 'Look', 'Feel', 'Move', 'Special tests'];
function phaseOf(h) {
  const s = h.toLowerCase();
  if (s.includes('introduction') || s.includes('preparation')) return 0;
  if (s.includes('look')) return 1; if (s.includes('feel')) return 2; if (s.includes('move')) return 3;
  return 4;
}
// Short animated clips (our own, made for this site) of the movements and special tests, matched to steps by text
let CLIPS = [];
const clipRe = (c) => (c._re ||= new RegExp(c.match));
function steps(ex) {
  const out = [];
  for (const sec of ex.sections) {
    if (/summary|checklist for/i.test(sec.h)) continue;
    const ph = phaseOf(sec.h);
    let cur = null;
    for (const it of sec.items) {
      if (it.l === 0 || !cur) { cur = { ph, sec: sec.h, t: it.t, sub: [], links: [...(it.links || [])] }; out.push(cur); }
      else { cur.sub.push(it.t); cur.links.push(...(it.links || [])); }
    }
  }
  for (const c of CLIPS) {
    if (c.exam !== ex.name) continue;
    const s = out.find((x) => clipRe(c).test(x.t)) || out.find((x) => x.sub.some((u) => clipRe(c).test(u)));
    if (s) (s.clips ||= []).push(c);
  }
  return out;
}
const clipsOf = (ex) => steps(ex).flatMap((s) => s.clips || []);
const clipFig = (c) => html`<figure class="osce-clip" data-fig="${c.id}"><img data-img="${c.img}" width="480" height="360" alt="Animated clip: ${c.title}. ${c.sub}"><figcaption><span><b>${c.title}</b> <span class="muted">· ${c.sub}</span></span><button class="btn sm osce-zoom" data-zoom aria-label="View ${c.title} bigger">${icon('zoom')} Bigger</button></figcaption></figure>`;
const clipBtns = (s) => (s.clips || []).map((c) => html`<button class="btn sm osce-cbtn" data-clip="${c.id}" aria-expanded="false">${icon('play')} ${s.clips.length > 1 ? c.title : 'Watch the clip'}</button>`);
const summary = (ex) => ex.sections.find((s) => /summary|checklist for/i.test(s.h));
const safeLink = (u) => /^https:\/\/(www\.)?(youtube\.com|youtu\.be)\//.test(u) ? u : null;

// Full-screen view of a clip: tap the clip (or its zoom button); tap anywhere or press Esc to close
function zoomClip(fig) {
  const img = fig.querySelector('img'); if (!img?.src) return;
  const back = document.activeElement; const c = clipById0(fig.dataset.fig);
  const box = document.createElement('div'); box.className = 'clipbox'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', img.alt);
  box.innerHTML = html`<button class="btn sm clipbox-x" aria-label="Close">${icon('x')} Close</button><img src="${img.src}" alt="${img.alt}">${c ? html`<p><b>${c.title}</b> · ${c.sub}<span class="clipbox-turn"><br>Turn your phone sideways to see it full size</span></p>` : ''}`.s;
  const close = () => { box.remove(); document.removeEventListener('keydown', key, true); back?.focus?.(); };
  const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
  box.addEventListener('click', close); document.addEventListener('keydown', key, true);
  document.body.append(box); box.querySelector('.clipbox-x').focus();
}
const clipById0 = (id) => CLIPS.find((c) => c.id === id);

export async function render(el) {
  const [b, exams, past, clips] = await Promise.all([block(), D.data('osce'), D.data('past').catch(() => null), D.data('osce_clips').catch(() => null)]);
  CLIPS = Array.isArray(clips) ? clips : [];
  const clipById = (id) => CLIPS.find((c) => c.id === id);
  const cdsOf = (x) => deckFor(past?.slides || [], x.name);
  const bid = b.block.id; let timer = null; let auto = null;
  const stop = () => { clearInterval(timer); clearInterval(auto); clearTimeout(auto); };

  let circ = null; // a mock circuit: three random examinations back to back, 5 minutes each
  function home() {
    stop(); circ = null;
    const hist = store.get(`osce:${bid}`, {});
    mount(el, html`<h1>OSCE trainer</h1><p class="muted">Eight examinations from the batch’s OSCE checklists (student-made, built on the CDS sessions — the CDS slides are in <a href="#/cds">Clinical skills slides</a>). The real station is <b>5 minutes</b> (block book §3.2).</p>
      <article class="card section osce-circ"><div><h2 style="margin:0">${icon('clock')} Mock OSCE circuit</h2><p class="muted small" style="margin:6px 0 0">Three examinations picked at random, 5 minutes each, one after the other, like the exam's manned stations (block book: at least 3 manned stations, 5 minutes each). You see your total at the end.</p></div><button class="btn primary" data-circ>${icon('play')} Start the circuit</button></article>
      <div class="grid wide section">${exams.map((x, k) => { const h = hist[x.name]; return html`<article class="card"><h3>${icon('steth')} ${x.name} examination</h3><p class="muted small">${steps(x).length} steps · Look → Feel → Move → special tests${clipsOf(x).length ? ` · ${clipsOf(x).length} clips` : ''}</p>${h ? html`<p class="small">Best station score: <b>${h.best}%</b></p>` : ''}
        <div class="row"><button class="btn sm primary" data-m="learn:${k}">${icon('play')} Learn</button><button class="btn sm" data-m="recall:${k}">${icon('eye')} Recall</button><button class="btn sm" data-m="station:${k}">${icon('clock')} 5-min station</button><button class="btn sm" data-m="order:${k}">${icon('shuffle')} Order it</button>${clipsOf(x).length ? html`<button class="btn sm" data-m="gallery:${k}">${icon('play')} Clips</button>` : ''}${cdsOf(x) ? html`<a class="btn sm" href="#/cds/${encodeURIComponent(cdsOf(x).title)}">${icon('present')} CDS slides</a>` : ''}</div></article>`; })}</div>`);
  }
  const head = (x, mode) => html`<p><button class="btn ghost sm" data-home>${icon('left')} All examinations</button></p><div class="spread"><h1 style="margin:0">${x.name} examination</h1><span class="pill block">${circ && /station|Result/.test(mode) ? `Circuit · station ${circ.i + 1} of ${circ.ks.length}` : mode}</span></div>`;
  const phaseBar = (p) => html`<div class="phase" style="margin:14px 0;grid-template-columns:repeat(5,minmax(0,1fr))">${PHASES.map((n, i) => html`<div class="${i === p ? 'on' : ''}">${n}</div>`)}</div>`;
  // open = show the step's clips playing; otherwise a button per clip (none on a step still hidden in Recall)
  const stepHTML = (s, i, cls = '', open = false) => html`<div class="osce-step ${cls}" data-i="${i}" style="animation-delay:${Math.min(i, 8) * 40}ms"><span class="n">${i + 1}</span><div class="txt"><b>${s.t}</b>${s.sub.length ? html`<ul class="small" style="margin:6px 0 0;padding-inline-start:18px">${s.sub.map((x) => html`<li>${x}</li>`)}</ul>` : ''}${s.links.map(safeLink).filter(Boolean).slice(0, 2).map((u) => html` <a class="small" href="${u}" target="_blank" rel="noopener noreferrer">Watch the technique ↗</a>`)}${s.clips && !/hidden-text/.test(cls) ? (open ? html`<div class="osce-clips">${s.clips.map(clipFig)}</div>` : html`<div class="row osce-cbtns">${clipBtns(s)}</div>`) : ''}</div><span class="muted small">${s.sec}</span></div>`;
  // Clips: every clip of one examination, in exam order
  function gallery(k) {
    const x = exams[k]; const st = steps(x);
    mount(el, html`${head(x, 'Clips')}<p class="muted">Short looping clips of each movement and special test, in the order of the checklist.</p>
      <div class="osce-gal section">${st.flatMap((s, i) => (s.clips || []).map((c) => html`<article class="card osce-gcard">${clipFig(c)}<p class="small muted" style="margin:8px 0 0">Step ${i + 1}: ${s.t.length > 140 ? s.t.slice(0, 140) + '…' : s.t}</p></article>`))}</div>
      <p class="muted small section">Clips made for this site from the CDS sessions' steps. A drawn model, not a real patient: follow your CDS tutor for hand placement.</p>
      <div class="row"><button class="btn primary" data-m="learn:${k}">${icon('play')} Learn the steps</button></div>`);
    D.hydrate(el);
  }

  // Learn: steps appear one by one (auto-play or tap)
  function learn(k) {
    const x = exams[k]; const st = steps(x); let n = 1; let playing = false;
    function draw() {
      mount(el, html`${head(x, 'Learn')}${phaseBar(st[Math.min(n, st.length) - 1].ph)}
        <div class="row"><button class="btn primary" data-play>${playing ? icon('pause') : icon('play')} ${playing ? 'Pause' : 'Auto-play'}</button><button class="btn" data-step ${n >= st.length ? 'disabled' : ''}>Next step ${icon('right')}</button><button class="btn" data-all2>Show all</button><span class="muted small">${n}/${st.length}</span></div>
        <div class="stack" style="margin-top:14px">${st.slice(0, n).map((s, i) => stepHTML(s, i, i === n - 1 ? '' : 'done', i === n - 1))}</div>
        ${n >= st.length && summary(x) ? html`<section class="card section"><h2>Summary checklist</h2><ol>${summary(x).items.map((i) => html`<li>${i.t}</li>`)}</ol></section>` : ''}`);
      D.hydrate(el);
      el.querySelector('.osce-step:last-child')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    // auto-play: 3.5 s a step, longer when the step has clips so they play through once
    const wait = () => Math.max(3500, (st[n - 1]?.clips || []).reduce((a, c) => a + (c.dur || 4) * 1000, 0) + 1500);
    const tick = () => { clearTimeout(auto); auto = setTimeout(() => { next(); if (playing) tick(); }, wait()); };
    const next = () => { if (n < st.length) { n++; draw(); } else { playing = false; clearTimeout(auto); draw(); } };
    draw();
    el.onclick = (e) => {
      if (e.target.closest('[data-step]')) next();
      if (e.target.closest('[data-all2]')) { n = st.length; playing = false; clearTimeout(auto); draw(); }
      if (e.target.closest('[data-play]')) { playing = !playing; clearTimeout(auto); if (playing) tick(); draw(); }
    };
  }
  // Recall: blurred steps; say it, then reveal and mark
  function recall(k) {
    const x = exams[k]; const st = steps(x); let i = 0; const res = [];
    function draw() {
      if (i >= st.length) {
        const got = res.filter(Boolean).length;
        mount(el, html`${head(x, 'Recall')}<div class="card" style="text-align:center"><div class="ring" style="--p:${pct(got, st.length)};margin:10px auto"><div>${pct(got, st.length)}%</div></div><p>You recalled <b>${got}</b> of ${st.length} steps.</p><button class="btn primary" data-m="recall:${k}">Again</button></div>
          <h2 class="section">Steps you missed</h2><div class="stack">${st.map((s, j) => (res[j] ? '' : stepHTML(s, j, 'miss')))}</div>`);
        return;
      }
      mount(el, html`${head(x, 'Recall')}${phaseBar(st[i].ph)}<p class="muted">Say the next step out loud (or think it), then reveal it and be honest.</p>
        <div class="stack">${st.slice(Math.max(0, i - 2), i).map((s, j) => stepHTML(s, i - Math.min(i, 2) + j, res[i - Math.min(i, 2) + j] ? 'done' : 'miss'))}${stepHTML(st[i], i, 'hidden-text')}</div>
        <div class="row" style="margin-top:14px"><button class="btn primary" data-rev>${icon('eye')} Reveal</button></div>`);
    }
    draw();
    el.onclick = (e) => {
      if (e.target.closest('[data-rev]')) {
        el.querySelector('.hidden-text')?.classList.remove('hidden-text');
        e.target.closest('.row').innerHTML = `<button class="btn primary" data-r="1">I said it</button><button class="btn" data-r="0">I missed it</button>`;
      }
      const r = e.target.closest('[data-r]'); if (r) { res[i] = r.dataset.r === '1'; i++; draw(); }
    };
  }
  // Station: 5-minute timer, tick each step as you do it (like the examiner's sheet)
  function station(k) {
    const x = exams[k]; const st = steps(x); const done = new Set(); let left = 300; let started = false;
    function draw() {
      mount(el, html`${head(x, '5-minute station')}
        <div class="card spread section" style="margin-top:12px"><div class="ring" style="--p:${pct(300 - left, 300)}"><div id="sclock">${fmtTime(left)}</div></div>
          <div style="flex:1;min-width:220px"><p style="margin:0 0 8px">Perform on a friend (or say each step), then tap it here. The examiner ticks the same kind of list.</p><div class="row"><button class="btn primary" data-go2>${started ? icon('pause') : icon('play')} ${started ? 'Pause' : left < 300 ? 'Resume' : 'Start 5:00'}</button><button class="btn" data-end>Finish & score</button></div></div></div>
        <div class="stack">${st.map((s, i) => html`<button class="osce-step ${done.has(i) ? 'done' : ''}" data-tick="${i}" style="text-align:start;font:inherit;color:inherit;cursor:pointer;width:100%" aria-pressed="${done.has(i)}"><span class="n">${done.has(i) ? '✓' : i + 1}</span><span class="txt"><b>${s.t}</b></span><span class="muted small">${PHASES[s.ph]}</span></button>`)}</div>`);
    }
    function end() {
      clearInterval(timer); const p = pct(done.size, st.length);
      store.update(`osce:${bid}`, {}, (m) => { const h = m[x.name] || { best: 0 }; h.best = Math.max(h.best, p); h.last = p; m[x.name] = h; });
      store.addResult(bid, { id: store.uid(), at: Date.now(), title: `OSCE · ${x.name}`, mode: 'osce', n: st.length, right: done.size, secs: 300 - left, byLec: [] });
      if (circ) circ.res[circ.i] = { name: x.name, p, n: done.size, of: st.length };
      const last = circ && circ.i >= circ.ks.length - 1; const tot = last ? Math.round(circ.res.reduce((a, r) => a + r.p, 0) / circ.res.length) : 0;
      mount(el, html`${head(x, 'Result')}${last ? html`<section class="card section osce-sum"><h2 style="margin:0 0 10px">Circuit done · ${tot}% overall</h2><div class="stack">${circ.res.map((r) => html`<div class="spread"><span>${r.name} examination</span><b>${r.n}/${r.of} · ${r.p}%</b></div>`)}</div></section>` : ''}<div class="card" style="text-align:center"><div class="ring" style="--p:${p};margin:10px auto"><div>${p}%</div></div><p>${done.size} of ${st.length} steps in ${fmtTime(300 - left)}.</p><div class="row" style="justify-content:center">${circ && !last ? html`<button class="btn primary" data-cnext>${icon('right')} Next station: ${exams[circ.ks[circ.i + 1]].name}</button>` : html`<button class="btn primary" data-m="station:${k}">Try again</button>`}<button class="btn" data-m="learn:${k}">Learn it</button>${last ? html`<button class="btn" data-circ>${icon('refresh')} New circuit</button>` : ''}</div></div>
        <h2 class="section">Missed steps</h2><div class="stack">${st.map((s, i) => (done.has(i) ? '' : stepHTML(s, i, 'miss')))}</div>`);
    }
    draw();
    el.onclick = (e) => {
      const t = e.target.closest('[data-tick]'); if (t) { const i = +t.dataset.tick; done.has(i) ? done.delete(i) : done.add(i); t.classList.toggle('done'); t.querySelector('.n').textContent = done.has(i) ? '✓' : i + 1; }
      if (e.target.closest('[data-go2]')) {
        started = !started; clearInterval(timer);
        if (started) timer = setInterval(() => { left--; const c = $('#sclock', el); if (c) { c.textContent = fmtTime(left); c.closest('.ring').style.setProperty('--p', pct(300 - left, 300)); } if (left <= 0) { toast('Time! The examiner says “thank you”.'); end(); } }, 1000);
        const btn = e.target.closest('[data-go2]'); btn.innerHTML = started ? 'Pause' : 'Resume';
      }
      if (e.target.closest('[data-end]')) end();
    };
  }
  // Order it: put the shuffled steps (of one phase at a time) back in order
  function order(k) {
    const x = exams[k]; const st = steps(x).filter((s) => s.ph >= 1 && s.ph <= 3);
    let list = shuffle(st.map((s, i) => ({ ...s, i }))); let checked = false;
    function draw() {
      mount(el, html`${head(x, 'Order it')}<p class="muted">Put the Look → Feel → Move steps in exam order. Use the arrows (or drag on a computer), then check.</p>
        <ol class="stack" style="list-style:none;padding:0">${list.map((s, j) => html`<li class="osce-step ${checked ? (s.i === j ? 'done' : 'miss') : ''}" draggable="true" data-j="${j}"><span class="n">${j + 1}</span><span class="txt"><b>${s.t}</b>${checked && s.i !== j ? html`<br><span class="small muted">should be #${s.i + 1}</span>` : ''}</span><span class="row" style="gap:4px"><button class="btn sm icon-btn" data-up="${j}" aria-label="Move up">↑</button><button class="btn sm icon-btn" data-dn="${j}" aria-label="Move down">↓</button></span></li>`)}</ol>
        <div class="row end"><button class="btn" data-m="order:${k}">${icon('shuffle')} Reshuffle</button><button class="btn primary" data-chk>${icon('check')} Check order</button></div>`);
    }
    draw(); let drag = null;
    el.onclick = (e) => {
      const u = e.target.closest('[data-up]'), d = e.target.closest('[data-dn]');
      const sw = (a, b2) => { if (b2 < 0 || b2 >= list.length) return; [list[a], list[b2]] = [list[b2], list[a]]; checked = false; draw(); el.querySelector(`[data-j="${b2}"] button`)?.focus(); };
      if (u) sw(+u.dataset.up, +u.dataset.up - 1); if (d) sw(+d.dataset.dn, +d.dataset.dn + 1);
      if (e.target.closest('[data-chk]')) { checked = true; draw(); const ok = list.filter((s, j) => s.i === j).length; toast(`${ok} of ${list.length} in the right place`); }
    };
    el.ondragstart = (e) => { drag = +e.target.closest('[data-j]')?.dataset.j; };
    el.ondragover = (e) => e.preventDefault();
    el.ondrop = (e) => { e.preventDefault(); const t = e.target.closest('[data-j]'); if (t == null || drag == null) return; const [m] = list.splice(drag, 1); list.splice(+t.dataset.j, 0, m); checked = false; draw(); };
  }
  home();
  el.addEventListener('click', (e) => {
    const zf = (e.target.closest('[data-zoom]') || e.target.closest('.osce-clip img'))?.closest('.osce-clip');
    if (zf) { e.stopPropagation(); zoomClip(zf); return; }
    const cb = e.target.closest('[data-clip]');
    if (cb) {
      e.stopPropagation(); const c = clipById(cb.dataset.clip); if (!c) return;
      const box = cb.closest('.txt'); const fig = box.querySelector(`[data-fig="${c.id}"]`);
      if (fig) { fig.remove(); cb.setAttribute('aria-expanded', 'false'); return; }
      cb.closest('.osce-cbtns').insertAdjacentHTML('afterend', clipFig(c).s); cb.setAttribute('aria-expanded', 'true'); D.hydrate(box); return;
    }
    if (e.target.closest('[data-circ]')) { stop(); el.onclick = null; circ = { ks: shuffle(exams.map((x, i) => i)).slice(0, 3), i: 0, res: [] }; station(circ.ks[0]); window.scrollTo({ top: 0 }); return; }
    if (e.target.closest('[data-cnext]') && circ) { stop(); el.onclick = null; circ.i++; station(circ.ks[circ.i]); window.scrollTo({ top: 0 }); return; }
    const m = e.target.closest('[data-m]'); if (m) { stop(); circ = null; el.onclick = el.ondragstart = el.ondrop = el.ondragover = null; const [mode, k] = m.dataset.m.split(':'); ({ learn, recall, station, order, gallery })[mode](+k); window.scrollTo({ top: 0 }); }
    if (e.target.closest('[data-home]')) { el.onclick = el.ondragstart = el.ondrop = el.ondragover = null; home(); }
  }, true);
  return stop;
}
