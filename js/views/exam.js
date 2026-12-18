import * as store from '../store.js';
import { html, mount, icon, on, $, fmtDay, localISO, pct, raw } from '../ui.js';
import { block, questions, topics } from './common.js';
import { runQuiz } from './quiz.js';

/** Weighted sample without replacement: questions asked more often are more likely (like the real paper's high-yield topics). */
function sample(pool, n) {
  const p = pool.map((q) => ({ q, k: Math.random() ** (1 / (1 + Math.log2(q.n))) }));
  return p.sort((a, b) => b.k - a.k).slice(0, n).map((x) => x.q);
}

/** The paper(s) a bank label names, e.g. "Final B4/8 (EBM)" -> { kind: 'Final', batch: '4&8' }. */
function papersOf(label) {
  const out = [];
  for (const part of String(label).split(/,\s*(?=(?:Mid|Final) B)/)) {
    const m = /^(Mid|Final) B(.+?)(?:\s+\(.*)?$/.exec(part.trim()); if (!m) continue;
    const makeup = /make-up$/i.test(m[2]);
    let batch = m[2].replace(/\s*make-up$/i, '').replace(/\s+/g, '').replace(/[/-]/g, '&');
    if (m[1] === 'Final' && batch === '7M') batch = '7M&3F'; // the same paper, labelled two ways in the bank
    out.push({ kind: m[1], batch, makeup, key: `${m[1]}:${batch}${makeup ? ':makeup' : ''}` });
  }
  return out;
}
/** Every past paper the bank can rebuild: its MCQs in bank order. Recalled questions without choices are left out. */
export function pastPapers(qs) {
  const m = new Map();
  for (const q of qs) {
    if (q.short) continue;
    for (const p of new Map(q.papers.flatMap(papersOf).map((x) => [x.key, x])).values()) {
      const e = m.get(p.key) || m.set(p.key, { ...p, qs: [], own: false }).get(p.key);
      e.qs.push(q);
    }
  }
  const num = (b) => Math.max(...(b.match(/\d+/g) || [0]).map(Number));
  return [...m.values()].filter((p) => p.qs.length >= 5).map((p) => ({ ...p, own: p.qs.every((q) => q.own), name: `${p.kind === 'Mid' ? 'Midterm' : 'Final'} · Batch ${p.batch.replace(/&/g, ' & ')}${p.makeup ? ' (make-up)' : ''}` }))
    .sort((a, b) => (a.kind === b.kind ? num(b.batch) - num(a.batch) || b.qs.length - a.qs.length : a.kind === 'Final' ? -1 : 1));
}

export async function render(el) {
  const [b, qs, tps] = await Promise.all([block(), questions(), topics()]);
  const bid = b.block.id; let stop = null;
  const mcq = qs.filter((q) => !q.short);
  const midCodes = new Set(b.lectures.filter((l) => l.week && l.week <= 3).map((l) => l.code));
  const isMid = (q) => q.lec.split(' + ').some((c) => midCodes.has(c)) || ['Case 1', 'Case 2', 'Case 3'].includes(q.lec);
  const PRESETS = [
    { id: 'final', name: 'Final written exam', desc: '60 MCQs from every lecture, PBL and theme session · 2 min per MCQ = 120 min · each question = 0.5% of the block grade (30% ÷ 60).', n: 60, w: 0.5, pool: () => mcq.filter((q) => q.lec !== 'APP'), exam: 'final' },
    { id: 'mid', name: 'Midterm-style (weeks 1–3)', desc: '50 MCQs · 100 min · 0.5% each (25% ÷ 50, block book §2.2). Good for revising the first half before the final.', n: 50, w: 0.5, pool: () => mcq.filter(isMid), exam: 'mid' },
    { id: 'theme', name: 'Theme MCQs (CDT, PPD & EBM)', desc: '6 MCQs · 12 min · 0.5% each (3% ÷ 6). Sat with the final written exam.', n: 6, w: 0.5, pool: () => mcq.filter((q) => q.lec === 'EBM·PPD·CDT'), exam: 'theme' },
    { id: 'quick', name: 'Quick 20', desc: '20 mixed MCQs · 40 min. A short daily check.', n: 20, w: null, pool: () => mcq.filter((q) => q.lec !== 'APP') },
  ];
  const papers = pastPapers(qs);
  function home() {
    const active = store.get('exam:active', null); const hist = store.results(bid);
    const last = (key) => hist.find((r) => r.exam === 'paper:' + key);
    const ex = hist.filter((r) => r.mode === 'exam' && r.n >= 5).slice(0, 12).reverse();
    const fin = b.block.exams?.find((x) => x.id === 'final' && x.date); const days = fin ? Math.ceil((new Date(fin.date + 'T00:00:00') - new Date(localISO() + 'T00:00:00')) / 864e5) : null;
    const lecAgg = {}; for (const r of ex) for (const l of r.byLec || []) { const a = lecAgg[l.lec] || (lecAgg[l.lec] = { lec: l.lec, title: l.title, n: 0, r: 0 }); a.n += l.n; a.r += l.r; }
    const weak = Object.values(lecAgg).filter((a) => a.n >= 4 && a.lec !== 'APP' && a.r / a.n < 0.75).sort((a, c) => a.r / a.n - c.r / c.n).slice(0, 4);
    const pc = (r) => Math.round(r.right / r.n * 100); const last5 = ex.slice(-5); const avg = last5.length ? Math.round(last5.reduce((a, r) => a + pc(r), 0) / last5.length) : null;
    const record = ex.length ? html`<section class="card section exrec"><div class="spread"><h2 style="margin:0">Your exam record</h2><span class="muted small">${ex.length} timed exam${ex.length > 1 ? 's' : ''}</span></div>
      <div class="exrec-g"><div class="exnums"><div><b>${Math.max(...ex.map(pc))}%</b><span>best</span></div><div><b>${avg}%</b><span>average of your last ${last5.length}</span></div>${days != null && days >= 0 ? html`<div><b>${days}</b><span>day${days === 1 ? '' : 's'} to the final</span></div>` : ''}</div>
      <svg class="exbars" viewBox="0 0 ${Math.max(ex.length, 10) * 40} 130" role="img" aria-label="Your last exams, percent right"><line x1="0" x2="${Math.max(ex.length, 10) * 40}" y1="${110 - 60 * 0.9}" y2="${110 - 60 * 0.9}" class="exline"/><text x="${Math.max(ex.length, 10) * 40 - 2}" y="${110 - 60 * 0.9 - 4}" class="d" style="text-anchor:end">60%</text>${raw(ex.map((r, i) => { const h = Math.max(3, pc(r) * 0.9); return `<g><rect x="${i * 40 + 8}" y="${110 - h}" width="24" height="${h}" rx="4" class="${pc(r) >= 75 ? 'g' : pc(r) >= 60 ? 'a' : 'r'}"><title>${r.title.replace(/[<&"]/g, '')} · ${r.right}/${r.n}</title></rect><text x="${i * 40 + 20}" y="${104 - h}">${pc(r)}</text><text x="${i * 40 + 20}" y="126" class="d">${new Date(r.at).getDate()}/${new Date(r.at).getMonth() + 1}</text></g>`; }).join(''))}</svg></div>
      ${weak.length ? html`<p class="small" style="margin:6px 0 0"><span class="muted">Weakest in your exams:</span> ${weak.map((a) => html`<a class="chip" href="#/practice/${encodeURIComponent(a.lec)}">${a.lec} · ${Math.round(a.r / a.n * 100)}%</a> `)}</p>` : ''}</section>` : '';
    mount(el, html`<div class="phead"><h1>Exam simulator</h1><p class="muted">Timed like the real thing (block book: 2 minutes per MCQ). No answers until you submit. Your exam is saved if you leave — you can resume it.</p></div>
      ${record}
      ${Array.isArray(active?.qids) ? html`<div class="note info spread" style="margin-top:12px"><span><b>Unfinished exam:</b> ${active.title} · saved ${fmtDay(localISO(new Date(active.at || Date.now())))}</span><span class="row"><button class="btn primary sm" data-resume>${icon('play')} Resume</button><button class="btn sm" data-discard>Discard</button></span></div>` : ''}
      <div class="card section spread" style="margin-top:16px"><span><b>How the exam looks</b><br><span class="small muted">“Exam hall” copies the computer-based exam the college uses: questions down the side, round answer buttons, highlighter, notes, flag for review.</span></span>
        <div class="seg" role="group" aria-label="Exam look"><button data-look="hall" aria-pressed="${store.settings().hall !== false}">Exam hall</button><button data-look="b15" aria-pressed="${store.settings().hall === false}">B15 style</button></div></div>
      <a class="card spread section" href="#/adaptive" style="text-decoration:none;color:inherit"><span><b>${icon('target')} Adaptive test</b><br><span class="small muted">20 questions that get harder when you answer right and easier when you miss, then a predicted score for the final.</span></span><span class="btn primary sm">Start</span></a>
      <div class="grid wide section">${PRESETS.map((p) => { const n = Math.min(p.n, p.pool().length); return html`<article class="card"><h3>${p.name}</h3><p class="muted small">${p.desc}</p><div class="spread"><span class="pill">${n} Qs · ${n * 2} min</span><button class="btn primary" data-p="${p.id}">${icon('clock')} Start</button></div></article>`; })}</div>
      <section class="section"><h2>Sit a real past paper</h2>
        <p class="muted" style="max-width:70ch">One batch’s own exam, timed at 2 minutes per question, no answers until you submit. These papers were recalled by students, so each one is as complete as that batch’s recall, the original order is not known, and recalled questions without choices are left out.</p>
        ${['Final', 'Mid'].map((kind) => { const list = papers.filter((p) => p.kind === kind); return list.length ? html`<h3 style="margin:22px 0 10px">${kind === 'Final' ? 'Finals' : 'Midterms (weeks 1–3)'}</h3><div class="papers">${list.map((p) => { const r = last(p.key); return html`<button class="paper" data-paper="${p.key}"><span class="sres-t"><b>${p.name.split(' · ')[1]}${p.own ? ' · our midterm' : ''}</b><small class="muted">${p.qs.length} questions · ${p.qs.length * 2} min</small></span>${r ? html`<span class="pill ${pct(r.right, r.n) >= 70 ? 'ok' : pct(r.right, r.n) >= 50 ? 'warn' : 'bad'}">last ${pct(r.right, r.n)}%</span>` : html`<span class="pill">not sat</span>`}</button>`; })}</div>` : ''; })}
      </section>
      <section class="card section stack"><h2>Custom exam</h2>
        <div class="grid tight">${tps.filter((t) => t.code !== 'APP').map((t) => html`<label class="check small"><input type="checkbox" name="lec" value="${t.code}"> <span><b>${t.code}</b> ${t.title}</span></label>`)}</div>
        <div class="row"><label class="field" style="max-width:180px">Questions<input type="number" id="cn" min="5" max="200" value="30"></label><label class="check"><input type="checkbox" id="untimed"> Untimed</label></div>
        <div class="row end"><button class="btn primary" data-custom>${icon('play')} Start custom exam</button></div></section>`);
  }
  function startWith(list, title, secs, w, examName, resume) {
    const qids = list.map((q) => q.id); const sig = qids.join(',');
    if (!resume) store.set('exam:active', { sig, qids, title, left: secs, ans: {}, flags: [], i: 0, at: Date.now(), secs, w, examName });
    else { const a = store.get('exam:active'); store.set('exam:active', { ...a, qids }); }
    const box = document.createElement('div'); el.replaceChildren(box);
    stop = runQuiz(box, { bid, qs: list, mode: 'exam', hall: store.settings().hall !== false, seconds: secs, title, sig, weightPerQ: w, examName, onExit: () => { stop?.(); location.hash = '#/progress'; }, onRetry: (wr) => { stop?.(); const b2 = document.createElement('div'); el.replaceChildren(b2); stop = runQuiz(b2, { bid, qs: wr, mode: 'tutor', title: 'Retry missed questions', onExit: () => { location.hash = '#/progress'; } }); } });
  }
  home();
  on(el, 'click', '[data-p]', (e, t) => { const p = PRESETS.find((x) => x.id === t.dataset.p); const list = sample(p.pool(), p.n); startWith(list, p.name, list.length * 120, p.w, p.exam); });
  on(el, 'click', '[data-paper]', (e, t) => { const p = papers.find((x) => x.key === t.dataset.paper); if (p) startWith(p.qs, `${p.name} · past paper`, p.qs.length * 120, null, 'paper:' + p.key); });
  on(el, 'click', '[data-custom]', () => {
    const sel = [...el.querySelectorAll('input[name=lec]:checked')].map((i) => i.value);
    const pool = mcq.filter((q) => (sel.length ? sel.includes(q.lec) : q.lec !== 'APP'));
    const n = Math.max(1, Math.min(+$('#cn', el).value || 30, pool.length));
    const list = sample(pool, n); startWith(list, `Custom exam · ${n} questions`, $('#untimed', el).checked ? 0 : n * 120, null, null);
  });
  on(el, 'click', '[data-resume]', () => {
    const a = store.get('exam:active'); const byId = new Map(qs.map((q) => [q.id, q]));
    const list = a.qids.map((id) => byId.get(id)).filter(Boolean);
    startWith(list, a.title, a.left, a.w, a.examName, true);
  });
  on(el, 'click', '[data-look]', (e, t) => { store.saveSettings({ hall: t.dataset.look === 'hall' }); el.querySelectorAll('[data-look]').forEach((b) => b.setAttribute('aria-pressed', b === t)); });
  on(el, 'click', '[data-discard]', () => { store.del('exam:active'); home(); });
  return () => stop?.();
}
