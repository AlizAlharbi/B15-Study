// Teach me (#/teach, #/teach/<lecture code>[/<slide>], #/teach/review): one lecture taught in small steps, the way a
// good tutor would, using only what is on the slides, in the site's notes and in the AI practice questions written
// from those slides. The lecture is split into sections of five slides, and each section runs:
//   warm   - a guess before the section is taught (the pretesting effect: trying first, even wrongly, makes the
//            answer stick better once it is taught). A guess is not recorded anywhere.
//   learn  - one slide: the real slide beside it, its points revealed one at a time (tap, Space or →), its table,
//            the line to remember, the memory hack, the clinical link, "ask yourself" cards and "Teach it back"
//            (say it in your own words, then compare with the slide, or let B15 AI check it)
//   check  - right after each slide: a question on it, with "how sure are you?" first. An AI practice question
//            (not done yet first; the answer counts in AI practice, mistakes and progress too), else the slide's
//            self-test question, else a fill-the-gap line made from the slide's own bold words
//   recap  - say each slide's key line before you see it, then mark it had / missed; two shaky slides from
//            earlier sections are mixed in
//   retry  - the slides missed in this section are asked again in another form until right (at most twice)
// At the end: a brain dump (write all you remember, then tick the key lines you had) and a summary.
// Every slide that was checked joins a spaced-review deck (trev:<bid>): back the next day, then after 3, 7, 14,
// 30 and 60 days while you keep getting it right, and back to the next day when you miss it. #/teach/review runs
// the slides that are due, mixed across lectures. Progress per lecture in teach:<bid>.
import * as D from '../data.js';
import * as store from '../store.js';
import { html, mount, icon, on, rich, shuffle, localISO, parseDay, fmtDay, fmtSize } from '../ui.js';
import { block, aiQuestions, questions } from './common.js';
import * as cont from '../cont.js';
import { contStrip } from './continue.js';
import { lfMount, lfApply } from '../lecfilter.js';
import { foldSections, currentWeek } from '../fold.js';

const KEY = (bid) => `teach:${bid}`;
const RKEY = (bid) => `trev:${bid}`;
const CH = 5; // slides per section
const INT = [1, 3, 7, 14, 30, 60]; // days until the next review, by level
const plain = (s) => String(s || '').replace(/\*\*/g, '');
const SKIP = /^(Thank|References?\b|Contents|End of lecture|Opening images)/i;
const bolds = (s) => [...String(s || '').matchAll(/\*\*(.+?)\*\*/g)].map((m) => m[1].trim()).filter((w) => w.length > 2 && w.length < 40 && !/\bQ\d+\b|\bslides?\b/i.test(w));
// overview slides are taught but are not worth reviewing days later
const META = /^(What this lecture covers|(Learning |Lecture )?objectives\b|Outline\b|Contents\b)/i;
const worth = (s) => !!keyLine(s) && !META.test(plain(s.t));
const usable = (notes, code) => (notes?.[code]?.slides || []).filter((s) => (s.b?.length || s.one || s.table) && !SKIP.test(plain(s.t)));
const keyLine = (s) => s.one || s.b?.[0] || '';
const partsOf = (code) => String(code).split('+').map((x) => x.trim());
const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return localISO(d); };
const stepCount = (n) => n * 2 + Math.ceil(n / CH) * 3 + 2;

let EVE = null; // the day before the final written exam: no review is put off past it
// ----- the spaced-review deck: "<code>|<slide>" -> { l: level, due: 'YYYY-MM-DD', n: reviews done, at }
export function deck(bid) { const m = store.get(RKEY(bid), {}); return m && typeof m === 'object' && !Array.isArray(m) ? m : {}; }
/** review = true: a spaced review (right moves the slide up a level). false: a check while learning, which only
 *  puts the slide in the deck (first review tomorrow) or, when missed, brings it back to tomorrow. */
function grade(bid, code, s, ok, review = false) {
  if (typeof s === 'object') { if (!worth(s)) return; s = s.s; }
  store.update(RKEY(bid), {}, (m) => {
    if (!m || typeof m !== 'object' || Array.isArray(m)) m = {};
    const id = `${code}|${s}`; const had = m[id]; const c = had ? { ...had } : { l: 0, due: addDays(1), n: 0 };
    if (review) { c.n = (c.n || 0) + 1; if (ok) { c.l = Math.min(INT.length - 1, (c.l || 0) + 1); c.due = addDays(INT[c.l]); if (EVE && c.due > EVE && addDays(1) <= EVE) c.due = EVE; } else { c.l = 0; c.due = addDays(1); } }
    else if (!ok) { c.l = 0; if (!c.due || c.due > addDays(1)) c.due = addDays(1); }
    c.at = Date.now(); m[id] = c; return m;
  });
}
/** The cards due today or earlier, oldest first, taken in turn from each lecture so a review mixes lectures. */
export function dueCards(bid, notes) {
  const t = localISO(); const all = Object.entries(deck(bid)).filter(([id, c]) => c?.due && c.due <= t).map(([id, c]) => { const k = id.lastIndexOf('|'); return { id, code: id.slice(0, k), s: +id.slice(k + 1), ...c }; })
    .filter((c) => !notes || usable(notes, c.code).some((x) => x.s === c.s)).sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : a.l - b.l));
  const by = new Map(); for (const c of all) { if (!by.has(c.code)) by.set(c.code, []); by.get(c.code).push(c); }
  const out = []; const qs = [...by.values()]; while (qs.some((q) => q.length)) for (const q of qs) if (q.length) out.push(q.shift());
  return out;
}
export const dueCount = (bid) => { const t = localISO(); return Object.values(deck(bid)).filter((c) => c?.due && c.due <= t).length; };

