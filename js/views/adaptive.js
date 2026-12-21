// Adaptive test (#/adaptive): MCQs that get harder after a right answer and easier after a wrong one, then an
// estimate of the score on a final-style paper.
// Model: one-parameter (Rasch), chance of a right answer = 1 / (1 + e^(difficulty − ability)).
// Difficulty comes from the batch's own answers when at least 8 students answered the question (How the batch did),
// otherwise from the question itself: EXCEPT/NOT stems, long stems and more choices count as harder, often-asked
// questions as easier.
// Ability is estimated on a grid (Bayesian, prior N(0, 1.2²)), so the range shown is honest: wide after a few
// answers, narrower as answers come in. "Until it is sure" stops once the range is narrow enough.
// The next question is the one nearest your current level, spread over lectures and subjects so one topic can't
// decide the result.
import * as store from '../store.js';
import { html, mount, icon, on, raw, rich, fmtTime, toTop, reveal } from '../ui.js';
import { block, questions, aiQuestions, flagPills, qFoot, reportMistake } from './common.js';
import { batchStats, fillBatch } from '../batch.js';

const logistic = (x) => 1 / (1 + Math.exp(-x));
const GRID = Array.from({ length: 161 }, (_, i) => -4 + i * 0.05);
const PRIOR = 1.2;
const AUTO = { min: 12, max: 40, sd: 0.4 };

/** Posterior over ability given answers [{ d, ok }]: weights on GRID, mean, sd, and the 10th / 90th percentile index. */
function posterior(resp, mu = 0, sdPrior = PRIOR) {
  const lp = GRID.map((t) => -((t - mu) ** 2) / (2 * sdPrior ** 2) + resp.reduce((a, r) => { const p = logistic(t - r.d); return a + Math.log(r.ok ? p : 1 - p); }, 0));
  const m = Math.max(...lp); const w = lp.map((x) => Math.exp(x - m)); const s = w.reduce((a, b) => a + b, 0); const pw = w.map((x) => x / s);
  const mean = GRID.reduce((a, t, i) => a + t * pw[i], 0); const sd = Math.sqrt(GRID.reduce((a, t, i) => a + (t - mean) ** 2 * pw[i], 0));
  const at = (f) => { let c = 0; for (let i = 0; i < GRID.length; i++) { c += pw[i]; if (c >= f) return i; } return GRID.length - 1; };
  return { pw, mean, sd, lo: at(0.1), hi: at(0.9) };
}
/** Expected share right on a set of questions at each GRID ability; every lecture (or PBL case) weighs the same, like a paper spread over the block. */
function scoreCurve(items, D) {
  if (!items.length) return GRID.map(() => 0);
  const cnt = new Map(); for (const q of items) cnt.set(q.lec, (cnt.get(q.lec) || 0) + 1);
  const ws = items.map((q) => 1 / cnt.get(q.lec)); const W = ws.reduce((a, b) => a + b, 0); const ds = items.map(D);
  return GRID.map((t) => ds.reduce((a, d, i) => a + ws[i] * logistic(t - d), 0) / W);
}
const predict = (post, S) => ({ est: Math.round(100 * post.pw.reduce((a, p, i) => a + p * S[i], 0)), lo: Math.round(100 * S[post.lo]), hi: Math.round(100 * S[post.hi]) });
const level = (theta) => Math.max(1, Math.min(5, Math.round(3 + theta * 1.2)));
const dots = (n, of = 5) => '●'.repeat(n) + '○'.repeat(of - n);
const hardness = (d) => (d < -1 ? ['easy', 'ok'] : d < -0.2 ? ['fairly easy', 'ok'] : d < 0.6 ? ['medium', 'warn'] : ['hard', 'bad']);
const sureness = (sd) => Math.max(0, Math.min(5, Math.round(((PRIOR - sd) / (PRIOR - AUTO.sd)) * 5)));

const SCOPES = [['all', 'Whole final'], ['after', 'Weeks 4–8'], ['mid', 'Weeks 1–3'], ['pick', 'Pick weeks']];
const LENS = [[10, 'Quick · 10'], [20, 'Standard · 20'], [30, 'Precise · 30'], ['auto', 'Until it is sure']];
const SRC = [['bank', 'Past papers'], ['mix', 'Past papers + AI practice'], ['ai', 'AI practice only']];
const isCase = (q) => /^Case /.test(q.lec);
const isTheme = (q) => q.lec === 'EBM·PPD·CDT' || /^EBM\b/.test(q.lec);

