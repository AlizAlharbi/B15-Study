// The quiz engine used by the question bank (tutor mode) and the exam simulator (timed).
import * as store from '../store.js';
import { html, mount, icon, on, toast, confirmBox, fmtTime, pct, shareOrCopy, download, debounce, $, esc } from '../ui.js';
import { flagPills, tierOf, qFoot, reportMistake } from './common.js';
import { hydrate, imgURL } from '../data.js';
import { openViewer } from './viewer.js';

const letter = (q) => (q.short ? null : q.key[0]);
const keyNote = (q) => (q.short ? '' : q.key.slice(1).replace(/^[\s—-]+/, '').trim());

/**
 * opts: { bid, qs, mode: 'tutor'|'exam', seconds, title, weightPerQ, examName, onExit }
 * Returns a cleanup function (stops the timer).
 */
export function runQuiz(el, opts) {
  const { bid, qs, mode } = opts;
  const st = { i: 0, ans: {}, flags: new Set(), struck: {}, revealed: {}, start: Date.now(), spent0: 0, done: false, left: opts.seconds || 0 };
  const saved = mode === 'exam' ? store.get('exam:active', null) : null;
  if (mode === 'tutor') { const fl = store.flagged(bid); for (const q of qs) if (fl[q.id]) st.flags.add(q.id); } // flags kept from before
  if (saved && saved.sig === opts.sig) { Object.assign(st, { i: Math.min(saved.i || 0, qs.length - 1), ans: saved.ans || {}, flags: new Set(saved.flags || []), left: saved.left, spent0: saved.spent || 0 }); }
  let timer = null;
  // Time actually spent on this set, across leaving and resuming.
  const spent = () => st.spent0 + (Date.now() - st.start) / 1000;
  const persist = () => { if (mode === 'exam' && !st.done) store.set('exam:active', { ...store.get('exam:active', {}), sig: opts.sig, i: st.i, ans: st.ans, flags: [...st.flags], left: st.left, spent: spent(), title: opts.title, at: Date.now() }); };
  // Tutor mode marks only what you answered; an exam counts every question, like the real paper.
  const counted = (q) => (mode === 'exam' ? !q.short || st.ans[q.id] != null : st.ans[q.id] != null);
  const missed = (q) => !q.short && counted(q) && st.ans[q.id] !== letter(q);

  function tick() {
    st.left--; const t = $('#tm', el);
    if (t) { t.textContent = fmtTime(st.left); t.classList.toggle('low', st.left < 300); }
    if (st.left % 15 === 0) persist();
    if (st.left <= 0) { toast('Time is up'); finish(); }
  }
  if (mode === 'exam' && opts.seconds) timer = setInterval(tick, 1000);

  function qView() {
    const q = qs[st.i]; const a = st.ans[q.id]; const showKey = mode === 'tutor' && (a != null || st.revealed[q.id]);
    const [tier, tc] = tierOf(q.n); const qsS = store.qstat(bid)[q.id];
    return html`
    <div class="spread" style="margin-bottom:12px">
      <div class="row"><b>Question ${st.i + 1} of ${qs.length}</b>${mode === 'exam' && opts.seconds ? html`<span class="pill" aria-label="Time left">${icon('clock')} <span class="timer" id="tm">${fmtTime(st.left)}</span></span>` : ''}</div>
      <div class="row"><button class="btn sm ${st.flags.has(q.id) ? 'primary' : ''}" data-flag aria-pressed="${st.flags.has(q.id)}" title="Flag (F)">${icon('flag')} Flag</button>
        <button class="btn sm" data-star aria-pressed="${!!qsS?.star}" title="Save to my starred list">${icon('star')} ${qsS?.star ? 'Starred' : 'Star'}</button>
        ${mode === 'exam' ? html`<button class="btn sm primary" data-submit>Submit</button>` : html`<button class="btn sm" data-exit>Finish</button>`}</div>
    </div>
    <article class="card" aria-live="polite">
      <div class="meta"><span class="pill block">${q.lec}</span>${mode === 'tutor' && !q.ai ? html`<span class="pill ${tc}" title="How many past papers asked it">${tier}</span>` : ''}${mode === 'tutor' ? flagPills(q) : ''}</div>
      <p class="muted small" style="margin:0 0 6px">${q.lecture}</p>
      ${q.imgs?.length ? html`<div class="qimgs">${q.imgs.map((n, k) => html`<button class="qimg" data-zoom="${k}" aria-label="Enlarge picture ${k + 1}"><img data-img="${n}" alt="Station picture ${k + 1}"></button>`)}</div>` : ''}
      <div class="q" id="qstem">${q.stem}</div>
      ${q.short ? html`<div class="note">Short-answer question (the bank kept no options). Think of your answer, then reveal it.</div>
        ${showKey ? html`<div class="note ok" style="margin-top:10px"><b>Answer:</b> ${q.key}</div><div class="row" style="margin-top:10px"><button class="btn sm" data-self="1">${icon('check')} I got it</button><button class="btn sm" data-self="0">${icon('x')} I missed it</button></div>` : html`<button class="btn primary" style="margin-top:10px" data-reveal>Reveal answer</button>`}`
      : html`<div class="opts" role="group" aria-labelledby="qstem">${q.ch.map(([l, t]) => {
        let cls = ''; if (showKey) { if (l === letter(q)) cls = 'right'; else if (a === l) cls = 'wrong'; }
        if (st.struck[q.id + l]) cls += ' struck';
        return html`<button class="opt ${cls}" data-opt="${l}" aria-pressed="${a === l}" ${mode === 'tutor' && a != null ? 'disabled' : ''}><span class="l">${l}</span><span class="t">${t}</span><span class="small muted" data-strike="${l}" role="button" aria-label="Cross out ${l}" title="Cross out" style="padding:6px">${icon('x')}</span></button>`;
      })}</div>`}
      ${showKey ? html`<div class="why note ${q.short || a === letter(q) ? 'ok' : 'bad'}">${q.short ? '' : html`<b>${a === letter(q) ? 'Correct.' : `Answer: ${letter(q)}.`}</b> `}${keyNote(q) ? html`<span class="pill bad">${keyNote(q)}</span> ` : ''}${q.why || ''}<div class="muted small" style="margin-top:6px">${q.papers.join(' · ')}</div></div>
      <div class="qnote"><label class="field small">My note on this question <span class="muted" data-qsaved style="font-weight:400"></span><textarea data-qnote="${q.id}" maxlength="1500" rows="2" placeholder="Why I missed it, a memory trick, what the doctor said… Saved on this device.">${store.qnotes(bid)[q.id] || ''}</textarea></label></div>${qFoot(q)}` : ''}
      ${mode === 'tutor' && a == null && !q.short ? html`<button class="btn ghost sm" style="margin-top:10px" data-reveal>${icon('eye')} Show answer</button>` : ''}
    </article>
    <div class="spread" style="margin-top:14px"><button class="btn" data-prev ${st.i === 0 ? 'disabled' : ''}>${icon('left')} Previous</button><span class="muted small">Keys: A–E answer · ← → move · F flag</span><button class="btn primary" data-next>${st.i === qs.length - 1 ? (mode === 'exam' ? 'Review & submit' : 'Finish') : 'Next'} ${icon('right')}</button></div>
    <details class="card" style="margin-top:14px" ${qs.length <= 60 ? 'open' : ''}><summary><b>All questions</b> · ${Object.keys(st.ans).length} answered · ${st.flags.size} flagged</summary>
      <div class="qnav" style="margin-top:10px">${qs.map((x, k) => {
        let c = ''; if (st.ans[x.id] != null) c = mode === 'tutor' && !x.short ? (st.ans[x.id] === letter(x) ? 'right' : 'wrong') : 'ans';
        return html`<button data-go="${k}" class="${c} ${st.flags.has(x.id) ? 'flag' : ''} ${k === st.i ? 'cur' : ''}" aria-label="Question ${k + 1}${st.ans[x.id] != null ? ', answered' : ''}${st.flags.has(x.id) ? ', flagged' : ''}">${k + 1}</button>`;
      })}</div></details>`;
  }
  const draw = () => { mount(el, html`<h1 style="font-size:1.4rem">${opts.title}</h1>${qView()}`); hydrate(el); };
  on(el, 'click', '[data-zoom]', (e, t) => { const q = qs[st.i]; openViewer(q.imgs.map((n) => ({ src: imgURL(n), cap: q.lecture })), { start: +t.dataset.zoom, title: q.lecture }); });

  function answer(l) {
    const q = qs[st.i]; if (st.done || q.short) return;
    if (mode === 'tutor' && st.ans[q.id] != null) return;
    st.ans[q.id] = l;
    if (mode === 'tutor') store.recordAnswer(bid, q.id, l === letter(q));
    persist(); draw();
  }
  function move(d) { st.i = Math.max(0, Math.min(qs.length - 1, st.i + d)); persist(); draw(); window.scrollTo({ top: 0, behavior: 'smooth' }); }

  async function finish() {
    if (st.done) return; st.done = true; clearInterval(timer); document.removeEventListener('keydown', key); store.del('exam:active');
    const scored = qs.filter(counted);
    if (!scored.length) return opts.onExit?.(); // nothing answered: nothing to mark or save
    let right = 0; const byLec = {};
    for (const q of scored) {
      const ok = q.short ? st.ans[q.id] === '1' : st.ans[q.id] === letter(q);
      if (ok) right++;
      if (mode === 'exam' && st.ans[q.id] != null) store.recordAnswer(bid, q.id, ok);
      const b = byLec[q.lec] || (byLec[q.lec] = { lec: q.lec, title: q.lecture, n: 0, r: 0 }); b.n++; if (ok) b.r++;
    }
    const res = { id: store.uid(), at: Date.now(), title: opts.title, mode, n: scored.length, right, secs: Math.round(spent()), weight: opts.weightPerQ || null, exam: opts.examName || null, byLec: Object.values(byLec) };
    store.addResult(bid, res);
    results(res);
  }

  function results(res) {
    const p = pct(res.right, res.n);
    const wrong = qs.filter(missed);
    const marks = res.weight ? (res.right * res.weight).toFixed(1) : null;
    mount(el, html`<div class="card fade-in" style="text-align:center">
      <div class="ring" style="--p:${p};margin:8px auto 14px"><div>${p}%</div></div>
      <h1 style="font-size:1.6rem">${res.right} / ${res.n} correct</h1>
      <p class="muted">${opts.title} · ${fmtTime(res.secs)}${marks ? html` · worth <b>${marks}%</b> of your block grade at ${res.weight}% per question (block book)` : ''}</p>
      <p>${p >= 85 ? 'Excellent — exam-ready on this set.' : p >= 70 ? 'Solid. Review the misses below and you’ll lock these in.' : p >= 50 ? 'Getting there. Go through the explanations, then retry the missed ones.' : 'A tough set. Read each explanation, then retry the missed questions in tutor mode.'}</p>
      <div class="row" style="justify-content:center"><button class="btn primary" data-share>${icon('share')} Share result</button><button class="btn" data-card>${icon('dl')} Result card (PNG)</button>${wrong.length ? html`<button class="btn" data-retry>${icon('refresh')} Retry ${wrong.length} missed</button>` : ''}<button class="btn" data-exit>Done</button></div>
    </div>
    <section class="section"><h2>By lecture</h2><div class="card">${res.byLec.sort((a, b) => a.r / a.n - b.r / b.n).map((b) => html`<div style="margin:10px 0"><div class="spread small"><span><b>${b.lec}</b> ${b.title}</span><span>${b.r}/${b.n}</span></div><div class="bar ${pct(b.r, b.n) >= 70 ? 'ok' : pct(b.r, b.n) >= 50 ? 'warn' : 'bad'}"><i style="width:${pct(b.r, b.n)}%"></i></div></div>`)}</div></section>
    <section class="section"><h2>Review</h2><div class="seg" role="group" aria-label="Review filter"><button data-rf="wrong" aria-pressed="true">Missed (${wrong.length})</button><button data-rf="flag" aria-pressed="false">Flagged (${st.flags.size})</button><button data-rf="all" aria-pressed="false">All</button></div><div id="rv" class="stack" style="margin-top:14px"></div></section>`);
    const rv = (f) => {
      const list = qs.filter((q) => f === 'all' || (f === 'flag' ? st.flags.has(q.id) : missed(q)));
      mount($('#rv', el), list.length ? html`${list.map((q) => html`<article class="card"><div class="meta"><span class="pill block">${q.lec}</span>${flagPills(q)}</div><p class="q" style="font-size:1rem">${q.stem}</p>
        ${q.ch.map(([l, t]) => html`<div style="padding:6px 10px;border-radius:9px;margin:3px 0;${l === letter(q) ? 'background:var(--ok-bg);font-weight:650' : st.ans[q.id] === l ? 'background:var(--bad-bg)' : ''}"><b>${l}.</b> ${t} ${l === letter(q) ? '✓' : st.ans[q.id] === l ? '✗ your answer' : ''}</div>`)}
        ${q.short ? html`<p><b>Answer:</b> ${q.key}</p>` : st.ans[q.id] == null ? html`<p class="pill warn">Not answered</p>` : ''}
        <p class="small" style="margin-top:8px">${keyNote(q) ? html`<span class="pill bad">${keyNote(q)}</span> ` : ''}<b>Why:</b> ${q.why}</p>${store.qnotes(bid)[q.id] ? html`<div class="mynote small"><b>My note:</b> ${store.qnotes(bid)[q.id]}</div>` : ''}<p class="muted small">${q.papers.join(' · ')}</p>${qFoot(q)}</article>`)}` : html`<p class="muted">Nothing here.</p>`);
    };
    rv('wrong');
    on(el, 'click', '[data-rf]', (e, t) => { el.querySelectorAll('[data-rf]').forEach((b) => b.setAttribute('aria-pressed', b === t)); rv(t.dataset.rf); });
    const shareText = () => `B15 Study · ${opts.title}\n${res.right}/${res.n} correct (${p}%) in ${fmtTime(res.secs)}${marks ? `\n≈ ${marks}% of the block grade` : ''}\nWeakest: ${res.byLec.slice(0, 2).map((b) => b.title).join(', ')}`;
    el.querySelector('[data-share]').onclick = async () => { const blob = await card(res, p, marks); shareOrCopy({ title: 'B15 Study result', text: shareText(), file: blob ? new File([blob], 'b15-result.png', { type: 'image/png' }) : null }); };
    el.querySelector('[data-card]').onclick = async () => { const blob = await card(res, p, marks); if (blob) download(blob, 'b15-result.png'); };
    el.querySelector('[data-retry]')?.addEventListener('click', () => { opts.onRetry?.(wrong); });
    el.querySelectorAll('[data-exit]').forEach((b) => b.addEventListener('click', () => opts.onExit?.()));
  }

  async function card(res, p, marks) {
    const c = document.createElement('canvas'); c.width = 1080; c.height = 1080; const g = c.getContext('2d');
    const col = getComputedStyle(document.documentElement).getPropertyValue('--block').trim() || '#0E7C86';
    g.fillStyle = col; g.fillRect(0, 0, 1080, 1080);
    g.fillStyle = 'rgba(255,255,255,.12)'; g.beginPath(); g.arc(900, 180, 260, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.font = '700 46px Inter, system-ui, sans-serif'; g.fillText('B15 Study', 80, 130);
    g.font = '500 34px Inter, system-ui, sans-serif'; wrap(g, opts.title, 80, 210, 920, 44);
    g.lineWidth = 34; g.strokeStyle = 'rgba(255,255,255,.25)'; g.beginPath(); g.arc(540, 560, 190, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = '#fff'; g.beginPath(); g.arc(540, 560, 190, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * p) / 100); g.stroke();
    g.textAlign = 'center'; g.font = '800 120px Inter, system-ui, sans-serif'; g.fillText(p + '%', 540, 600);
    g.font = '600 40px Inter, system-ui, sans-serif'; g.fillText(`${res.right} / ${res.n} correct · ${fmtTime(res.secs)}`, 540, 850);
    if (marks) { g.font = '500 32px Inter, system-ui, sans-serif'; g.fillText(`≈ ${marks}% of the block grade`, 540, 900); }
    g.font = '500 28px Inter, system-ui, sans-serif'; g.fillStyle = 'rgba(255,255,255,.8)'; g.fillText('Made with ♥ by A A · KSAU-HS B15', 540, 1010);
    return new Promise((r) => c.toBlob(r, 'image/png'));
  }
  function wrap(g, text, x, y, w, lh) { const words = String(text).split(' '); let line = ''; for (const wd of words) { if (g.measureText(line + wd).width > w) { g.fillText(line, x, y); line = ''; y += lh; } line += wd + ' '; } g.fillText(line, x, y); }

  // ---- events
  on(el, 'click', '[data-report]', (e, t) => { const q = qs.find((x) => x.id === t.dataset.report); if (q) reportMistake(q); });
  const saveNote = debounce((t) => { store.setQnote(bid, t.dataset.qnote, t.value); const s = t.closest('.qnote')?.querySelector('[data-qsaved]'); if (s) s.textContent = t.value.trim() ? '· saved' : ''; }, 350);
  el.addEventListener('input', (e) => { if (e.target.matches?.('[data-qnote]')) saveNote(e.target); });
  el.addEventListener('change', (e) => { if (e.target.matches?.('[data-qnote]')) store.setQnote(bid, e.target.dataset.qnote, e.target.value); });
  on(el, 'click', '[data-opt]', (e, t) => { if (e.target.closest('[data-strike]')) return; answer(t.dataset.opt); });
  on(el, 'click', '[data-strike]', (e, t) => { e.stopPropagation(); const k = qs[st.i].id + t.dataset.strike; st.struck[k] = !st.struck[k]; draw(); });
  on(el, 'click', '[data-next]', () => { if (st.i === qs.length - 1) { mode === 'exam' ? submit() : finish(); } else move(1); });
  on(el, 'click', '[data-prev]', () => move(-1));
  on(el, 'click', '[data-go]', (e, t) => { st.i = +t.dataset.go; persist(); draw(); });
  on(el, 'click', '[data-flag]', () => { const id = qs[st.i].id; const on2 = !st.flags.has(id); on2 ? st.flags.add(id) : st.flags.delete(id); store.setFlag(bid, id, on2); persist(); draw(); toast(on2 ? 'Flagged. Find it under Flagged questions' : 'Flag taken off'); });
  on(el, 'click', '[data-star]', () => { const on2 = store.toggleStar(bid, qs[st.i].id); toast(on2 ? 'Starred' : 'Removed from starred'); draw(); });
  on(el, 'click', '[data-reveal]', () => { st.revealed[qs[st.i].id] = true; draw(); });
  on(el, 'click', '[data-self]', (e, t) => { const q = qs[st.i]; st.ans[q.id] = t.dataset.self; store.recordAnswer(bid, q.id, t.dataset.self === '1'); move(1); });
  on(el, 'click', '[data-submit]', () => submit());
  el.addEventListener('click', (e) => { if (e.target.closest('[data-exit]') && !st.done) { st.revealed = {}; finish(); } });
  async function submit() {
    const un = qs.filter((q) => !q.short && st.ans[q.id] == null).length;
    if (await confirmBox('Submit the exam?', un ? `${un} question${un > 1 ? 's are' : ' is'} unanswered and ${st.flags.size} flagged.` : `All answered${st.flags.size ? `, ${st.flags.size} flagged` : ''}.`, { ok: 'Submit' })) finish();
  }
  function key(e) {
    if (st.done || e.target.closest?.('input,textarea,select') || e.metaKey || e.ctrlKey || e.altKey) return;
    if (document.querySelector('dialog[open], .viewer')) return; // a pop-up or the photo viewer has the keyboard
    const k = e.key.toUpperCase();
    if (/^[A-E]$/.test(k) && qs[st.i].ch.some((c) => c[0] === k)) answer(k);
    else if (e.key === 'ArrowRight') move(1); else if (e.key === 'ArrowLeft') move(-1);
    else if (k === 'F') { el.querySelector('[data-flag]')?.click(); }
  }
  document.addEventListener('keydown', key);
  draw();
  return () => { clearInterval(timer); persist(); document.removeEventListener('keydown', key); };
}
export { esc };