// ----- the question for a slide, in one of four forms
function kit(notes, ai, bid) {
  const pools = new Map();
  const pool = (code) => { if (!pools.has(code)) pools.set(code, [...new Set(usable(notes, code).flatMap((s) => [...(s.b || []), s.one || ''].flatMap(bolds)))]); return pools.get(code); };
  const qOf = (code, s) => { const p = partsOf(code); return ai.filter((q) => p.includes(q.lec) && q.src?.s === s.s); };
  // an AI question you have not answered anywhere yet, then one you missed last time, then any; never one in `avoid`
  const pickQ = (code, s, avoid = []) => { const all = qOf(code, s).filter((q) => !avoid.includes(q.id)); if (!all.length) return null; const qst = store.qstat(bid); const fresh = all.filter((q) => !qst[q.id]?.a); const wrong = all.filter((q) => qst[q.id]?.wrongLast); const p = fresh.length ? fresh : wrong.length ? wrong : all; return p[Math.floor(Math.random() * p.length)]; };
  // A key word is only taken out of a line that still says enough to work it out, never a heading ("5. **Management**: …"),
  // and the other choices look like the answer (numbers with numbers, similar length), so shape alone does not give it away.
  const FILLER = /^(verb|noun|definitions?|within|and|or|not|no|yes|all|both|only|slide|note|example|main|other|same)$/i;
  const gapOf = (code, s) => {
    const found = [];
    for (const line of [s.one, ...(s.b || [])].filter(Boolean)) for (const w of bolds(line)) {
      const [pre, post = ''] = line.split(`**${w}**`); const rest = plain(pre + ' ' + post);
      if (w.length < 3 || FILLER.test(w.trim()) || (/^\W*\d*\W*$/.test(plain(pre)) && /^\s*[:=–—-]/.test(post))) continue;
      if ((rest.match(/[A-Za-z]{3,}/g) || []).length < 4 || rest.toLowerCase().includes(w.toLowerCase())) continue;
      found.push([line, w]);
    }
    const dig = (x) => /\d/.test(x); const wc = (x) => x.trim().split(/\s+/).length;
    for (const [line, w] of shuffle(found)) {
      const lw = w.toLowerCase(); const text = plain(line).toLowerCase();
      const pl = pool(code).filter((x) => { const lx = x.toLowerCase(); return x.length > 2 && !FILLER.test(x) && !lx.includes(lw) && !lw.includes(lx) && !text.includes(lx); })
        .map((x) => [x, (dig(x) !== dig(w) ? 6 : 0) + Math.abs(wc(x) - wc(w)) * 2 + Math.abs(x.length - w.length) / 6 + Math.random()]).sort((a, c) => a[1] - c[1]).slice(0, 3).map((x) => x[0]);
      if (pl.length >= 3) return { line: line.replace(`**${w}**`, '▁▁▁▁▁'), ans: w, ch: shuffle([w, ...pl]) };
    }
    return null;
  };
  /** forms = the order to try: q (AI question), self (the slide's own question), gap, recall (say the key line) */
  const unit = (code, s, { forms = ['q', 'self', 'gap', 'recall'], avoid = [] } = {}) => {
    for (const f of forms) {
      if (f === 'q') { const q = pickQ(code, s, avoid); if (q) return { kind: 'q', q, order: shuffle(q.ch.map((c) => c[0])), code, s }; }
      if (f === 'gap') { const g = gapOf(code, s); if (g) return { kind: 'gap', g, code, s }; }
      if (f === 'self' && s.self?.length) { const qa = s.self[Math.floor(Math.random() * s.self.length)]; if (plain(qa[1]).trim()) return { kind: 'self', qa, code, s }; }
      if (f === 'recall' && keyLine(s)) return { kind: 'recall', code, s };
    }
    return null;
  };
  return { unit, qOf };
}
const resolved = (u) => !!u && (u.kind === 'q' || u.kind === 'gap' ? !!u.pick : u.ok != null);
const isRight = (u) => (u.kind === 'q' ? u.pick === u.q.key : u.kind === 'gap' ? u.pick === u.g.ans : !!u.ok);

const CONF = [['sure', 'Sure'], ['unsure', 'Not sure'], ['guess', 'Guess']];
/** The question itself and, once answered, what was right and why. opts.conf asks "how sure?" first. */
function unitHTML(u, { conf = false, primer = false } = {}) {
  const done = resolved(u); const ok = done && isRight(u);
  const confRow = conf && !done ? html`<div class="teach-conf" role="group" aria-label="How sure are you?"><span class="small muted">How sure are you?</span>${CONF.map(([k, t]) => html`<button class="chip" data-conf="${k}" aria-pressed="${u.conf === k}">${t}</button>`)}</div>` : '';
  const surprise = done && !ok && u.conf === 'sure' ? html`<p class="teach-flag">${icon('spark')} <span>You were sure and it was wrong. These surprises are the easiest mistakes to fix for good: read the right answer twice and say why it is right.</span></p>` : done && ok && u.conf === 'guess' ? html`<p class="small muted">Right, but it was a guess, so this slide comes back soon.</p>` : '';
  if (u.kind === 'q') {
    const q = u.q;
    return html`${confRow}<h2 class="teach-q">${q.stem}</h2>
      <div class="teach-ch">${u.order.map((L, i) => { const c = q.ch.find((x) => x[0] === L); const cls = done ? (L === q.key ? 'ok' : L === u.pick ? 'bad' : '') : ''; return html`<button class="teach-opt ${cls}" data-pick="${L}" ${done ? 'disabled' : ''}><span class="teach-k">${i + 1}</span>${c[1]}</button>`; })}</div>
      ${done ? (primer ? html`<div class="teach-why ${ok ? 'ok' : ''}"><b>${ok ? 'Good guess.' : 'Now you know what to look for.'}</b> Slide ${u.s.s} teaches this. Watch for it.</div>`
        : html`<div class="teach-why ${ok ? 'ok' : 'bad'}"><b>${ok ? 'Right.' : 'Not quite.'}</b> ${rich(q.why)}${!ok && q.wrong?.[u.pick] ? html`<br><span class="small">Your choice: ${rich(q.wrong[u.pick])}</span>` : ''}</div>${surprise}`) : ''}`;
  }
  if (u.kind === 'gap') {
    const g = u.g;
    return html`${confRow}<h2 class="teach-q">${rich(g.line)}</h2>
      <div class="teach-ch two">${g.ch.map((c, i) => html`<button class="teach-opt ${done ? (c === g.ans ? 'ok' : c === u.pick ? 'bad' : '') : ''}" data-gap="${c}" ${done ? 'disabled' : ''}><span class="teach-k">${i + 1}</span>${c}</button>`)}</div>
      ${done ? (primer ? html`<div class="teach-why ${ok ? 'ok' : ''}"><b>${ok ? 'Good guess.' : `It is “${g.ans}”.`}</b> Slide ${u.s.s} teaches this. Watch for it.</div>` : html`<div class="teach-why ${ok ? 'ok' : 'bad'}"><b>${ok ? 'Right.' : `It is “${g.ans}”.`}</b> The line is from slide ${u.s.s}.</div>${surprise}`) : html`<p class="small muted" style="margin-top:10px">A line from slide ${u.s.s} with one key word taken out.</p>`}`;
  }
  const q = u.kind === 'self' ? plain(u.qa[0]) : `What is the key point of “${plain(u.s.t)}”?`; const a = u.kind === 'self' ? u.qa[1] : keyLine(u.s);
  return html`<h2 class="teach-q">${q}</h2>
    ${u.shown ? html`<div class="teach-why ${done ? (ok ? 'ok' : 'bad') : ''}"><b>Answer:</b> ${rich(a)}</div>${done ? '' : html`<p class="small muted">Did you have it?</p><div class="row teach-go"><button class="btn" data-self="0">Not yet</button><button class="btn primary" data-self="1">I had it</button></div>`}`
    : html`<p class="muted">Say the answer out loud or in your head first. Then check.</p><div class="row teach-go"><button class="btn primary" data-show>Show the answer</button></div>`}`;
}
/** the clicks that answer a unit; `then(u)` runs once it is answered */
function answerHandlers(el, cur, then, redraw) {
  on(el, 'click', '[data-conf]', (e, t) => { const u = cur(); if (!u || resolved(u)) return; u.conf = u.conf === t.dataset.conf ? null : t.dataset.conf; redraw(); });
  on(el, 'click', '[data-pick]', (e, t) => { const u = cur(); if (u?.kind !== 'q' || u.pick) return; u.pick = t.dataset.pick; then(u); redraw(); });
  on(el, 'click', '[data-gap]', (e, t) => { const u = cur(); if (u?.kind !== 'gap' || u.pick) return; u.pick = t.dataset.gap; then(u); redraw(); });
  on(el, 'click', '[data-show]', () => { const u = cur(); if (!u) return; u.shown = true; redraw(); });
  on(el, 'click', '[data-self]', (e, t) => { const u = cur(); if (!u || u.ok != null) return; u.ok = t.dataset.self === '1'; then(u); redraw(); });
}
/** an answered AI question counts like one answered in AI practice: done, mistakes notebook, daily goal, progress */
const record = (bid, u) => { if (u.kind !== 'q') return; const ok = isRight(u); store.recordAnswer(bid, u.q.id, ok); store.logAnswer(bid, { q: u.q.id, ok, conf: u.conf || null, neg: store.isNegative(u.q.stem), chg: false, secs: 0, lec: u.q.lec }); };

