// Teach me (#/teach, #/teach/<lecture code>[/<slide>]): one lecture taught in small steps, the way a tutor would,
// using only what is on the slides and in the site's notes.
//   learn  - one slide: its picture beside it, then its points revealed one at a time (tap, Space or →), its table,
//            the line to remember, the memory hack, the clinical link and its "ask yourself" questions
//   check  - right after: an AI practice question written from that slide (one not done yet first, wherever it was
//            answered; the answer counts as done in AI practice, mistakes and progress too); else the slide's self-test question;
//            else a fill-the-gap line made from the slide's own bold words
//   recap  - every five slides: active recall (say each slide's key line, then tap to see it)
// An outline (slide list) lets you jump anywhere. Progress per lecture in teach:<bid>.
import * as D from '../data.js';
import * as store from '../store.js';
import { html, mount, icon, on, rich, shuffle } from '../ui.js';
import { block, aiQuestions, questions } from './common.js';
import * as cont from '../cont.js';
import { contStrip } from './continue.js';
import { lfMount, lfApply } from '../lecfilter.js';

const KEY = (bid) => `teach:${bid}`;
const plain = (s) => String(s || '').replace(/\*\*/g, '');
const SKIP = /^(Thank|References?\b|Contents|End of lecture|Opening images)/i;
const bolds = (s) => [...String(s || '').matchAll(/\*\*(.+?)\*\*/g)].map((m) => m[1].trim()).filter((w) => w.length > 2 && w.length < 40);