export async function render(el) {
  const [b, bank] = await Promise.all([block(), questions()]); const bid = b.block.id;
  let ai = null; const loadAI = async () => (ai ||= (await aiQuestions()).filter((q) => !q.short && q.ch?.length && q.lec !== 'APP'));
  const mcq = bank.filter((q) => !q.short && q.lec !== 'APP' && q.ch?.length);
  const stats = await batchStats(bid, mcq.map((q) => q.id)).catch(() => ({}));
  const lecBy = new Map(b.lectures.map((l) => [l.code, l]));
  const lecOf = (q) => { for (const c of String(q.lec).split(' + ')) if (lecBy.get(c)) return lecBy.get(c); return null; };
  const weekOf = (q) => lecOf(q)?.week || (isCase(q) ? Math.min(8, parseInt(q.lec.slice(5)) || 0) : null);
  const subjOf = (q) => (isCase(q) ? 'PBL cases' : isTheme(q) ? 'Theme sessions (EBM, PPD, CDT)' : lecOf(q)?.subject || 'Other lectures');
  const groupOf = (q) => (isCase(q) ? 'pbl' : isTheme(q) ? 'theme' : weekOf(q) ? 'w' + weekOf(q) : null);
  const dc = new Map();
  const D = (q) => {
    if (dc.has(q.id)) return dc.get(q.id);
    const s = stats[q.id]; let d;
    if (s && s.t >= 8) { const p = Math.min(0.97, Math.max(0.03, s.r / s.t)); d = Math.log((1 - p) / p); }
    else d = -0.6 + (store.isNegative(q.stem) ? 0.5 : 0) + (q.stem.length > 220 ? 0.3 : 0) - Math.min(0.8, Math.log(q.n || 1) * 0.35) + 0.25 * ((q.ch.length || 4) - 4);
    dc.set(q.id, d); return d;
  };
  const cfg = () => { const c = { len: 20, scope: 'all', src: 'bank', fresh: false, weeks: [], ...store.get('adaptive:cfg', {}) }; if (!Array.isArray(c.weeks)) c.weeks = []; return c; };
  const setCfg = (p) => store.set('adaptive:cfg', { ...cfg(), ...p });
  const inScope = (c) => (q) => {
    if (c.scope === 'all') return !isTheme(q);
    if (c.scope === 'after') return !isTheme(q) && (weekOf(q) || 0) >= 4;
    if (c.scope === 'mid') return !isTheme(q) && (weekOf(q) || 9) <= 3;
    return c.weeks.includes(groupOf(q));
  };
  const scopeName = (c) => (c.scope === 'pick' ? (c.weeks.length ? c.weeks.map((g) => (g === 'pbl' ? 'PBL' : g === 'theme' ? 'Theme' : 'Wk ' + g.slice(1))).join(', ') : 'nothing picked') : SCOPES.find((s) => s[0] === c.scope)[1]);
  async function poolFor(c) {
    const src = c.src === 'ai' ? await loadAI() : c.src === 'mix' ? [...mcq, ...(await loadAI())] : mcq;
    let p = src.filter(inScope(c)); let freshOff = false;
    if (c.fresh) { const s = store.qstat(bid); const since = Date.now() - 7 * 864e5; const f = p.filter((q) => !(s[q.id]?.last > since)); if (f.length >= 40) p = f; else freshOff = true; }
    return { pool: p, freshOff };
  }
  const curves = new Map();
  const curveFor = (key, items) => (curves.get(key) || curves.set(key, scoreCurve(items, D)).get(key));
  const lookup = async () => { const m = new Map(mcq.map((q) => [q.id, q])); for (const q of await loadAI()) m.set(q.id, q); return m; };
  const hist = () => store.results(bid).filter((r) => r.mode === 'adaptive');
  const fmtD = (t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

  // ---------- the test
  let st = null; let pool = []; let QS = new Map(); let estItems = [];
  function persist() { if (st && !st.done) store.set('adaptive:active', { cfg: st.cfg, ids: st.ids, picks: st.picks, ok: st.ok, ds: st.ds, tr: st.tr, secs: st.secs, cur: st.cur?.id || null, at: Date.now() }); }
  async function begin(c, saved) {
    const r = await poolFor(c); pool = r.pool; QS = await lookup();
    estItems = mcq.filter(inScope(c)); if (!estItems.length) estItems = pool;
    if (pool.length < 5) { home('There are too few questions in what you picked. Pick more weeks.'); return; }
    st = { cfg: c, ids: [], picks: [], ok: [], ds: [], tr: [], secs: [], cur: null, picked: null, t0: Date.now(), freshOff: r.freshOff, done: false };
    const prev = hist().find((x) => x.ad?.scope === scopeName(c) && x.ad.tr?.length && (x.ad.src === 'ai') === (c.src === 'ai'));
    st.start = prev ? 0.5 * prev.ad.tr.at(-1)[0] : 0; // begin near half your last level, then let the answers move it
    if (saved) {
      Object.assign(st, { ids: saved.ids || [], picks: saved.picks || [], ok: saved.ok || [], ds: saved.ds || [], tr: saved.tr || [], secs: saved.secs || [] });
      const keep = st.ids.map((id) => QS.has(id)); for (const k of ['ids', 'picks', 'ok', 'ds', 'tr', 'secs']) st[k] = st[k].filter((_, i) => keep[i]);
      if (saved.cur && QS.has(saved.cur) && !st.ids.includes(saved.cur)) { st.cur = QS.get(saved.cur); st.t0 = Date.now(); toTop(); draw(); return; }
    }
    next();
  }
  const theta = () => (st.tr.length ? st.tr.at(-1)[0] : st.start);
  const sdNow = () => (st.tr.length ? st.tr.at(-1)[1] : PRIOR);
  const target = () => (st.cfg.len === 'auto' ? AUTO.max : st.cfg.len);
  const finished = () => { const n = st.ids.length; if (st.cfg.len === 'auto') return n >= AUTO.max || (n >= AUTO.min && sdNow() <= AUTO.sd); return n >= st.cfg.len; };
  function pickNext() {
    const used = new Set(st.ids); const lecN = new Map(); const subN = new Map();
    for (const id of st.ids) { const q = QS.get(id); lecN.set(q.lec, (lecN.get(q.lec) || 0) + 1); subN.set(subjOf(q), (subN.get(subjOf(q)) || 0) + 1); }
    const share = new Map(); for (const q of pool) share.set(subjOf(q), (share.get(subjOf(q)) || 0) + 1 / pool.length);
    const t = theta(); let best = null; let bs = Infinity;
    for (const q of pool) {
      if (used.has(q.id)) continue; const s = subjOf(q);
      const sc = Math.abs(D(q) - t) + 0.6 * (lecN.get(q.lec) || 0) + 0.4 * Math.max(0, (subN.get(s) || 0) - share.get(s) * st.ids.length) + Math.random() * 0.35;
      if (sc < bs) { bs = sc; best = q; }
    }
    return best;
  }
  function next() { toTop(); st.cur = finished() ? null : pickNext(); st.picked = null; st.t0 = Date.now(); if (!st.cur) return end(); persist(); draw(); }
  function draw() {
    const q = st.cur; const n = st.ids.length + (st.picked ? 0 : 1); const auto = st.cfg.len === 'auto'; const lv = level(theta());
    const right = st.picked && st.picked === q.key[0]; const d = D(q); const [hw, hc] = hardness(d); const bs = stats[q.id];
    mount(el, html`<div class="adq">
      <div class="adq-top"><b>${auto ? `Question ${n}` : `Question ${n} of ${st.cfg.len}`}</b>
        <span class="pill" title="The level of the questions you are getting now">Level <span class="addots">${dots(lv)}</span></span>
        ${auto ? html`<span class="pill" title="How narrow the estimate is. The test stops when it is full (at least ${AUTO.min} questions, at most ${AUTO.max}).">How sure <span class="addots">${dots(sureness(sdNow()))}</span></span>` : ''}
        <span class="adtrail" aria-label="${st.ok.filter(Boolean).length} right, ${st.ok.filter((x) => !x).length} missed so far">${st.ok.map((o) => html`<i class="${o ? 'ok' : 'bad'}"></i>`)}</span></div>
      <div class="bar adbar"><i style="width:${Math.round(Math.min(1, (st.ids.length) / target()) * 100)}%"></i></div>
      <article class="card section"><div class="meta"><span class="pill block">${q.lec}</span>${flagPills(q)}</div><p class="muted small" style="margin:0 0 6px">${q.lecture}</p><div class="q">${q.stem}</div>
        <div class="opts">${q.ch.map(([l, t]) => html`<button class="opt ${st.picked ? (l === q.key[0] ? 'right' : st.picked === l ? 'wrong' : '') : ''}" data-a="${l}" ${st.picked ? 'disabled' : ''}><span class="l">${l}</span><span class="t">${t}</span></button>`)}</div>
        ${st.picked ? html`<div class="why note ${right ? 'ok' : 'bad'}"><b>${right ? 'Correct.' : `Answer: ${q.key[0]}.`}</b> ${rich(q.why || '')}</div>
          <p class="small muted adhow">This question: <span class="pill ${hc}">${hw}</span> ${bs && bs.t >= 8 ? `· ${Math.round((bs.r / bs.t) * 100)}% of ${bs.t} students got it right` : '· judged from the question, the batch has not answered it enough yet'} · your level now ${dots(level(theta()))}</p>
          ${qFoot(q)}<div class="row end" style="margin-top:12px"><button class="btn primary" data-n>${finished() ? 'See my estimate' : 'Next'} ${icon('right')}</button></div>` : ''}</article>
      <div class="row adq-foot"><button class="btn ghost sm" data-quit>${icon('left')} Leave (saved)</button>${st.ids.length >= 8 && !finished() ? html`<button class="btn sm" data-stop>${icon('target')} Stop and see my estimate</button>` : ''}<span class="muted small keyhint">Keys: A–E to answer, Enter for next</span></div></div>`);
    fillBatch(el, bid).catch(() => {});
  }
  function answer(l) {
    if (!st || st.picked || !st.cur) return; const q = st.cur; st.picked = l; const ok = l === q.key[0]; const secs = Math.round((Date.now() - st.t0) / 1000);
    st.ids.push(q.id); st.picks.push(l); st.ok.push(ok); st.ds.push(+D(q).toFixed(2)); st.secs.push(secs);
    const p = posterior(st.ids.map((_, i) => ({ d: st.ds[i], ok: st.ok[i] }))); st.tr.push([+p.mean.toFixed(2), +p.sd.toFixed(2)]);
    store.recordAnswer(bid, q.id, ok); store.logAnswer(bid, { q: q.id, ok, conf: null, neg: store.isNegative(q.stem), chg: false, secs, lec: q.lec });
    if (!q.ai) import('../batch.js').then((m) => m.sendAnswer(bid, q.id, ok)).catch(() => {});
    store.set('adaptive:active', { cfg: st.cfg, ids: st.ids, picks: st.picks, ok: st.ok, ds: st.ds, tr: st.tr, secs: st.secs, cur: null, at: Date.now() });
    draw(); reveal(el.querySelector('.why'));
  }
  function end() {
    if (!st || !st.ids.length) { store.del('adaptive:active'); st = null; return home(); }
    st.done = true; store.del('adaptive:active');
    const S = curveFor('scope:' + scopeName(st.cfg), estItems); const post = posterior(st.ids.map((_, i) => ({ d: st.ds[i], ok: st.ok[i] }))); const pr = predict(post, S);
    const byLec = new Map(); st.ids.forEach((id, i) => { const q = QS.get(id); const a = byLec.get(q.lec) || byLec.set(q.lec, { lec: q.lec, title: q.lecture, n: 0, r: 0 }).get(q.lec); a.n++; if (st.ok[i]) a.r++; });
    const rec = { id: store.uid(), at: Date.now(), title: 'Adaptive test · ' + scopeName(st.cfg) + (st.cfg.src === 'ai' ? ' · AI questions only' : ''), mode: 'adaptive', exam: 'adaptive', n: st.ids.length, right: st.ok.filter(Boolean).length, secs: st.secs.reduce((a, x) => a + x, 0), byLec: [...byLec.values()], est: pr.est, lo: pr.lo, hi: pr.hi,
      ad: { scope: scopeName(st.cfg), wide: st.cfg.scope === 'all', len: st.cfg.len, src: st.cfg.src, ids: st.ids, a: st.picks.join(''), ok: st.ok.map((x) => (x ? 1 : 0)).join(''), ds: st.ds, tr: st.tr, secs: st.secs } };
    store.addResult(bid, rec); st = null; results(rec, true);
  }

  // ---------- results (also used to reopen a past attempt)
  async function results(rec, fresh) {
    if (!QS.size) QS = await lookup();
    const ad = rec.ad; const items = ad.ids.map((id, i) => ({ q: QS.get(id), a: ad.a[i], ok: ad.ok[i] === '1', d: ad.ds[i], tr: ad.tr[i], secs: ad.secs?.[i] })).filter((x) => x.q);
    const prev = hist().find((x) => x.id !== rec.id && x.at < rec.at && x.ad?.scope === ad.scope && x.est != null);
    const delta = prev ? rec.est - prev.est : null; const sdEnd = ad.tr.at(-1)?.[1] ?? PRIOR; const width = rec.hi - rec.lo;
    // by subject: each subject's answers, pulled toward the overall level (few answers say little on their own)
    const overall = ad.tr.at(-1)?.[0] ?? 0; const sub = new Map();
    for (const x of items) { const k = subjOf(x.q); (sub.get(k) || sub.set(k, []).get(k)).push(x); }
    const scopeItems = mcq.filter((q) => (ad.wide ? !isTheme(q) : true));
    const subj = [...sub.entries()].map(([k, xs]) => { const p = posterior(xs.map((x) => ({ d: x.d, ok: x.ok })), overall, 0.7); const its = scopeItems.filter((q) => subjOf(q) === k); return { k, n: xs.length, r: xs.filter((x) => x.ok).length, ...predict(p, curveFor('subj:' + k, its.length ? its : xs.map((x) => x.q))) }; }).sort((a, c) => a.est - c.est);
    const missedLec = [...new Map(items.filter((x) => !x.ok).map((x) => [x.q.lec, x.q])).values()];
    const marks = ad.wide ? Math.round((rec.est / 100) * 60) : null;
    mount(el, html`<div class="phead"><h1>Your adaptive test</h1><p class="muted">${rec.title.replace('Adaptive test · ', '')} · ${fmtD(rec.at)} · ${rec.n} questions${rec.secs ? ` · ${fmtTime(rec.secs)}` : ''}</p></div>
      <section class="card adres"><div class="adres-ring"><div class="ring" style="--p:${rec.est}"><div>${rec.est}%</div></div></div>
        <div><p class="muted small" style="margin:0">Estimated score on ${ad.wide ? 'a final-style paper (one question per lecture)' : `a paper on ${ad.scope.toLowerCase()}`}</p>
          <p class="adres-big">Likely between <b>${rec.lo}%</b> and <b>${rec.hi}%</b>${marks != null ? html` <span class="muted">· about ${marks} of 60 written MCQs</span>` : ''}</p>
          <p class="small" style="margin:4px 0">You got <b>${rec.right}/${rec.n}</b> right here. ${width <= 14 ? 'The range is narrow: a fairly firm estimate.' : width <= 24 ? 'The range is moderate: more questions would narrow it.' : 'The range is wide: a longer test would make it firmer.'}${delta != null ? html` <span class="pill ${delta > 0 ? 'ok' : delta < 0 ? 'bad' : ''}">${delta > 0 ? '+' : ''}${delta} since ${fmtD(prev.at)}</span>` : ''}</p>
          <p class="small muted" style="margin:6px 0 0">An estimate, not a promise. The range is where your score lands 8 times in 10 if the question difficulties are right. Difficulties are sharper for questions many students have answered.</p></div></section>
      <div class="row" style="margin-top:14px"><button class="btn primary" data-again>${icon('refresh')} Another test, same settings</button><button class="btn" data-home>${icon('gear')} Change settings</button>${missedLec.length ? html`<a class="btn" href="#/mistakes">${icon('redo')} My mistakes</a>` : ''}</div>
      <section class="card section"><h2 style="margin-top:0">How the test moved</h2>${pathSVG(items)}
        <p class="small muted adleg"><span><i class="lv"></i> your level, with its range</span><span><i class="dot ok"></i> question you got right</span><span><i class="dot bad"></i> question you missed</span><span>Higher = harder questions.</span></p></section>
      ${subj.length ? html`<section class="card section"><h2 style="margin-top:0">By subject</h2><p class="small muted" style="margin-top:0">Predicted share right in each subject, from this test. A subject with 1–2 questions leans on your overall level, so read it as a hint.</p>
        <div class="adsub">${subj.map((s) => html`<div class="adsub-r"><span><b>${s.k}</b> <span class="muted small">${s.r}/${s.n} right</span></span><div class="bar ${s.est >= 70 ? 'ok' : s.est >= 55 ? 'warn' : 'bad'}"><i style="width:${s.est}%"></i></div><b class="small">${s.est}%</b></div>`)}</div></section>` : ''}
      ${missedLec.length ? html`<section class="section"><h2>Lectures to go back to</h2><p class="small muted">The lectures of the questions you missed. Practise their past-paper questions, or have the lecture taught again.</p>
        <div class="stack">${missedLec.map((q) => { const c0 = q.lec.split(' + ')[0]; const isL = !!lecBy.get(c0); return html`<div class="card spread adlec"><span><span class="pill block">${q.lec}</span> ${q.lecture}</span><span class="row" style="gap:6px"><a class="btn sm" href="#/practice/${encodeURIComponent(q.lec)}">${icon('quiz')} Practise</a>${isL ? html`<a class="btn sm" href="#/teach/${encodeURIComponent(c0)}">${icon('play')} Teach me</a>` : ''}</span></div>`; })}</div></section>` : ''}
      <section class="section"><div class="spread"><h2 style="margin:0">Every answer</h2><button class="btn ghost sm" data-openall>Open all</button></div>
        <div class="stack" style="margin-top:12px">${items.map((x, k) => { const [hw, hc] = hardness(x.d); return html`<details class="card adrv"><summary><span class="adrv-n">${k + 1}</span><span class="adrv-t"><b>${x.q.lec}</b> ${x.q.stem.length > 120 ? x.q.stem.slice(0, 118) + '…' : x.q.stem}</span><span class="pill ${hc}">${hw}</span><span class="pill ${x.ok ? 'ok' : 'bad'}">${x.ok ? 'right' : 'missed'}</span></summary>
          <div class="adrv-b"><div class="meta">${flagPills(x.q)}</div><p class="muted small" style="margin:0 0 6px">${x.q.lecture}</p><div class="q">${x.q.stem}</div>
            <div class="opts">${x.q.ch.map(([l, t]) => html`<div class="opt ${l === x.q.key[0] ? 'right' : x.a === l ? 'wrong' : ''}" aria-disabled="true"><span class="l">${l}</span><span class="t">${t}</span>${x.a === l ? html`<span class="small muted">your answer</span>` : ''}</div>`)}</div>
            <div class="why note ${x.ok ? 'ok' : 'bad'}"><b>${x.ok ? 'Correct.' : `Answer: ${x.q.key[0]}.`}</b> ${rich(x.q.why || '')}</div>${qFoot(x.q)}</div></details>`; })}</div></section>`);
    fillBatch(el, bid).catch(() => {});
    if (fresh) el.querySelector('.adres')?.scrollIntoView?.({ block: 'start' });
  }
  function pathSVG(items) {
    const n = items.length; const W = Math.max(600, n * 26 + 50); const H = 190; const y = (t) => 95 - Math.max(-3, Math.min(3, t)) * 27; const x = (i) => 40 + i * ((W - 60) / Math.max(1, n - 1));
    const tr = items.map((it) => it.tr || [0, PRIOR]);
    const band = tr.map((t, i) => `${x(i).toFixed(1)},${y(t[0] + t[1]).toFixed(1)}`).concat(tr.map((t, i) => `${x(i).toFixed(1)},${y(t[0] - t[1]).toFixed(1)}`).reverse()).join(' ');
    const line = tr.map((t, i) => `${x(i).toFixed(1)},${y(t[0]).toFixed(1)}`).join(' ');
    return raw(`<div class="adpath-w"><svg class="adpath" viewBox="0 0 ${W} ${H}" role="img" aria-label="Your level after each question, and how hard each question was">
      ${[2, 0, -2].map((t) => `<line x1="34" x2="${W - 10}" y1="${y(t)}" y2="${y(t)}" class="g"/>`).join('')}
      <text x="4" y="${y(2) + 4}" class="d">hard</text><text x="4" y="${y(0) + 4}" class="d">mid</text><text x="4" y="${y(-2) + 4}" class="d">easy</text>
      ${n > 1 ? `<polygon points="${band}" class="band"/><polyline points="${line}" class="lv"/>` : ''}
      ${items.map((it, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(it.d).toFixed(1)}" r="5" class="${it.ok ? 'ok' : 'bad'}"><title>${i + 1}. ${String(it.q.lec).replace(/[<&"]/g, '')}: ${it.ok ? 'right' : 'missed'}</title></circle>`).join('')}
      ${items.map((_, i) => (n <= 20 || i % 5 === 4 || i === 0 ? `<text x="${x(i).toFixed(1)}" y="${H - 4}" class="d" style="text-anchor:middle">${i + 1}</text>` : '')).join('')}
    </svg></div>`);
  }

  // ---------- start page
  async function home(msg) {
    const c = cfg(); const active = store.get('adaptive:active', null); const H = hist();
    const { pool: p, freshOff } = await poolFor(c);
    const groups = [...Array.from({ length: 8 }, (_, i) => ['w' + (i + 1), 'Week ' + (i + 1)]), ['pbl', 'PBL cases'], ['theme', 'Theme (EBM, PPD, CDT)']];
    const gN = new Map(); for (const q of (c.src === 'ai' ? await loadAI() : c.src === 'mix' ? [...mcq, ...(await loadAI())] : mcq)) { const g = groupOf(q); if (g) gN.set(g, (gN.get(g) || 0) + 1); }
    // level by subject, from every adaptive answer of the last 30 days (latest answer per question)
    const since = Date.now() - 30 * 864e5; const lastAns = new Map();
    for (const r of [...H].reverse()) if (r.at >= since && r.ad?.ids) r.ad.ids.forEach((id, i) => lastAns.set(id, { d: r.ad.ds[i], ok: r.ad.ok[i] === '1' }));
    if (lastAns.size && !QS.size) QS = await lookup();
    const sub = new Map(); for (const [id, v] of lastAns) { const q = QS.get(id); if (!q) continue; const k = subjOf(q); (sub.get(k) || sub.set(k, { q: [], r: [] }).get(k)); sub.get(k).q.push(q); sub.get(k).r.push(v); }
    const lvl = [...sub.entries()].filter(([, v]) => v.r.length >= 3).map(([k, v]) => { const its = mcq.filter((q) => subjOf(q) === k); return { k, n: v.r.length, ...predict(posterior(v.r), curveFor('subj:' + k, its.length ? its : v.q)) }; }).sort((a, c2) => a.est - c2.est);
    const thin = [...sub.entries()].filter(([, v]) => v.r.length < 3).map(([k]) => k);
    const trend = H.filter((r) => r.est != null).slice(0, 12).reverse();
    mount(el, html`<div class="phead"><h1>Adaptive test</h1><p class="muted" style="max-width:72ch">Questions that get harder when you answer right and easier when you miss, so each one tells the site as much as possible about your level. At the end you get a predicted score with an honest range, your level by subject, and the lectures to go back to.</p></div>
      ${msg ? html`<div class="note warn" style="margin-top:12px">${msg}</div>` : ''}
      ${active?.ids ? html`<div class="note info spread" style="margin-top:12px"><span><b>Unfinished test:</b> ${scopeName({ ...c, ...active.cfg })} · ${active.ids.length} answered</span><span class="row"><button class="btn primary sm" data-resume>${icon('play')} Resume</button><button class="btn sm" data-discard>Discard</button></span></div>` : ''}
      <section class="card section adopts">
        <div><b class="small">Length</b><div class="seg" role="group" aria-label="Length">${LENS.map(([k, t]) => html`<button data-len="${k}" aria-pressed="${String(c.len) === String(k)}">${t}</button>`)}</div></div>
        <div><b class="small">Covers</b><div class="seg" role="group" aria-label="Covers">${SCOPES.map(([k, t]) => html`<button data-scope="${k}" aria-pressed="${c.scope === k}">${t}</button>`)}</div></div>
        ${c.scope === 'pick' ? html`<div class="adwk">${groups.map(([g, t]) => html`<button class="chip" data-wk="${g}" aria-pressed="${c.weeks.includes(g)}">${t} <span class="muted small">${gN.get(g) || 0}</span></button>`)}</div>` : ''}
        <div><b class="small">Questions from</b><div class="seg" role="group" aria-label="Questions from">${SRC.map(([k, t]) => html`<button data-src="${k}" aria-pressed="${c.src === k}">${t}</button>`)}</div></div>
        <label class="check small"><input type="checkbox" id="adfresh" ${c.fresh ? 'checked' : ''}> Skip questions I answered in the last 7 days</label>
        <p class="small muted" style="margin:0">${c.len === 'auto' ? `Stops as soon as the estimate is firm: at least ${AUTO.min} questions, at most ${AUTO.max}. ` : `${c.len} questions, about ${Math.round(c.len * 1.2)} minutes. `}${c.scope === 'all' ? 'Every lecture and PBL case of the block (the theme sessions are a separate part of the final). ' : c.scope === 'after' ? 'Weeks 4–8, the part the midterm did not test, with their PBL cases. ' : c.scope === 'mid' ? 'Weeks 1–3 with PBL cases 1–3. ' : ''}${c.src === 'ai' ? 'Only the AI practice questions written from the slides (marked ✦), so you meet questions you have not seen in past papers. The predicted score is still for a past-paper style exam, and it is rougher: AI questions have no batch answers yet, so their difficulty is judged from the question alone.' : c.src === 'mix' ? 'AI practice questions written from the slides join the past papers (marked ✦); the predicted score is still for a past-paper style exam.' : 'Real questions from past batches’ papers.'}${freshOff ? ' Too few questions are left after skipping the recent ones, so they are included.' : ''}</p>
        <div class="spread adgo"><span><b>${p.length}</b> questions to draw from</span><button class="btn primary" data-start ${p.length >= 5 ? '' : 'disabled'}>${icon('target')} Start</button></div></section>
      ${trend.length ? html`<section class="card section"><div class="spread"><h2 style="margin:0">Your estimates</h2><span class="muted small">${H.length} test${H.length > 1 ? 's' : ''}</span></div>${trendSVG(trend)}</section>` : ''}
      ${lvl.length ? html`<section class="card section"><h2 style="margin-top:0">Your level by subject</h2><p class="small muted" style="margin-top:0">From your adaptive answers of the last 30 days (${lastAns.size} questions). Weakest first.</p>
        <div class="adsub">${lvl.map((s) => html`<div class="adsub-r"><span><b>${s.k}</b> <span class="muted small">${s.n} answers</span></span><div class="bar ${s.est >= 70 ? 'ok' : s.est >= 55 ? 'warn' : 'bad'}"><i style="width:${s.est}%"></i></div><b class="small">${s.est}%</b></div>`)}</div>
        ${thin.length ? html`<p class="small muted" style="margin:10px 0 0">Not enough answers yet: ${thin.join(', ')}.</p>` : ''}</section>` : ''}
      ${H.some((r) => r.ad?.ids) ? html`<details class="card section adpast"><summary><b>Past tests</b> <span class="muted small">· open one to see every answer again</span></summary><div class="stack" style="margin-top:10px">${H.filter((r) => r.ad?.ids).slice(0, 30).map((r) => html`<div class="exatt-r"><span class="sres-t"><b>${r.ad.scope}${r.ad.src === 'ai' ? html` <span class="pill">AI only</span>` : ''}</b><small class="muted">${fmtD(r.at)} · ${r.right}/${r.n} right</small></span><span class="pill ${r.est >= 70 ? 'ok' : r.est >= 55 ? 'warn' : 'bad'}">${r.est}%</span><button class="btn sm" data-rv="${r.id}">${icon('eye')} Review</button></div>`)}</div></details>` : ''}
      <details class="card section hacks"><summary><b>How it works</b></summary><div class="small" style="max-width:72ch">
        <p>Each question has a difficulty. When at least 8 students of the batch have answered it, the difficulty comes from how many got it right. Otherwise it is judged from the question: “EXCEPT / NOT” stems, long stems and more choices count as harder, questions asked in many past papers as easier.</p>
        <p>After every answer the site updates its estimate of your level, then picks the next question nearest that level. It also spreads the questions over lectures and subjects, so one topic cannot decide the result.</p>
        <p>The predicted score is the share you would get right on a paper with one question per lecture, worked out from your level and the difficulty of every question in the part you picked. The range is where your score lands 8 times in 10. It narrows with more questions, and the estimate gets sharper as more of the batch answers questions.</p>
        <p>The real paper’s split by lecture is not published, so “one question per lecture” is an assumption.</p></div></details>`);
  }
  function trendSVG(rs) {
    const n = rs.length; const W = Math.max(600, n * 48 + 40); const H = 160; const y = (v) => 130 - v * 1.1; const x = (i) => 30 + i * ((W - 50) / Math.max(1, n - 1));
    return raw(`<div class="adpath-w"><svg class="adtrend" viewBox="0 0 ${W} ${H}" role="img" aria-label="Your estimated scores, oldest to newest">
      ${[50, 75, 100].map((v) => `<line x1="26" x2="${W - 10}" y1="${y(v)}" y2="${y(v)}" class="g"/><text x="2" y="${y(v) + 4}" class="d">${v}</text>`).join('')}
      ${rs.map((r, i) => `${r.lo != null ? `<line x1="${x(i)}" x2="${x(i)}" y1="${y(r.hi)}" y2="${y(r.lo)}" class="rng"/>` : ''}`).join('')}
      ${n > 1 ? `<polyline points="${rs.map((r, i) => `${x(i)},${y(r.est)}`).join(' ')}" class="lv"/>` : ''}
      ${rs.map((r, i) => `<circle cx="${x(i)}" cy="${y(r.est)}" r="5" class="pt"><title>${new Date(r.at).toLocaleDateString('en-GB')} · ${r.est}%${r.lo != null ? ` (${r.lo}–${r.hi}%)` : ''}</title></circle><text x="${x(i)}" y="${y(r.est) - 9}" class="v">${r.est}</text><text x="${x(i)}" y="${H - 4}" class="d" style="text-anchor:middle">${new Date(r.at).getDate()}/${new Date(r.at).getMonth() + 1}</text>`).join('')}
    </svg></div>`);
  }

  // ---------- events
  on(el, 'click', '[data-len]', (e, t) => { setCfg({ len: t.dataset.len === 'auto' ? 'auto' : +t.dataset.len }); home(); });
  on(el, 'click', '[data-scope]', (e, t) => { setCfg({ scope: t.dataset.scope }); home(); });
  on(el, 'click', '[data-src]', (e, t) => { setCfg({ src: t.dataset.src }); home(); });
  on(el, 'click', '[data-wk]', (e, t) => { const w = new Set(cfg().weeks); w.has(t.dataset.wk) ? w.delete(t.dataset.wk) : w.add(t.dataset.wk); setCfg({ weeks: [...w] }); home(); });
  on(el, 'change', '#adfresh', (e, t) => { setCfg({ fresh: t.checked }); home(); });
  on(el, 'click', '[data-start]', () => { store.del('adaptive:active'); begin(cfg()); });
  on(el, 'click', '[data-resume]', () => { const a = store.get('adaptive:active', null); if (a) begin({ ...cfg(), ...a.cfg }, a); });
  on(el, 'click', '[data-discard]', () => { store.del('adaptive:active'); home(); });
  on(el, 'click', '[data-a]', (e, t) => answer(t.dataset.a));
  on(el, 'click', '[data-n]', () => next());
  on(el, 'click', '[data-stop]', () => { if (st && !st.picked) st.cur = null; end(); });
  on(el, 'click', '[data-quit]', () => { persist(); st = null; home(); });
  on(el, 'click', '[data-again]', () => begin(cfg()));
  on(el, 'click', '[data-home]', () => home());
  on(el, 'click', '[data-rv]', (e, t) => { const r = hist().find((x) => x.id === t.dataset.rv); if (r) results(r); });
  on(el, 'click', '[data-openall]', (e, t) => { const ds = [...el.querySelectorAll('details.adrv')]; const open = !ds.every((d) => d.open); ds.forEach((d) => { d.open = open; }); t.textContent = open ? 'Close all' : 'Open all'; });
  on(el, 'click', '[data-report]', async (e, t) => { const q = (QS.size ? QS : await lookup()).get(t.dataset.report); if (q) reportMistake(q); });
  function key(e) {
    if (!st || st.done || !st.cur || e.target.closest?.('input,textarea,select') || e.metaKey || e.ctrlKey || e.altKey) return;
    if (document.querySelector('dialog[open], .viewer')) return;
    const k = e.key.toUpperCase(); const L = /^[1-5]$/.test(k) ? 'ABCDE'[+k - 1] : k;
    if (!st.picked && /^[A-E]$/.test(L) && st.cur.ch.some((c) => c[0] === L)) { e.preventDefault(); answer(L); }
    else if (st.picked && (e.key === 'Enter' || e.key === 'ArrowRight')) { e.preventDefault(); next(); }
  }
  document.addEventListener('keydown', key);
  await home();
  return () => { persist(); document.removeEventListener('keydown', key); };
}