export async function render(el, params) {
  const [b, notes, ai, bank] = await Promise.all([block(), D.data('notes'), aiQuestions(), questions()]);
  const bid = b.block.id; const lecs = b.lectures.filter((l) => usable(notes, l.code).some((s) => s.b?.length || s.one));
  const prog = store.get(KEY(bid), {});
  const fin = b.block.exams.find((e) => e.id === 'final' && e.date)?.date; EVE = null;
  if (fin) { const d = parseDay(fin); d.setDate(d.getDate() - 1); EVE = localISO(d); }
  if (params[0] === 'review') return review(el, b, lecs, notes, ai);
  const code = params[0] && lecs.some((l) => l.code === params[0]) ? params[0] : null;
  if (!code) return chooser(el, b, lecs, notes, prog);
  const nBank = bank.filter((q) => String(q.lec).split(/\s*\+\s*/).some((c) => partsOf(code).includes(c))).length;

  const lec = lecs.find((l) => l.code === code);
  const slides = usable(notes, code);
  const parts = partsOf(code);
  const K = kit(notes, ai, bid);
  const img = (s) => { const m = D.manifest()?.img || {}; const c = code.replace(/\./g, '-').replace(/\s/g, ''); return [`sl_${c}_${s.s}.webp`, `ai_${c}_${s.s}.webp`].find((n) => m[n]) || null; };
  // The real lecture slide, rendered from the lecture PDF at screen sharpness (page = slide number). The small
  // picture shows at once where there is one; the sharp page covers it when ready (or takes the place of
  // "Loading the slide…"), and the next slide is prepared in the background.
  const slideFile = D.files().find((f) => f.cat === 'Lecture slides' && /\.pdf$/i.test(f.name) && String(f.lec || '').split(',').includes(parts[0]));
  const sharp = new Map(); let R = null; let pdfReady = false;
  const pdfDoc = async () => { R ||= await import('./reader.js'); const d = await R.lecturePdf(slideFile.id, !!slideFile.gz); pdfReady = true; return d; };
  const figW = () => Math.min(2600, Math.round(Math.max(700, el.querySelector('.teach-fig')?.clientWidth || 900) * Math.max(1, devicePixelRatio || 1) * 1.5));
  const render1 = async (n) => { if (!slideFile) return null; if (!sharp.has(n)) sharp.set(n, pdfDoc().then((doc) => (n <= doc.numPages ? R.pageImage(doc, n, figW()) : null)).catch(() => null)); return sharp.get(n); };
  const sharpen = async (n, then) => {
    const r = await render1(n); const fig = el.querySelector(`.teach-fig[data-pg="${n}"]`); if (!fig) return;
    const ph = fig.querySelector('.teach-ph');
    if (!r) { sharp.delete(n); if (ph) { ph.classList.add('err'); ph.textContent = 'The slide could not load. Check your connection, then tap here to try again.'; } return; }
    if (!fig.querySelector('.teach-sharp')) {
      const im = new Image(); im.className = 'teach-sharp'; im.alt = `Slide ${n} of ${code}`;
      // no small picture: the sharp slide takes the placeholder's place in the flow, so the frame keeps its height
      if (ph) { im.classList.add('solo'); im.onload = () => { ph.remove(); fig.classList.add('is-sharp'); }; } else im.onload = () => fig.classList.add('is-sharp');
      im.src = r.url; fig.querySelector('.teach-zoom').append(im);
    }
    if (then) render1(then);
  };

  // sections of five slides: warm-up, learn + check for each slide, recap, second try. Then brain dump and the end.
  const steps = [];
  for (let a = 0; a < slides.length; a += CH) {
    const z = Math.min(slides.length - 1, a + CH - 1);
    steps.push({ t: 'warm', from: a, to: z });
    for (let k = a; k <= z; k++) { steps.push({ t: 'learn', s: slides[k] }); steps.push({ t: 'check', s: slides[k] }); }
    steps.push({ t: 'recap', from: a, to: z }); steps.push({ t: 'retry', from: a, to: z });
  }
  steps.push({ t: 'dump' }); steps.push({ t: 'end' });
  const st = prog[code] || { i: 0, right: 0, seen: 0 };
  if (st.v !== 3) { // progress saved by the older Teach me (learn, check, recap every 5): carry on at the same slide
    if (st.i > 0) { const old = []; slides.forEach((s, k) => { old.push(k, k); if ((k + 1) % 5 === 0 || k === slides.length - 1) old.push(k); }); const k = old[Math.min(st.i, old.length - 1)]; st.i = st.done ? 0 : Math.max(0, steps.findIndex((x) => x.t === 'learn' && x.s === slides[k])); }
    st.v = 3;
  }
  if (st.i >= steps.length) st.i = 0;
  st.miss ||= []; st.shaky ||= [];
  if (params[1]) { const k = steps.findIndex((x) => x.t === 'learn' && String(x.s.s) === params[1]); if (k >= 0) st.i = k; }
  const save = () => { prog[code] = st; store.set(KEY(bid), prog); const sl = steps[st.i]?.s || slides[steps[st.i]?.from]; if (st.done && steps[st.i]?.t === 'end') cont.clearTeach(bid, code); else cont.saveTeach(bid, { code, title: lec.title, slide: sl ? slides.indexOf(sl) + 1 : slides.length, n: slides.length }); };
  let pace = store.get('ui:teachPace', true); let big = store.get('ui:teachBig', false);
  let shown = 1; let outline = false;
  let u = null; // the question on screen (warm-up, check, second try)
  let tb = { open: false, text: '', cmp: false, ai: '', busy: false, err: '' }; // teach it back
  let rc = new Map(); // recap: slide -> true (had it) / false (missed)
  let rq = null; let rqDone = 0; const tries = new Map(); // second try queue
  let dump = { phase: 'write', text: '', had: new Set(), t0: 0 };
  let warmIds = new Map(); // section start -> AI question used for the warm-up (the check then asks another one)
  const usedKind = new Map(); const usedQ = new Map(); // slide -> the form and AI question of its check, so the second try differs
  const shakyAdd = (s) => { if (worth(s) && !st.shaky.includes(s.s)) st.shaky.push(s.s); };

  // the pieces of a slide, shown one at a time when "one point at a time" is on
  const pieces = (s) => [...(s.b || []).map((x) => ({ k: 'pt', x })), ...(s.table ? [{ k: 'table', x: s.table }] : []), ...(s.one ? [{ k: 'one', x: s.one }] : []), ...(s.hack ? [{ k: 'hack', x: s.hack }] : []), ...(s.clin ? [{ k: 'clin', x: s.clin }] : [])];
  const piece = (p) => {
    if (p.k === 'pt') return html`<li class="tp-pt">${rich(String(p.x).replace(/^\s*[•·-]\s*/, ''))}</li>`;
    if (p.k === 'table') return html`<li class="tp-tab"><div class="scroll" tabindex="0"><table class="cmptable"><thead><tr>${p.x[0].map((c) => html`<th>${rich(c)}</th>`)}</tr></thead><tbody>${p.x[1].map((r) => html`<tr>${r.map((c, j) => (j ? html`<td>${rich(c)}</td>` : html`<th scope="row">${rich(c)}</th>`))}</tr>`)}</tbody></table></div></li>`;
    if (p.k === 'one') return html`<li class="teach-one"><b>Remember:</b> ${rich(p.x)}</li>`;
    if (p.k === 'hack') return html`<li class="teach-hack">${icon('spark')} <span><b>Memory hack:</b> ${rich(p.x)}</span></li>`;
    return html`<li class="teach-clin">${icon('steth')} <span><b>In the clinic:</b> ${rich(p.x)}</span></li>`;
  };
  const aiOK = D.aiShown();
  const teachBack = (s) => {
    const pts = [...(s.b || []), ...(s.one && !(s.b || []).includes(s.one) ? [s.one] : [])];
    return html`<details class="teach-back" ${tb.open ? 'open' : ''}><summary>${icon('pen')} <b>Teach it back</b> <span class="small muted">Say this slide in your own words: the surest way to find what you have not understood yet</span></summary>
      <textarea class="input" rows="4" data-tbtext placeholder="Explain this slide as if to a friend who missed the lecture…">${tb.text}</textarea>
      <div class="row"><button class="btn" data-tbcmp>${icon('check')} Compare with the slide</button>${aiOK ? html`<button class="btn" data-tbai ${tb.busy ? 'disabled' : ''}>${icon('spark')} ${tb.busy ? 'B15 AI is reading…' : 'Let B15 AI check it'}</button>` : ''}</div>
      ${tb.cmp ? html`<div class="teach-cmp"><p class="small muted">Did you say each of these? Anything you left out is what to read again.</p><ul>${pts.map((p) => html`<li><label><input type="checkbox"> <span>${rich(p)}</span></label></li>`)}</ul></div>` : ''}
      ${tb.err ? html`<p class="small bad">${tb.err}</p>` : ''}${tb.ai ? html`<div class="teach-ai">${rich(tb.ai)}</div>` : ''}</details>`;
  };
  const relearn = (s) => html`<div class="teach-relearn"><b class="small">The slide says</b><p>${rich(keyLine(s))}</p></div>`;

  const draw = () => {
    const step = steps[st.i]; const n = slides.length;
    const curS = step.s || slides[step.from ?? n - 1]; const at = curS ? slides.indexOf(curS) + 1 : n;
    const pc = Math.round((st.i / (steps.length - 1)) * 100);
    const sec = curS && step.t !== 'dump' ? `Section ${Math.floor(slides.indexOf(curS) / CH) + 1} of ${Math.ceil(n / CH)}` : '';
    const head = html`<div class="teach-top"><a href="#/teach" class="btn ghost sm">${icon('left')} All lectures</a><div class="teach-bar" role="progressbar" aria-valuenow="${pc}" aria-valuemin="0" aria-valuemax="100" aria-label="Progress"><i style="width:${pc}%"></i></div><span class="small muted">${Math.min(at, n)} / ${n}</span><button class="btn ghost sm" data-outline aria-expanded="${outline}">${icon('menu')} Slides</button></div>
      <p class="eyebrow" style="margin:14px 0 4px">${code} · ${lec.title}</p>
      ${outline ? html`<nav class="teach-outline card" aria-label="Slides"><div class="spread"><b>Jump to a slide</b><label class="small"><input type="checkbox" data-pace ${pace ? 'checked' : ''}> One point at a time</label></div><ol>${slides.map((s, k) => html`<li><button data-jump="${k}" class="${s === curS ? 'cur' : ''} ${st.shaky.includes(s.s) ? 'shaky' : ''}"><span class="muted small">${s.s}</span> ${plain(s.t)}</button></li>`)}</ol></nav>` : ''}`;
    let body;
    if (step.t === 'warm') {
      if (!u) { const ss = shuffle(slides.slice(step.from, step.to + 1)); for (const s of ss) { u = K.unit(code, s, { forms: ['q'] }); if (u) break; } if (!u) for (const s of ss) { u = K.unit(code, s, { forms: ['gap'] }); if (u) break; } if (u?.q) warmIds.set(step.from, u.q.id); }
      if (!u) { st.i++; save(); return draw(); }
      const s0 = slides[step.from], s1 = slides[step.to];
      body = html`<article class="card teach-card fade-in"><span class="pill">${sec} · warm-up</span><h3 class="teach-sub">Guess first: slides ${s0.s}–${s1.s} are next</h3>
        <p class="small muted">You have not learnt this yet, so a wrong guess is fine. Trying before you learn makes the answer stick better when it comes. Guesses are not counted.</p>
        ${unitHTML(u, { primer: true })}
        <div class="row teach-go">${resolved(u) ? html`<button class="btn primary" data-next>Start learning ${icon('right')}</button>` : html`<button class="btn ghost" data-next>Skip the warm-up</button>`}</div></article>`;
    } else if (step.t === 'learn') {
      const s = step.s; const im = img(s); const P = pieces(s); const upto = pace ? Math.max(1, shown) : P.length; const more = upto < P.length;
      const pic = im || slideFile;
      body = html`<article class="card teach-card teach-learn fade-in ${pic ? (s.table || big ? 'has-img stack' : 'has-img') : ''} ${big ? 'big' : ''}"><span class="pill">${sec} · slide ${s.s} · learn</span><h2 class="teach-h">${plain(s.t)}</h2>
        <div class="teach-cols">${pic ? html`<figure class="teach-fig" data-pg="${s.s}"><button class="teach-zoom" data-zoom="${s.s}" aria-label="Open the slide full screen">${im ? html`<img class="teach-img" data-img="${im}" alt="Slide ${s.s} of ${code}">` : html`<span class="teach-ph">Loading the slide…${!pdfReady && slideFile?.size ? html`<small>The lecture file (${fmtSize(slideFile.size)}) downloads once, then every slide is quick.</small>` : ''}</span>`}</button><figcaption class="small muted spread"><span>Slide ${s.s} from the lecture · tap to open it full screen</span>${s.table ? '' : html`<button class="btn ghost sm" data-big>${big ? 'Slide beside the points' : 'Bigger slide'}</button>`}</figcaption></figure>` : ''}
        <div><ol class="teach-pts" aria-live="polite">${P.slice(0, upto).map(piece)}</ol>
          ${more ? html`<div class="row teach-more"><button class="btn" data-more>${icon('right')} Next point <span class="small muted">(${upto}/${P.length})</span></button><button class="btn ghost sm" data-allpts>Show all</button></div>` : ''}
          ${!more && s.self?.length ? html`<div class="teach-self"><b class="small">Ask yourself</b>${s.self.map(([q, a]) => html`<button class="teach-flip" data-flip><span>${plain(q)}</span><span class="ans">${rich(a)}</span></button>`)}</div>` : ''}
          ${!more ? teachBack(s) : ''}</div></div>
        <div class="row teach-go"><button class="btn" data-back ${st.i ? '' : 'disabled'}>${icon('left')} Back</button>${more ? html`<button class="btn ghost" data-next>Skip to the check</button>` : html`<button class="btn primary" data-next>Got it, check me ${icon('right')}</button>`}<a class="btn ghost" href="#/lecture/${encodeURIComponent(code)}/${s.s}">Open in the notes</a></div></article>`;
    } else if (step.t === 'check') {
      const s = step.s;
      if (!u) { u = K.unit(code, s, { avoid: [...warmIds.values()] }); if (u) { usedKind.set(s.s, u.kind); if (u.q) usedQ.set(s.s, u.q.id); } }
      if (!u) { st.i++; save(); return draw(); }
      const done = resolved(u);
      body = html`<article class="card teach-card fade-in"><span class="pill test">Quick check · slide ${s.s}</span>
        ${unitHTML(u, { conf: true })}
        ${done ? html`<div class="row teach-go"><button class="btn" data-reread>${icon('left')} Read the slide again</button><button class="btn primary" data-next>Next ${icon('right')}</button></div>`
          : u.kind === 'q' ? html`<p class="small muted" style="margin-top:10px">An AI practice question written from this slide. Your answer counts in AI practice questions too.</p>` : ''}</article>`;
    } else if (step.t === 'recap') {
      const own = slides.slice(step.from, step.to + 1).filter(worth);
      // interleaving: up to two shaky slides from earlier sections come back here
      const earlier = slides.slice(0, step.from).filter((s) => st.shaky.includes(s.s) && worth(s)).slice(-2);
      const item = (s, tag) => { const g = rc.get(s.s); return html`<li class="teach-rc ${g === true ? 'had' : g === false ? 'missed' : ''}"><button class="teach-flip wide ${g != null ? 'open' : ''}" data-flip>${tag ? html`<span class="pill sm">${tag}</span>` : ''}<span><b>${plain(s.t)}</b> <span class="muted small">· slide ${s.s}</span></span><span class="ans">${rich(keyLine(s))}</span></button>
        <div class="teach-rg"><button class="chip" aria-pressed="${g === true}" data-rg="${s.s}:1">${icon('check')} Had it</button><button class="chip miss" aria-pressed="${g === false}" data-rg="${s.s}:0">Missed</button></div></li>`; };
      const all = [...own, ...earlier]; const graded = all.filter((s) => rc.has(s.s)).length;
      body = html`<article class="card teach-card fade-in teach-recap"><span class="pill ok">${sec} · recap</span><h2 class="teach-h">Say it before you see it</h2>
        <p class="small muted">For each slide, say its key point out loud, then tap to check and mark it honestly. What you miss comes back in a moment and again tomorrow.</p>
        <ol>${own.map((s) => item(s))}${earlier.map((s) => item(s, 'From earlier'))}</ol>
        <div class="row teach-go"><button class="btn" data-flipall>Show all</button><button class="btn primary" data-next>${graded < all.length ? 'Carry on' : 'Done'} ${icon('right')}</button></div></article>`;
    } else if (step.t === 'retry') {
      if (!rq) { const inSec = slides.slice(step.from, step.to + 1).map((s) => s.s); const back = slides.slice(0, step.from).map((s) => s.s); rq = st.miss.filter((x) => inSec.includes(x) || back.includes(x)).map((x) => slides.find((s) => s.s === x)).filter(Boolean); rq = [...new Map(rq.map((s) => [s.s, s])).values()]; rqDone = 0; }
      if (!rq.length && !rqDone) { st.miss = []; st.i++; save(); return draw(); }
      if (!u && rq.length) { const s = rq[0]; const t = tries.get(s.s) || 0; const last = usedKind.get(s.s);
        // another form than the one just missed where the slide has one (the same AI question is never asked twice in a row)
        let forms = t % 2 ? ['q', 'gap', 'self', 'recall'] : ['gap', 'q', 'self', 'recall']; if (last && last !== 'q') forms = [...forms.filter((f) => f !== last), last];
        u = K.unit(code, s, { forms, avoid: [...warmIds.values(), ...(usedQ.has(s.s) ? [usedQ.get(s.s)] : [])] }) || K.unit(code, s, { forms });
        if (u) { usedKind.set(s.s, u.kind); if (u.q) usedQ.set(s.s, u.q.id); } else { rq.shift(); return draw(); } }
      if (!rq.length) {
        body = html`<article class="card teach-card fade-in" style="text-align:center"><span class="pill ok">${sec} · second try</span><h2 class="teach-h">Fixed</h2><p class="muted">The slides you missed are right now. They come back tomorrow in your review, to make sure they stay.</p><div class="row teach-go" style="justify-content:center"><button class="btn primary" data-next>Next section ${icon('right')}</button></div></article>`;
      } else {
        const done = resolved(u);
        body = html`<article class="card teach-card fade-in"><span class="pill test">${sec} · second try · ${rq.length} to fix</span>
          <p class="small muted">You missed slide ${u.s.s} a moment ago. Here it is again in another form.</p>
          ${unitHTML(u, { conf: true })}${done && !isRight(u) ? relearn(u.s) : ''}
          ${done ? html`<div class="row teach-go"><button class="btn primary" data-rqnext>Next ${icon('right')}</button></div>` : ''}</article>`;
      }
    } else if (step.t === 'dump') {
      if (dump.phase === 'write') {
        if (!dump.t0) dump.t0 = Date.now();
        body = html`<article class="card teach-card fade-in"><span class="pill ok">Brain dump</span><h2 class="teach-h">Write everything you remember</h2>
          <p class="muted">No slides, no notes. Two minutes: write (or say) all you remember from this lecture, in any order. Pulling it out of memory like this is the strongest kind of practice.</p>
          <p class="small muted teach-timer" data-timer>2:00</p>
          <textarea class="input" rows="9" data-dump placeholder="Everything you remember…">${dump.text}</textarea>
          <div class="row teach-go"><button class="btn primary" data-dumpdone>Compare with the slides ${icon('right')}</button><button class="btn ghost" data-next>Skip</button></div></article>`;
      } else {
        const ks = slides.filter(worth);
        body = html`<article class="card teach-card fade-in"><span class="pill ok">Brain dump · compare</span><h2 class="teach-h">Which of these did you have?</h2>
          <p class="small muted">Tick each key point that was in what you wrote. The ones you did not have come back tomorrow.</p>
          ${dump.text.trim() ? html`<details class="teach-yours"><summary class="small">What you wrote</summary><p>${dump.text}</p></details>` : ''}
          <ul class="teach-dl">${ks.map((s) => html`<li><label><input type="checkbox" data-had="${s.s}" ${dump.had.has(s.s) ? 'checked' : ''}> <span><span class="muted small">${s.s}</span> ${rich(keyLine(s))}</span></label></li>`)}</ul>
          <div class="row teach-go"><button class="btn" data-hadall>Tick all</button><button class="btn primary" data-dumpsave>Save and finish ${icon('right')}</button></div></article>`;
      }
    } else {
      st.done = true; save();
      const shaky = st.shaky.map((x) => slides.find((s) => s.s === x)).filter(Boolean);
      const due = Object.entries(deck(bid)).filter(([id]) => id.startsWith(code + '|')).length;
      body = html`<article class="card teach-card fade-in"><div style="text-align:center"><h2>Lecture done</h2><p class="muted">${n} slides learnt${st.seen ? ` · ${st.right} of ${st.seen} checks right` : ''}${st.dump != null ? ` · brain dump ${st.dump}%` : ''}.</p></div>
        ${due ? html`<div class="teach-next">${icon('cal')} <span><b>Your first review is tomorrow.</b> ${due} slides of this lecture are in your review deck. Each comes back after 1, 3, 7, 14 and 30 days while you keep getting it right, which is what moves it into long-term memory. Find them under Teach me → Review.</span></div>` : ''}
        ${shaky.length ? html`<h3 class="teach-sub">Slides to look at again</h3><div class="teach-shaky">${shaky.map((s) => html`<button class="chip" data-jumps="${s.s}"><span class="muted">${s.s}</span> ${plain(s.t)}</button>`)}</div>` : ''}
        <div class="row" style="justify-content:center;margin-top:18px"><a class="btn primary" href="#/aiq/${encodeURIComponent(parts[0])}">${icon('spark')} AI questions on it</a>${nBank ? html`<a class="btn" href="#/practice/${encodeURIComponent(code)}">${icon('quiz')} Past-paper questions (${nBank})</a>` : ''}<a class="btn" href="#/mindmap/${encodeURIComponent(code)}">${icon('route')} Its mind map</a><button class="btn ghost" data-restart>Start again</button></div></article>`;
    }
    mount(el, html`${head}${body}`); D.hydrate?.(el);
    if (step.t === 'learn' && slideFile) { const nx = slides[slides.indexOf(step.s) + 1]; sharpen(step.s.s, nx?.s); }
    if (step.t === 'learn' && tb.open) el.querySelector('[data-tbtext]')?.focus({ preventScroll: true });
  };
  const go = (i) => { u = null; shown = 1; tb = { open: false, text: '', cmp: false, ai: '', busy: false, err: '' }; rc = new Map(); rq = null; st.i = Math.max(0, Math.min(steps.length - 1, i)); save(); draw(); { const c = el.querySelector('.teach-card'); if (c && c.getBoundingClientRect().top < 0) c.scrollIntoView({ block: 'start' }); } };
  const next = () => {
    const step = steps[st.i];
    if (step.t === 'retry') st.miss = [];
    go(st.i + 1);
  };
  answerHandlers(el, () => u, (x) => {
    const step = steps[st.i]; if (step.t === 'warm') return; // a guess is not recorded
    const ok = isRight(x);
    if (step.t === 'check') { st.seen++; if (ok) st.right++; record(bid, x); grade(bid, code, x.s, ok && x.conf !== 'guess'); if (!ok) { if (!st.miss.includes(x.s.s)) st.miss.push(x.s.s); shakyAdd(x.s); } }
    if (step.t === 'retry') { record(bid, x); if (!ok) grade(bid, code, x.s, false); }
    save();
  }, () => draw());
  on(el, 'click', '[data-next]', next);
  on(el, 'click', '[data-back]', () => { let i = st.i - 1; while (i > 0 && steps[i].t !== 'learn') i--; go(i); });
  on(el, 'click', '[data-reread]', () => go(st.i - 1));
  on(el, 'click', '[data-more]', () => { shown = Math.max(1, shown) + 1; draw(); });
  on(el, 'click', '[data-allpts]', () => { shown = 999; draw(); });
  on(el, 'click', '[data-flip]', (e, t) => t.classList.toggle('open'));
  on(el, 'click', '[data-flipall]', () => { for (const f of el.querySelectorAll('[data-flip]')) f.classList.add('open'); });
  on(el, 'click', '[data-rg]', (e, t) => { const [s, v] = t.dataset.rg.split(':'); const sl = slides.find((x) => String(x.s) === s); const ok = v === '1'; rc.set(sl.s, ok); grade(bid, code, sl, ok);
    if (!ok) { if (!st.miss.includes(sl.s)) st.miss.push(sl.s); shakyAdd(sl); } else st.miss = st.miss.filter((x) => x !== sl.s); save(); draw(); });
  on(el, 'click', '[data-rqnext]', () => { const s = rq[0]; const ok = isRight(u); const t = (tries.get(s.s) || 0) + 1; tries.set(s.s, t); rq.shift(); rqDone++;
    if (!ok && t < 2) rq.push(s); // back of the line once more, in the other form
    if (ok) st.miss = st.miss.filter((x) => x !== s.s); u = null; save(); draw(); });
  on(el, 'click', '[data-outline]', () => { outline = !outline; draw(); });
  on(el, 'click', '[data-jump]', (e, t) => { outline = false; go(steps.findIndex((x) => x.t === 'learn' && x.s === slides[+t.dataset.jump])); });
  on(el, 'click', '[data-jumps]', (e, t) => { st.done = false; go(steps.findIndex((x) => x.t === 'learn' && String(x.s.s) === t.dataset.jumps)); });
  on(el, 'change', '[data-pace]', (e, t) => { pace = t.checked; store.set('ui:teachPace', pace); draw(); });
  on(el, 'click', '[data-zoom]', (e, t) => { const ph = t.querySelector('.teach-ph.err'); if (ph) { ph.classList.remove('err'); ph.textContent = 'Loading the slide…'; sharpen(+t.dataset.zoom); return; } openSlide(+t.dataset.zoom); });
  on(el, 'click', '[data-big]', () => { big = !big; store.set('ui:teachBig', big); sharp.clear(); draw(); });
  on(el, 'click', '[data-restart]', () => { Object.assign(st, { i: 0, right: 0, seen: 0, done: false, miss: [], shaky: [], dump: null }); save(); go(0); });
  // teach it back
  on(el, 'click', '.teach-back > summary', (e, t) => { tb.open = !t.parentElement.open; });
  on(el, 'input', '[data-tbtext]', (e, t) => { tb.text = t.value; });
  on(el, 'click', '[data-tbcmp]', () => { tb.cmp = true; tb.open = true; draw(); });
  on(el, 'click', '[data-tbai]', async () => {
    const s = steps[st.i].s; if (!s || tb.busy) return;
    if (tb.text.trim().length < 15) { tb.err = 'Write a sentence or two first, then B15 AI can check it.'; tb.open = true; return draw(); }
    tb.busy = true; tb.err = ''; tb.ai = ''; tb.open = true; draw();
    const pts = [...(s.b || []), ...(s.one ? [s.one] : [])].map((p) => '- ' + plain(p)).join('\n');
    const question = `I am learning lecture ${code} (${lec.title}), slide ${s.s}: "${plain(s.t)}". What the slide says:\n${pts}\n\nMy explanation of this slide in my own words:\n"""${tb.text.trim().slice(0, 1200)}"""\n\nBe my tutor. Using only this slide, tell me briefly: what I got right, the important point I left out (if any), and anything I said that is wrong. Under 120 words.`;
    try {
      const AI = await import('../ai.js');
      if (!AI.available()) throw new Error('B15 AI is not available on this account.');
      const r = await AI.ask({ question, onText: (t) => { tb.ai = t.replace(/\s*\[\d+\]/g, ''); const box = el.querySelector('.teach-ai'); if (box) box.textContent = tb.ai; else draw(); } });
      tb.ai = (r.text || '').replace(/\s*\[\d+\]/g, '').trim(); if (!tb.ai) tb.err = r.note || 'No answer came back. Try again.';
    } catch (e) { tb.err = e?.message || 'B15 AI could not answer just now.'; }
    tb.busy = false; if (steps[st.i].s === s) draw();
  });
  // brain dump
  on(el, 'input', '[data-dump]', (e, t) => { dump.text = t.value; });
  on(el, 'click', '[data-dumpdone]', () => { dump.phase = 'tick'; draw(); });
  on(el, 'change', '[data-had]', (e, t) => { const s = +t.dataset.had; if (t.checked) dump.had.add(s); else dump.had.delete(s); });
  on(el, 'click', '[data-hadall]', () => { for (const c of el.querySelectorAll('[data-had]')) { c.checked = true; dump.had.add(+c.dataset.had); } });
  on(el, 'click', '[data-dumpsave]', () => { const ks = slides.filter(worth); st.dump = Math.round((dump.had.size / Math.max(1, ks.length)) * 100);
    for (const s of ks) if (!dump.had.has(s.s)) grade(bid, code, s, false); next(); });
  const timer = setInterval(() => { const t = el.querySelector('[data-timer]'); if (!t || !dump.t0) return; const left = Math.max(0, 120 - Math.round((Date.now() - dump.t0) / 1000)); t.textContent = left ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} left` : 'Time is up. Add anything else, then compare.'; }, 1000);
  // full screen: the slide as big as the screen allows, sharp, with zoom (buttons, ctrl + wheel, double tap) and
  // ‹ › to look at the slides around it. Esc or Close shuts it.
  const openSlide = async (n0) => {
    const nPages = slideFile ? await pdfDoc().then((d) => d.numPages).catch(() => 0) : 0;
    let n = n0; let z = 1; const cache = new Map();
    const d = document.createElement('dialog'); d.className = 'slide-lb';
    d.innerHTML = `<div class="slb-bar"><b class="slb-t"></b><span class="slb-sp"></span><button class="btn sm" data-lz="-1" aria-label="Zoom out">−</button><span class="slb-z small">100%</span><button class="btn sm" data-lz="1" aria-label="Zoom in">+</button><button class="btn sm" data-lfit>Fit</button>${nPages ? '<button class="btn sm" data-lp="-1" aria-label="Previous slide">‹</button><button class="btn sm" data-lp="1" aria-label="Next slide">›</button>' : ''}<button class="btn sm primary" data-lclose>Close</button></div><div class="slb-stage"><img alt=""></div>`;
    document.body.append(d); d.showModal(); const stage = d.querySelector('.slb-stage'); const img2 = d.querySelector('img');
    const fit = (w, h) => Math.min(stage.clientWidth - 24, (stage.clientHeight - 24) * (w / h));
    const show = async () => {
      d.querySelector('.slb-t').textContent = `${code} · slide ${n}${nPages ? ` of ${nPages}` : ''}`; d.querySelector('.slb-z').textContent = Math.round(z * 100) + '%';
      let r = null;
      if (slideFile && nPages) { const doc = await pdfDoc(); const pg = await doc.getPage(n); const v = pg.getViewport({ scale: 1 }); const cssW = fit(v.width, v.height) * z; const px = Math.min(5200, Math.round(cssW * Math.max(1, devicePixelRatio || 1)));
        const k = n + ':' + Math.round(px / 200); if (!cache.has(k)) cache.set(k, R.pageImage(doc, n, px)); img2.style.width = cssW + 'px'; r = await cache.get(k); }
      else { const src0 = el.querySelector(`.teach-fig[data-pg="${n}"] img`)?.src; if (src0) { img2.src = src0; await img2.decode().catch(() => {}); img2.style.width = fit(img2.naturalWidth || 16, img2.naturalHeight || 9) * z + 'px'; } return; }
      if (r && d.open) img2.src = r.url;
    };
    const close = () => { d.close(); d.remove(); for (const p of cache.values()) p.then((r) => r && URL.revokeObjectURL(r.url)).catch(() => {}); };
    d.addEventListener('close', () => d.remove());
    d.addEventListener('click', (e) => { const b2 = e.target.closest('button');
      if (b2?.dataset.lz) { z = Math.max(0.5, Math.min(4, z * (b2.dataset.lz === '1' ? 1.25 : 0.8))); show(); }
      else if (b2?.hasAttribute('data-lfit')) { z = 1; show(); }
      else if (b2?.dataset.lp) { n = Math.max(1, Math.min(nPages, n + +b2.dataset.lp)); z = 1; show(); }
      else if (b2?.hasAttribute('data-lclose') || e.target === stage) close(); });
    img2.addEventListener('dblclick', () => { z = z > 1 ? 1 : 2; show(); });
    stage.addEventListener('wheel', (e) => { if (!e.ctrlKey) return; e.preventDefault(); z = Math.max(0.5, Math.min(4, z * (e.deltaY < 0 ? 1.1 : 0.9))); clearTimeout(stage._t); d.querySelector('.slb-z').textContent = Math.round(z * 100) + '%'; img2.style.width = (parseFloat(img2.style.width) || 800) * (e.deltaY < 0 ? 1.1 : 0.9) + 'px'; stage._t = setTimeout(show, 250); }, { passive: false });
    d.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight' && nPages) { n = Math.min(nPages, n + 1); z = 1; show(); } else if (e.key === 'ArrowLeft' && nPages) { n = Math.max(1, n - 1); z = 1; show(); } else if (e.key === '+' || e.key === '=') { z = Math.min(4, z * 1.25); show(); } else if (e.key === '-') { z = Math.max(0.5, z * 0.8); show(); } });
    show();
  };
  const key = (e) => keys(e, el);
  document.addEventListener('keydown', key);
  draw();
  return () => { clearInterval(timer); document.removeEventListener('keydown', key); for (const p of sharp.values()) p.then((r) => r && URL.revokeObjectURL(r.url)).catch(() => {}); };
}

// → Enter Space: next point / next; ←: back; 1–4: pick a choice
function keys(e, el) {
  if (e.target.closest('input,textarea,select,[contenteditable]') || document.querySelector('dialog[open]') || e.metaKey || e.ctrlKey || e.altKey) return;
  if (/^[1-4]$/.test(e.key)) { const b2 = el.querySelectorAll('.teach-opt:not([disabled])')[+e.key - 1]; if (b2) { e.preventDefault(); b2.click(); } return; }
  if (e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ') { if (e.target.closest('button,a,summary') && e.key !== 'ArrowRight') return; const b2 = el.querySelector('[data-more]') || el.querySelector('[data-rqnext]') || el.querySelector('[data-next]'); if (b2) { e.preventDefault(); b2.click(); } }
  else if (e.key === 'ArrowLeft') { const b2 = el.querySelector('[data-back]:not([disabled])'); if (b2) { e.preventDefault(); b2.click(); } }
}

// ----- #/teach/review: the slides due today, mixed across lectures, 20 at a time
function review(el, b, lecs, notes, ai) {
  const bid = b.block.id; const K = kit(notes, ai, bid);
  const title = (code) => lecs.find((l) => l.code === code)?.title || '';
  const imgOf = (code, s) => { const m = D.manifest()?.img || {}; const c = code.replace(/\./g, '-').replace(/\s/g, ''); return [`sl_${c}_${s}.webp`, `ai_${c}_${s}.webp`].find((x) => m[x]) || null; };
  let queue = dueCards(bid, notes).slice(0, 20); const total = queue.length; let u = null; let first = new Map(); let right = 0;
  const slideOf = (c) => usable(notes, c.code).find((x) => x.s === c.s);
  const draw = () => {
    const head = html`<div class="teach-top"><a href="#/teach" class="btn ghost sm">${icon('left')} Teach me</a><div class="teach-bar" role="progressbar" aria-label="Progress"><i style="width:${total ? Math.round(((total - queue.length) / total) * 100) : 100}%"></i></div><span class="small muted">${total - queue.length} / ${total}</span></div><p class="eyebrow" style="margin:14px 0 4px">Spaced review</p>`;
    if (!queue.length) {
      const more = dueCount(bid); const nx = Object.values(deck(bid)).map((c) => c.due).filter((d) => d > localISO()).sort()[0];
      mount(el, html`${head}<article class="card teach-card fade-in" style="text-align:center"><h2>${total ? 'Review done' : 'Nothing to review today'}</h2>
        <p class="muted">${total ? `${right} of ${total} right the first time. Right ones come back later and later; missed ones come back tomorrow.` : 'Slides join your review deck when you learn them in Teach me.'}${nx ? ` Next review: ${fmtDay(nx)}.` : ''}</p>
        <div class="row" style="justify-content:center">${more ? html`<a class="btn primary" href="#/teach/review" data-again>Review ${Math.min(20, more)} more</a>` : ''}<a class="btn" href="#/teach">Teach me</a></div></article>`);
      return;
    }
    const c = queue[0]; const s = slideOf(c);
    if (!s) { queue.shift(); return draw(); }
    if (!u) u = K.unit(c.code, s, { forms: (c.n || 0) % 2 ? ['gap', 'q', 'self', 'recall'] : ['q', 'gap', 'self', 'recall'] });
    if (!u) { queue.shift(); return draw(); }
    const done = resolved(u); const im = imgOf(c.code, s.s);
    mount(el, html`${head}<article class="card teach-card fade-in"><span class="pill test">${c.code} · slide ${s.s}</span> <span class="small muted">${title(c.code)}</span>
      ${unitHTML(u, { conf: true })}
      ${done && !isRight(u) ? html`<div class="teach-relearn"><b class="small">Relearn it now</b><p>${rich(keyLine(s))}</p>${im ? html`<img class="teach-img" data-img="${im}" alt="Slide ${s.s} of ${c.code}">` : ''}<a class="small" href="#/teach/${encodeURIComponent(c.code)}/${s.s}">Learn this slide again in Teach me</a></div>` : ''}
      ${done ? html`<div class="row teach-go"><button class="btn primary" data-rvnext>Next ${icon('right')}</button></div>` : ''}</article>`);
    D.hydrate?.(el);
  };
  answerHandlers(el, () => u, (x) => { const c = queue[0]; const ok = isRight(x); record(bid, x);
    if (!first.has(c.id)) { first.set(c.id, ok); if (ok) right++; grade(bid, c.code, c.s, ok && x.conf !== 'guess', true); } }, () => draw());
  on(el, 'click', '[data-rvnext]', () => { const c = queue.shift(); if (!isRight(u) && !c.again) queue.push({ ...c, again: true, n: (c.n || 0) + 1 }); u = null; draw(); { const c = el.querySelector('.teach-card'); if (c && c.getBoundingClientRect().top < 0) c.scrollIntoView({ block: 'start' }); } });
  on(el, 'click', '[data-again]', (e) => { e.preventDefault(); queue = dueCards(bid, notes).slice(0, 20); first = new Map(); right = 0; u = null; draw(); });
  const key = (e) => { if (/^[1-4]$/.test(e.key) || e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') { if (e.target.closest('input,textarea,select') || document.querySelector('dialog[open]')) return; if (/^[1-4]$/.test(e.key)) { const b2 = el.querySelectorAll('.teach-opt:not([disabled])')[+e.key - 1]; if (b2) { e.preventDefault(); b2.click(); } return; } if (e.target.closest('button,a') && e.key !== 'ArrowRight') return; const b2 = el.querySelector('[data-rvnext]'); if (b2) { e.preventDefault(); b2.click(); } } };
  document.addEventListener('keydown', key);
  draw();
  return () => document.removeEventListener('keydown', key);
}

function chooser(el, b, lecs, notes, prog) {
  const bid = b.block.id;
  const cont = lecs.filter((l) => prog[l.code]?.i > 0 && !prog[l.code]?.done);
  const weeks = [...new Set(lecs.map((l) => l.week).filter(Boolean))].sort((x, y) => x - y);
  const other = lecs.filter((l) => !l.week);
  const size = (l) => usable(notes, l.code).length;
  const tile = (l) => { const p = prog[l.code]; const n = size(l); const steps = p?.v === 3 ? stepCount(n) : n * 2 + Math.ceil(n / 5) + 1; const pc = p?.done ? 100 : Math.round(((p?.i || 0) / steps) * 100);
    return html`<a class="card link tcard" data-lf="${l.code}" href="#/teach/${encodeURIComponent(l.code)}"><span class="spread"><span class="pill">${l.code}</span><span class="small muted">${n} slides · ~${Math.max(5, Math.round(n * 0.9))} min</span></span><b>${l.title}</b>
      <span class="tcbar"><i style="width:${pc}%"></i></span>${p?.done ? html`<span class="small ok">${icon('check')} Done${p.seen ? ` · ${p.right}/${p.seen} right` : ''}</span>` : p?.i ? html`<span class="small muted">${pc}% · carry on</span>` : html`<span class="small muted">Start</span>`}</a>`; };
  const dk = deck(bid); const inDeck = Object.keys(dk).length; const due = dueCards(bid, notes).length;
  const nx = Object.values(dk).map((c) => c.due).filter((d) => d > localISO()).sort()[0];
  mount(el, html`<div class="phead"><h1>Teach me</h1><p class="muted">A lecture taught to you from its real slides, in short sections: guess first, learn one point at a time, explain it back, get checked straight away, recall it, fix what you missed, then review it on the days it is about to fade.</p></div>
    ${contStrip(bid, { here: '' })}
    ${inDeck ? html`<section class="card teach-due section ${due ? 'is-due' : ''}"><div>${icon('cal')}</div><div><b>${due ? `${due} slide${due === 1 ? '' : 's'} to review today` : 'Review: nothing due today'}</b><p class="small muted">${due ? 'A few minutes now keeps what you learnt from fading. Mixed across your lectures.' : `${inDeck} slides in your review deck.${nx ? ` Next review ${fmtDay(nx)}.` : ''}`}</p></div>${due ? html`<a class="btn primary" href="#/teach/review">Review now ${icon('right')}</a>` : ''}</section>` : ''}
    <ol class="teach-how section" tabindex="0" aria-label="How Teach me works"><li><b>Guess</b><span>A question before each section</span></li><li><b>Learn</b><span>The real slide, one point at a time</span></li><li><b>Check</b><span>A question on each slide straight away</span></li><li><b>Recall</b><span>Say the key points before you see them</span></li><li><b>Review</b><span>Missed slides again, then after 1, 3, 7… days</span></li></ol>
    <details class="hacks section teach-why-how"><summary>Why Teach me works this way</summary><ul>
      <li><b>Testing yourself and spreading study over days</b> are the two techniques rated most useful in the large review of study methods by Dunlosky and colleagues (Psychological Science in the Public Interest, 2013). Rereading and highlighting were rated low.</li>
      <li><b>Guessing before you learn</b>, even wrongly, makes the answer easier to remember once it is taught (the pretesting effect: Richland, Kornell and Kao, 2009; Kornell, Hays and Bjork, 2009).</li>
      <li><b>Getting a missed point right again, then reviewing it on later days</b> (successive relearning: Rawson and Dunlosky) gives long-lasting memory for the same study time.</li>
      <li><b>Explaining it in your own words</b> (self-explanation) shows you the gaps you cannot see when you just read. <b>Mixing earlier slides</b> into the recap (interleaving) trains you to tell them apart, as the exam will.</li>
      <li><b>“How sure are you?”</b> Mistakes you were sure about are the easiest to correct for good once you notice them (the hypercorrection effect: Butterfield and Metcalfe, 2001), so Teach me points them out.</li></ul></details>
    <div id="lfbar"></div><p class="muted section" data-lfempty hidden>No lecture matches this filter.</p>
    ${cont.length ? html`<section class="section" data-lfsec><h2>Carry on</h2><div class="tgrid">${cont.map(tile)}</div></section>` : ''}
    ${weeks.map((w) => html`<section class="section" data-lfsec data-fold="${w}"><h2>Week ${w}</h2><div class="tgrid">${lecs.filter((l) => l.week === w).map(tile)}</div></section>`)}
    ${other.length ? html`<section class="section" data-lfsec data-fold="x"><h2>Other lectures</h2><div class="tgrid">${other.map(tile)}</div></section>` : ''}`);
  lfMount(el.querySelector('#lfbar'), b, lecs.map((l) => l.code), () => lfApply(el, b)); foldSections(el, { key: 'teach', open: currentWeek(b) }); lfApply(el, b);
}