export async function render(el, params) {
  const [b, notes, ai, bank] = await Promise.all([block(), D.data('notes'), aiQuestions(), questions()]);
  const bid = b.block.id; const lecs = b.lectures.filter((l) => notes?.[l.code]?.slides?.some((s) => s.b?.length || s.one));
  const prog = store.get(KEY(bid), {});
  const code = params[0] && lecs.some((l) => l.code === params[0]) ? params[0] : null;
  if (!code) return chooser(el, b, lecs, notes, prog);
  const nBank = bank.filter((q) => String(q.lec).split(/\s*\+\s*/).some((c) => code.split('+').map((x) => x.trim()).includes(c))).length;

  const lec = lecs.find((l) => l.code === code);
  const slides = notes[code].slides.filter((s) => (s.b?.length || s.one || s.table) && !SKIP.test(plain(s.t)));
  const parts = code.split('+').map((s) => s.trim());
  const qOf = (s) => ai.filter((q) => parts.includes(q.lec) && q.src?.s === s.s);
  // the slide's question: one you have not answered anywhere yet, then one you missed last time, then any
  const pickQ = (s) => { const all = qOf(s); if (!all.length) return null; const qst = store.qstat(bid); const fresh = all.filter((q) => !qst[q.id]?.a); const wrong = all.filter((q) => qst[q.id]?.wrongLast); const p = fresh.length ? fresh : wrong.length ? wrong : all; return p[(st.i * 7) % p.length]; };
  const img = (s) => { const m = D.manifest()?.img || {}; const c = code.replace(/\./g, '-').replace(/\s/g, ''); return [`sl_${c}_${s.s}.webp`, `ai_${c}_${s.s}.webp`].find((n) => m[n]) || null; };
  // The real lecture slide, rendered from the lecture PDF at screen sharpness (page = slide number). The small
  // picture shows at once; the sharp page covers it when ready, and the next slide is prepared in the background.
  const slideFile = D.files().find((f) => f.cat === 'Lecture slides' && /\.pdf$/i.test(f.name) && String(f.lec || '').split(',').includes(parts[0]));
  const sharp = new Map(); let R = null;
  const pdfDoc = async () => { R ||= await import('./reader.js'); return R.lecturePdf(slideFile.id, !!slideFile.gz); };
  const figW = () => Math.min(2600, Math.round(Math.max(700, el.querySelector('.teach-fig')?.clientWidth || 900) * Math.max(1, devicePixelRatio || 1) * 1.5));
  const render1 = async (n) => { if (!slideFile) return null; if (!sharp.has(n)) sharp.set(n, pdfDoc().then((doc) => (n <= doc.numPages ? R.pageImage(doc, n, figW()) : null)).catch(() => null)); return sharp.get(n); };
  const sharpen = async (n, then) => { const r = await render1(n); const fig = el.querySelector(`.teach-fig[data-pg="${n}"]`); if (r && fig && !fig.querySelector('.teach-sharp')) { const im = new Image(); im.className = 'teach-sharp'; im.alt = `Slide ${n}`; im.src = r.url; im.onload = () => fig.classList.add('is-sharp'); fig.querySelector('.teach-zoom').append(im); } if (then) render1(then); };
  // every bold term of the lecture: the wrong choices of a fill-the-gap line
  const allBold = [...new Set(slides.flatMap((s) => [...(s.b || []), s.one || ''].flatMap(bolds)))];
  const gapOf = (s) => {
    const lines = [s.one, ...(s.b || [])].filter((x) => bolds(x).length);
    for (const line of lines) { const w = bolds(line).sort((x, y) => y.length - x.length)[0]; const pool = allBold.filter((x) => x.toLowerCase() !== w.toLowerCase() && !line.toLowerCase().includes(x.toLowerCase())); if (pool.length >= 3) return { line: line.replace(`**${w}**`, '▁▁▁▁▁'), ans: w, ch: shuffle([w, ...shuffle(pool).slice(0, 3)]) }; }
    return null;
  };
  // steps: learn, check, learn, check … with a recap after every fifth slide
  const steps = []; slides.forEach((s, k) => { steps.push({ t: 'learn', s }); steps.push({ t: 'check', s }); if ((k + 1) % 5 === 0 || k === slides.length - 1) steps.push({ t: 'recap', from: Math.max(0, k - 4), to: k }); });
  steps.push({ t: 'end' });
  const st = prog[code] || { i: 0, right: 0, seen: 0 }; if (st.i >= steps.length) st.i = 0;
  if (params[1]) { const k = steps.findIndex((x) => x.t === 'learn' && String(x.s.s) === params[1]); if (k >= 0) st.i = k; }
  const save = () => { prog[code] = st; store.set(KEY(bid), prog); const sl = steps[st.i]?.s; if (st.done && steps[st.i]?.t === 'end') cont.clearTeach(bid, code); else cont.saveTeach(bid, { code, title: lec.title, slide: sl ? slides.indexOf(sl) + 1 : slides.length, n: slides.length }); };
  const paced = store.get('ui:teachPace', true); let pace = paced; let big = store.get('ui:teachBig', false);
  let answered = null; let shown = 0; let outline = false; const gaps = new Map();

  // the pieces of a slide, shown one at a time when "one point at a time" is on
  const pieces = (s) => [...(s.b || []).map((x) => ({ k: 'pt', x })), ...(s.table ? [{ k: 'table', x: s.table }] : []), ...(s.one ? [{ k: 'one', x: s.one }] : []), ...(s.hack ? [{ k: 'hack', x: s.hack }] : []), ...(s.clin ? [{ k: 'clin', x: s.clin }] : [])];
  const piece = (p) => {
    if (p.k === 'pt') return html`<li class="tp-pt">${rich(String(p.x).replace(/^\s*[•·-]\s*/, ''))}</li>`;
    if (p.k === 'table') return html`<li class="tp-tab"><div class="scroll"><table class="cmptable"><thead><tr>${p.x[0].map((c) => html`<th>${rich(c)}</th>`)}</tr></thead><tbody>${p.x[1].map((r) => html`<tr>${r.map((c, j) => (j ? html`<td>${rich(c)}</td>` : html`<th scope="row">${rich(c)}</th>`))}</tr>`)}</tbody></table></div></li>`;
    if (p.k === 'one') return html`<li class="teach-one"><b>Remember:</b> ${rich(p.x)}</li>`;
    if (p.k === 'hack') return html`<li class="teach-hack">${icon('spark')} <span><b>Memory hack:</b> ${rich(p.x)}</span></li>`;
    return html`<li class="teach-clin">${icon('steth')} <span><b>In the clinic:</b> ${rich(p.x)}</span></li>`;
  };

  const draw = () => {
    const step = steps[st.i]; const n = slides.length; const at = step.s ? slides.indexOf(step.s) + 1 : n;
    const pc = Math.round((st.i / (steps.length - 1)) * 100);
    const head = html`<div class="teach-top"><a href="#/teach" class="btn ghost sm">${icon('left')} All lectures</a><div class="teach-bar" role="progressbar" aria-valuenow="${pc}" aria-valuemin="0" aria-valuemax="100" aria-label="Progress"><i style="width:${pc}%"></i></div><span class="small muted">${Math.min(at, n)} / ${n}</span><button class="btn ghost sm" data-outline aria-expanded="${outline}">${icon('menu')} Slides</button></div>
      <p class="eyebrow" style="margin:14px 0 4px">${code} · ${lec.title}</p>
      ${outline ? html`<nav class="teach-outline card" aria-label="Slides"><div class="spread"><b>Jump to a slide</b><label class="small"><input type="checkbox" data-pace ${pace ? 'checked' : ''}> One point at a time</label></div><ol>${slides.map((s, k) => html`<li><button data-jump="${k}" class="${s === step.s ? 'cur' : ''}"><span class="muted small">${s.s}</span> ${plain(s.t)}</button></li>`)}</ol></nav>` : ''}`;
    let body;
    if (step.t === 'learn') {
      const s = step.s; const im = img(s); const P = pieces(s); const upto = pace ? Math.max(1, shown) : P.length; const more = upto < P.length;
      const pic = im || slideFile;
      body = html`<article class="card teach-card teach-learn fade-in ${pic ? (s.table || big ? 'has-img stack' : 'has-img') : ''} ${big ? 'big' : ''}"><span class="pill">Slide ${s.s} · learn</span><h2 class="teach-h">${plain(s.t)}</h2>
        <div class="teach-cols">${pic ? html`<figure class="teach-fig" data-pg="${s.s}"><button class="teach-zoom" data-zoom="${s.s}" aria-label="Open the slide full screen">${im ? html`<img class="teach-img" data-img="${im}" alt="Slide ${s.s} of ${code}">` : html`<span class="teach-ph">Loading the slide…</span>`}</button><figcaption class="small muted spread"><span>Slide ${s.s} from the lecture · tap to open it full screen</span>${s.table ? '' : html`<button class="btn ghost sm" data-big>${big ? 'Slide beside the points' : 'Bigger slide'}</button>`}</figcaption></figure>` : ''}
        <div><ol class="teach-pts" aria-live="polite">${P.slice(0, upto).map(piece)}</ol>
          ${more ? html`<div class="row teach-more"><button class="btn" data-more>${icon('right')} Next point <span class="small muted">(${upto}/${P.length})</span></button><button class="btn ghost sm" data-allpts>Show all</button></div>` : ''}
          ${!more && s.self?.length ? html`<div class="teach-self"><b class="small">Ask yourself</b>${s.self.map(([q, a]) => html`<button class="teach-flip" data-flip><span>${plain(q)}</span><span class="ans">${rich(a)}</span></button>`)}</div>` : ''}</div></div>
        <div class="row teach-go"><button class="btn" data-back ${st.i ? '' : 'disabled'}>${icon('left')} Back</button>${more ? html`<button class="btn ghost" data-next>Skip to the check</button>` : html`<button class="btn primary" data-next>Got it, check me ${icon('right')}</button>`}<a class="btn ghost" href="#/lecture/${encodeURIComponent(code)}/${s.s}">Open in the notes</a></div></article>`;
    } else if (step.t === 'check') {
      const s = step.s; const q = answered?.q || pickQ(s); const self = s.self?.[0];
      if (q) {
        const ch = answered?.order || shuffle(q.ch.map((c) => c[0]));
        if (!answered) answered = { q, order: ch, pick: null };
        body = html`<article class="card teach-card fade-in"><span class="pill test">Quick check · slide ${s.s}</span><h2 class="teach-q">${q.stem}</h2>
          <div class="teach-ch">${ch.map((L) => { const c = q.ch.find((x) => x[0] === L); const pk = answered.pick; const cls = pk ? (L === q.key ? 'ok' : L === pk ? 'bad' : '') : ''; return html`<button class="teach-opt ${cls}" data-pick="${L}" ${pk ? 'disabled' : ''}>${c[1]}</button>`; })}</div>
          ${answered.pick ? html`<div class="teach-why ${answered.pick === q.key ? 'ok' : 'bad'}"><b>${answered.pick === q.key ? 'Right.' : 'Not quite.'}</b> ${q.why}${answered.pick !== q.key && q.wrong?.[answered.pick] ? html`<br><span class="small">Your choice: ${q.wrong[answered.pick]}</span>` : ''}</div>
          <div class="row teach-go"><button class="btn" data-reread>${icon('left')} Read the slide again</button><button class="btn primary" data-next>Next ${icon('right')}</button></div>` : html`<p class="small muted" style="margin-top:10px">An AI practice question written from this slide. Your answer counts in AI practice questions too.</p>`}</article>`;
      } else if (self) {
        body = html`<article class="card teach-card fade-in"><span class="pill test">Quick check · slide ${s.s}</span><h2 class="teach-q">${plain(self[0])}</h2>
          ${answered?.shown ? html`<div class="teach-why"><b>Answer:</b> ${rich(self[1])}</div><p class="small muted">Did you have it?</p><div class="row teach-go"><button class="btn" data-self="0">Not yet</button><button class="btn primary" data-self="1">I knew it ${icon('right')}</button></div>`
          : html`<p class="muted">Say the answer in your head, then check.</p><div class="row teach-go"><button class="btn primary" data-show>Show the answer</button><button class="btn ghost" data-next>Skip</button></div>`}</article>`;
      } else {
        if (!gaps.has(s)) gaps.set(s, gapOf(s)); const g = gaps.get(s);
        if (!g) { st.i++; save(); return draw(); }
        const pk = answered?.gap;
        body = html`<article class="card teach-card fade-in"><span class="pill test">Fill the gap · slide ${s.s}</span><h2 class="teach-q">${rich(g.line)}</h2>
          <div class="teach-ch two">${g.ch.map((c) => html`<button class="teach-opt ${pk ? (c === g.ans ? 'ok' : c === pk ? 'bad' : '') : ''}" data-gap="${c}" ${pk ? 'disabled' : ''}>${c}</button>`)}</div>
          ${pk ? html`<div class="teach-why ${pk === g.ans ? 'ok' : 'bad'}"><b>${pk === g.ans ? 'Right.' : `It is “${g.ans}”.`}</b> The line is from slide ${s.s}.</div><div class="row teach-go"><button class="btn primary" data-next>Next ${icon('right')}</button></div>` : html`<p class="small muted" style="margin-top:10px">A line from the slide with one key word taken out.</p>`}</article>`;
      }
    } else if (step.t === 'recap') {
      const ss = slides.slice(step.from, step.to + 1).filter((s) => s.one || s.b?.[0]);
      body = html`<article class="card teach-card fade-in teach-recap"><span class="pill ok">Recap · slides ${slides[step.from].s}–${slides[step.to].s}</span><h2 class="teach-h">Say it before you see it</h2>
        <p class="small muted">For each slide, say its key line out loud, then tap to check.</p>
        <ol>${ss.map((s) => html`<li><button class="teach-flip wide" data-flip><span><b>${plain(s.t)}</b></span><span class="ans">${rich(s.one || s.b[0])}</span></button></li>`)}</ol>
        <div class="row teach-go"><button class="btn" data-flipall>Show all</button><button class="btn primary" data-next>Carry on ${icon('right')}</button></div></article>`;
    } else {
      st.done = true; save();
      body = html`<article class="card teach-card fade-in" style="text-align:center"><h2>Lecture done</h2><p class="muted">${n} slides learnt${st.seen ? ` · ${st.right} of ${st.seen} checks right` : ''}.</p>
        <div class="row" style="justify-content:center"><a class="btn primary" href="#/aiq/${encodeURIComponent(parts[0])}">${icon('spark')} AI questions on it</a>${nBank ? html`<a class="btn" href="#/practice/${encodeURIComponent(code)}">${icon('quiz')} Past-paper questions (${nBank})</a>` : ''}<a class="btn" href="#/mindmap/${encodeURIComponent(code)}">${icon('route')} Its mind map</a><a class="btn" href="#/flashcards">${icon('cards')} Flashcards</a><button class="btn ghost" data-restart>Start again</button></div></article>`;
    }
    mount(el, html`${head}${body}`); D.hydrate?.(el);
    if (step.t === 'learn' && slideFile) { const nx = slides[slides.indexOf(step.s) + 1]; sharpen(step.s.s, nx?.s); }
  };
  const go = (i) => { answered = null; shown = 1; st.i = Math.max(0, Math.min(steps.length - 1, i)); save(); draw(); el.querySelector('.teach-card')?.scrollIntoView({ block: 'nearest' }); };
  const next = () => go(st.i + 1);
  on(el, 'click', '[data-next]', next);
  on(el, 'click', '[data-back]', () => { let i = st.i - 1; while (i > 0 && steps[i].t !== 'learn') i--; go(i); });
  on(el, 'click', '[data-reread]', () => go(st.i - 1));
  on(el, 'click', '[data-more]', () => { shown = Math.max(1, shown) + 1; draw(); });
  on(el, 'click', '[data-allpts]', () => { shown = 999; draw(); });
  on(el, 'click', '[data-pick]', (e, t) => { if (!answered?.q || answered.pick) return; const q = answered.q; answered.pick = t.dataset.pick; const ok = answered.pick === q.key; st.seen++; if (ok) st.right++;
    // the same answer the AI practice page would record: done, mistakes notebook, daily goal, progress
    store.recordAnswer(bid, q.id, ok); store.logAnswer(bid, { q: q.id, ok, conf: null, neg: store.isNegative(q.stem), chg: false, secs: 0, lec: q.lec });
    save(); draw(); });
  on(el, 'click', '[data-gap]', (e, t) => { if (answered?.gap) return; const g = gaps.get(steps[st.i].s); answered = { gap: t.dataset.gap }; st.seen++; if (t.dataset.gap === g.ans) st.right++; save(); draw(); });
  on(el, 'click', '[data-show]', () => { answered = { shown: true }; draw(); });
  on(el, 'click', '[data-self]', (e, t) => { st.seen++; if (t.dataset.self === '1') st.right++; next(); });
  on(el, 'click', '[data-flip]', (e, t) => t.classList.toggle('open'));
  on(el, 'click', '[data-flipall]', () => { for (const f of el.querySelectorAll('[data-flip]')) f.classList.add('open'); });
  on(el, 'click', '[data-outline]', () => { outline = !outline; draw(); });
  on(el, 'click', '[data-jump]', (e, t) => { outline = false; go(steps.findIndex((x) => x.t === 'learn' && x.s === slides[+t.dataset.jump])); });
  on(el, 'change', '[data-pace]', (e, t) => { pace = t.checked; store.set('ui:teachPace', pace); draw(); });
  on(el, 'click', '[data-zoom]', (e, t) => openSlide(+t.dataset.zoom));
  on(el, 'click', '[data-big]', () => { big = !big; store.set('ui:teachBig', big); sharp.clear(); draw(); });
  on(el, 'click', '[data-restart]', () => { Object.assign(st, { i: 0, right: 0, seen: 0, done: false }); save(); go(0); });
  // full screen: the slide as big as the screen allows, sharp, with zoom (buttons, ctrl + wheel, double tap) and
  // ‹ › to look at the slides around it. Esc or Close shuts it.
  const openSlide = async (n0) => {
    const nPages = slideFile ? await pdfDoc().then((d) => d.numPages).catch(() => 0) : 0;
    let n = n0; let z = 1; const cache = new Map();
    const d = document.createElement('dialog'); d.className = 'slide-lb';
    d.innerHTML = `<div class="slb-bar"><b class="slb-t"></b><span class="slb-sp"></span><button class="btn sm" data-lz="-1" aria-label="Zoom out">−</button><span class="slb-z small">100%</span><button class="btn sm" data-lz="1" aria-label="Zoom in">+</button><button class="btn sm" data-lfit>Fit</button>${nPages ? '<button class="btn sm" data-lp="-1" aria-label="Previous slide">‹</button><button class="btn sm" data-lp="1" aria-label="Next slide">›</button>' : ''}<button class="btn sm primary" data-lclose>Close</button></div><div class="slb-stage"><img alt=""></div>`;
    document.body.append(d); d.showModal(); const stage = d.querySelector('.slb-stage'); const img = d.querySelector('img');
    const fit = (w, h) => Math.min(stage.clientWidth - 24, (stage.clientHeight - 24) * (w / h));
    const show = async () => {
      d.querySelector('.slb-t').textContent = `${code} · slide ${n}${nPages ? ` of ${nPages}` : ''}`; d.querySelector('.slb-z').textContent = Math.round(z * 100) + '%';
      let r = null;
      if (slideFile && nPages) { const doc = await pdfDoc(); const pg = await doc.getPage(n); const v = pg.getViewport({ scale: 1 }); const cssW = fit(v.width, v.height) * z; const px = Math.min(5200, Math.round(cssW * Math.max(1, devicePixelRatio || 1)));
        const k = n + ':' + Math.round(px / 200); if (!cache.has(k)) cache.set(k, R.pageImage(doc, n, px)); img.style.width = cssW + 'px'; r = await cache.get(k); }
      else { const sl = slides.find((x) => x.s === n); const src0 = el.querySelector(`.teach-fig[data-pg="${n}"] img`)?.src; if (src0) { img.src = src0; await img.decode().catch(() => {}); img.style.width = fit(img.naturalWidth || 16, img.naturalHeight || 9) * z + 'px'; } void sl; return; }
      if (r && d.open) img.src = r.url;
    };
    const close = () => { d.close(); d.remove(); for (const p of cache.values()) p.then((r) => r && URL.revokeObjectURL(r.url)).catch(() => {}); };
    d.addEventListener('close', () => d.remove());
    d.addEventListener('click', (e) => { const b2 = e.target.closest('button');
      if (b2?.dataset.lz) { z = Math.max(0.5, Math.min(4, z * (b2.dataset.lz === '1' ? 1.25 : 0.8))); show(); }
      else if (b2?.hasAttribute('data-lfit')) { z = 1; show(); }
      else if (b2?.dataset.lp) { n = Math.max(1, Math.min(nPages, n + +b2.dataset.lp)); z = 1; show(); }
      else if (b2?.hasAttribute('data-lclose') || e.target === stage) close(); });
    img.addEventListener('dblclick', () => { z = z > 1 ? 1 : 2; show(); });
    stage.addEventListener('wheel', (e) => { if (!e.ctrlKey) return; e.preventDefault(); z = Math.max(0.5, Math.min(4, z * (e.deltaY < 0 ? 1.1 : 0.9))); clearTimeout(stage._t); d.querySelector('.slb-z').textContent = Math.round(z * 100) + '%'; img.style.width = (parseFloat(img.style.width) || 800) * (e.deltaY < 0 ? 1.1 : 0.9) + 'px'; stage._t = setTimeout(show, 250); }, { passive: false });
    d.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight' && nPages) { n = Math.min(nPages, n + 1); z = 1; show(); } else if (e.key === 'ArrowLeft' && nPages) { n = Math.max(1, n - 1); z = 1; show(); } else if (e.key === '+' || e.key === '=') { z = Math.min(4, z * 1.25); show(); } else if (e.key === '-') { z = Math.max(0.5, z * 0.8); show(); } });
    show();
  };
  const key = (e) => {
    if (e.target.closest('input,textarea,select') || document.querySelector('dialog[open]')) return;
    if (e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ') { const b2 = el.querySelector('[data-more]') || el.querySelector('[data-next]'); if (b2) { e.preventDefault(); b2.click(); } }
    else if (e.key === 'ArrowLeft') { const b2 = el.querySelector('[data-back]:not([disabled])'); if (b2) { e.preventDefault(); b2.click(); } }
  };
  document.addEventListener('keydown', key);
  shown = 1; draw();
  return () => { document.removeEventListener('keydown', key); for (const p of sharp.values()) p.then((r) => r && URL.revokeObjectURL(r.url)).catch(() => {}); };
}

function chooser(el, b, lecs, notes, prog) {
  const cont = lecs.filter((l) => prog[l.code]?.i > 0 && !prog[l.code]?.done);
  const weeks = [...new Set(lecs.map((l) => l.week).filter(Boolean))].sort((x, y) => x - y);
  const other = lecs.filter((l) => !l.week);
  const size = (l) => notes[l.code].slides.filter((s) => (s.b?.length || s.one || s.table) && !SKIP.test(plain(s.t))).length;
  const tile = (l) => { const p = prog[l.code]; const n = size(l); const steps = n * 2 + Math.ceil(n / 5) + 1; const pc = p?.done ? 100 : Math.round(((p?.i || 0) / steps) * 100);
    return html`<a class="card link tcard" data-lf="${l.code}" href="#/teach/${encodeURIComponent(l.code)}"><span class="spread"><span class="pill">${l.code}</span><span class="small muted">${n} slides · ~${Math.max(5, Math.round(n * 0.6))} min</span></span><b>${l.title}</b>
      <span class="tcbar"><i style="width:${pc}%"></i></span>${p?.done ? html`<span class="small ok">${icon('check')} Done${p.seen ? ` · ${p.right}/${p.seen} right` : ''}</span>` : p?.i ? html`<span class="small muted">${pc}% · carry on</span>` : html`<span class="small muted">Start</span>`}</a>`; };
  mount(el, html`<div class="phead"><h1>Teach me</h1><p class="muted">A lecture taught to you from its slides: the slide picture, its points one at a time, then a quick check, and a recall recap every five slides. Use → or Space to move on.</p></div>
    ${contStrip(b.block.id, { here: '' })}
    <ol class="teach-how section"><li><b>Learn</b><span>The slide and its points, one by one</span></li><li><b>Check</b><span>A question on that slide straight away</span></li><li><b>Recall</b><span>Say the key lines before you see them</span></li></ol>
    <div id="lfbar"></div><p class="muted section" data-lfempty hidden>No lecture matches this filter.</p>
    ${cont.length ? html`<section class="section" data-lfsec><h2>Carry on</h2><div class="tgrid">${cont.map(tile)}</div></section>` : ''}
    ${weeks.map((w) => html`<section class="section" data-lfsec><h2>Week ${w}</h2><div class="tgrid">${lecs.filter((l) => l.week === w).map(tile)}</div></section>`)}
    ${other.length ? html`<section class="section" data-lfsec><h2>Other lectures</h2><div class="tgrid">${other.map(tile)}</div></section>` : ''}`);
  lfMount(el.querySelector('#lfbar'), b, lecs.map((l) => l.code), () => lfApply(el, b)); lfApply(el, b);
}
