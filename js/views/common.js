// Shared helpers for the views.
import * as D from '../data.js';
import { html, icon, dialog, shareOrCopy, toast, rich, mount } from '../ui.js';

export const TYPE_COLOR = { Lecture: '#0E7C86', PBL: '#7C3AED', BCS: '#D9622B', CS: '#C2410C', CDS: '#B45309', Tutorial: '#475569', Physiology: '#2563EB', EBM: '#0369A1', PPD: '#BE185D', CDT: '#15803D', Intro: '#64748B', Exam: '#E11D48', Other: '#64748B', SDL: '#64748B', Mine: '#9333EA' };
export const typeColor = (t) => TYPE_COLOR[t] || '#64748B';

/** The small picture of a lecture slide, if there is one: sl_ (used by the bank) or ai_ (used by the AI questions). */
export function slideImg(code, s) { const m = D.manifest()?.img || {}; const c = String(code).replace(/\./g, '-').replace(/\s/g, ''); return [`sl_${c}_${s}.webp`, `ai_${c}_${s}.webp`].find((n) => m[n]) || null; }
export async function block() { return D.data('block'); }
export async function questions() { return (await D.data('questions')) || []; }
/** AI practice questions (aiq.json): written from the lecture slides in the doctors' style. Not past-paper questions. */
export async function aiQuestions() { return (await D.data('aiq').catch(() => null)) || []; }
/** The bank and the AI practice questions together: for pages that look a question up by its number. */
/** Questions written from the batch's important notes (bnotes.json), with the doctor's in-class quiz. */
export async function noteQuestions() { return (await D.data('bnotes').catch(() => null))?.qs || []; }
/** The MCQs the presenting students put at the end of their PPD / CDT / EBM slides (ppdq.json, ids "pq-…"). */
export async function themeQuestions() { return (await D.data('ppdq').catch(() => null)) || { decks: [], qs: [] }; }
export async function allQuestions() { const [a, b, c, d] = await Promise.all([questions(), aiQuestions(), noteQuestions(), themeQuestions()]); return [...a, ...b, ...c, ...d.qs]; }

/** Topics that have bank questions, in schedule order, with counts. */
export async function topics() {
  const [b, qs] = await Promise.all([block(), questions()]);
  const order = new Map(b.lectures.map((l, i) => [l.code, i]));
  const m = new Map();
  for (const q of qs) {
    const t = m.get(q.lec) || { code: q.lec, title: q.lecture, n: 0, occ: 0 };
    t.n++; t.occ += q.n; m.set(q.lec, t);
  }
  const rank = (c) => order.has(c) ? order.get(c) : (c.startsWith('Case') ? 500 + parseInt(c.slice(5)) : c === 'APP' ? 900 : 800);
  return [...m.values()].sort((a, b) => rank(a.code) - rank(b.code));
}
/** Why an AI question is in the "Most likely" set, in one line: the past papers asked the same point, not this question. */
export const topWhy = (t) => { const n = (k, w) => (k ? `${k} past ${w}${k > 1 ? 's' : ''}` : ''); const p = [n(t.f, 'final'), n(t.m, 'midterm')].filter(Boolean).join(' and '); return p ? `Same or a close point in ${p}${t.tn ? ', and in the important notes' : ''}` : 'Named in the important notes'; };
async function topHTML(q) {
  if (!q.top) return ''; const bank = new Map((await questions()).map((x) => [x.id, x])); const past = (q.top.q || []).map((i) => bank.get(i)).filter(Boolean);
  const ans = (x) => (x.short || !x.ch?.length ? x.key : (x.ch.find((c) => c[0] === x.key[0]) || [, x.key])[1]);
  return html`<h4>Why it is in the Most likely set</h4><p style="margin:0">Number ${q.top.r}. ${topWhy(q.top)}.${q.top.tn ? html` <a href="#/inotes/n/${q.top.tn}">Read the note</a>` : ''}</p>
    ${past.length ? html`<p class="small muted" style="margin:8px 0 4px">What the past papers asked:</p><ul class="others">${past.map((x) => html`<li>${x.stem}<br><span class="small"><b>${ans(x)}</b> <span class="muted">· ${x.papers.join(', ')}</span></span></li>`)}</ul>` : ''}
    ${q.top.note ? html`<div class="note warn small" style="margin-top:8px"><b>Past paper and slide differ.</b> ${q.top.note}</div>` : ''}`;
}
export const flagPills = (q) => html`${q.top ? html`<span class="pill mlkp" title="${topWhy(q.top)}. AI-written, not a past exam question.">${icon('target')} Most likely</span>` : ''}${q.tn ? html`<span class="pill tnq" title="Written from a note the batch shared in the Important Notes group, checked against the slides. Not a past exam question.">✎ From the important notes</span>` : ''}${q.ai ? html`<span class="pill aiq" title="Written by AI from the lecture slides, in the doctors' style. Not a past exam question.">✦ AI practice question</span>` : ''}${q.flags.includes('ai') ? html`<span class="pill info" title="The bank kept only the answer; the other choices were written in the bank's style">◆ AI-written choices</span>` : ''}${q.flags.includes('wrong') ? html`<span class="pill bad" title="The bank's printed key disagrees with the slides/textbook">⚠ Bank key corrected</span>` : ''}${q.flags.includes('disputed') ? html`<span class="pill warn">⚑ Disputed — read the explanation</span>` : ''}${q.flags.includes('nokey') ? html`<span class="pill">No key in bank: answer checked by us</span>` : ''}${q.own ? html`<span class="pill block">Our midterm B15/11</span>` : ''}`;
export const tierOf = (n) => (n >= 4 ? ['×' + n, 'bad'] : n === 3 ? ['×3', 'warn'] : n === 2 ? ['×2', 'info'] : ['×1', '']);
export function emptyState(title, body) { return html`<div class="empty"><h3>${title}</h3><p>${body}</p></div>`; }

/** The number shown under every question, and the button that opens the report form. */
export const qFoot = (q) => html`<div class="qfoot"><button class="btn sm" data-qmore="${q.id}" aria-expanded="false">${icon('book')} More explanation</button><span class="qfoot-r"><span data-bstat="${q.id}"></span><span class="muted small">Question ${q.id}</span><button class="btn ghost sm" data-report="${q.id}">${icon('flag')} Report a mistake</button></span></div><div class="more" id="more-${q.id}" hidden></div>`;

/**
 * "More explanation": why the answer is right, where it is in the lecture (slide number = page of the lecture file),
 * the full study note of that slide, and why each of the other choices is wrong (q.wrong, written after checking every
 * answer against the slides). A question without q.wrong shows what the lecture says about the other choices instead.
 */
async function moreHTML(q) {
  const [ex, notes] = await Promise.all([D.data('explain').catch(() => null), D.data('notes').catch(() => null)]);
  const e = (q.ai || q.tn || q.pq) ? q.src : ex?.[q.id]; const codes = (e?.lec || q.lec).split(' + ');
  // A PBL or older question can be answered by a slide of a lecture (e.lec): name that lecture, not the question's own section.
  const from = e?.lec ? `${e.lec} ${(await block().catch(() => null))?.lectures.find((l) => l.code === e.lec)?.title || ''}` : `${q.lec} ${q.lecture}`;
  const ans = q.short ? q.key : `${q.key[0]}. ${(q.ch.find((c) => c[0] === q.key[0]) || [, ''])[1]}`;
  const slide = e?.s && !q.ai && !q.pq ? codes.map((c) => notes?.[c]?.slides.find((s) => s.s === e.s)).find(Boolean) : null;
  const pblN = /^Case (\d+)$/.exec(q.lec)?.[1];
  const where = e?.s ? html`<p style="margin:0 0 8px"><b>${from}</b> · slide <b>${e.s}</b>${e.of ? ` of ${e.of}` : ''} <span class="pill">page ${e.p || e.s} of the lecture file</span>${q.ai ? html` <span class="pill aiq" title="This question was written from this slide">written from this slide</span>` : ''}${e.how === 'near' ? html` <span class="pill warn" title="This question is not printed beside a slide in the annotated lecture, so the slide was found by matching the answer to the slide text">closest slide, matched by text</span>` : ''}</p>
      <p style="margin:0 0 10px"><button class="btn sm" data-openslide="${q.id}">${icon('eye')} Open the ${q.pq ? 'slides' : 'lecture'} at slide ${e.s}</button></p>
      ${e.img ? html`<button class="slidepic" data-slidepic="${q.id}" aria-label="Open slide ${e.s} full screen"><img data-img="${e.img}" alt="Slide ${e.s} of ${from}"><span>${icon('zoom')} Slide ${e.s}</span></button>` : ''}
      ${slide ? html`<div class="slidenote rich"><p style="margin:0 0 6px"><b>Slide ${slide.s} · ${rich(slide.t)}</b></p>
        <ul>${slide.b.map((x) => html`<li>${rich(x.replace(/^[•–]\s*/, ''))}</li>`)}</ul>
        ${slide.table ? html`<div class="scroll" tabindex="0"><table><thead><tr>${slide.table[0].map((c) => html`<th>${rich(c)}</th>`)}</tr></thead><tbody>${slide.table[1].map((r) => html`<tr>${r.map((c) => html`<td>${rich(c)}</td>`)}</tr>`)}</tbody></table></div>` : ''}
        ${slide.one ? html`<p class="small"><b>In one line:</b> ${rich(slide.one)}</p>` : ''}
        ${slide.hack ? html`<div class="hack small"><b>Memory hack:</b> ${rich(slide.hack)}</div>` : ''}
        ${slide.clin ? html`<div class="clin small" style="margin-top:8px"><b>Clinical link:</b> ${rich(slide.clin)}</div>` : ''}</div>` : ''}`
    : e ? html`<p style="margin:0 0 8px">This question could not be tied to one slide of <b>${q.lec} ${q.lecture}</b>. The whole lecture is here:</p><p style="margin:0"><button class="btn sm" data-openslide="${q.id}">${icon('eye')} Open the lecture file</button> <a class="btn sm" href="#/lecture/${encodeURIComponent(codes[0])}">${icon('book')} Lecture page</a></p>`
    : q.tn ? html`<p style="margin:0">This question comes from the slide picture in the note below.</p>`
    : pblN ? html`<p style="margin:0">This is a PBL question, so it has no lecture slide. Its case summary is on the <a href="#/pbl/${pblN}">PBL case ${pblN} page</a>.</p>`
    : q.lec === 'APP' ? html`<p style="margin:0">This question is from older papers outside this year's lectures, so there is no slide to point to.</p>`
    : q.lec.startsWith('EBM') ? html`<p style="margin:0">This question belongs to the EBM, PPD and CDT sessions, so it has no lecture slide. Their files are in the <a href="#/files">EBM, CDT, PPD group of Files</a>.</p>`
    : html`<p style="margin:0">The lecture file for <b>${q.lecture}</b> is not on the site yet. The slide number will show here as soon as the file is added.</p>`;
  const others = e ? q.ch.filter((c) => c[0] !== q.key[0] && e.others?.[c[0]]) : [];
  // Every choice in turn, as in the exam simulator's review: the right one in green with why it is right, each other
  // one with why it is wrong (q.wrong). Used for the AI questions and for the bank questions.
  const every = () => html`<h4>Every choice, explained</h4>
    <div class="exch">${q.ch.map(([l, t]) => { const right = l === q.key[0]; const w = right ? q.why : q.wrong?.[l]; return html`<div class="exch-row ${right ? 'ok' : ''}"><div class="exch-c"><b>${l}.</b> ${t} ${right ? html`<span class="pill ok">✓ correct</span>` : html`<span class="pill">✗</span>`}</div>${w ? html`<div class="exch-w">${rich(w)}</div>` : ''}</div>`; })}</div>`;
  const fromNote = q.tn ? html`<h4>From the important notes</h4>${q.pic ? html`<button class="slidepic" data-notepic="${q.id}" aria-label="Open the quiz picture full screen"><img data-img="${q.pic}" alt="The question as asked in class"><span>${icon('zoom')} As asked in class</span></button>` : ''}<p style="margin:0">${q.papers.join(' · ')} · <a href="#/inotes/n/${q.tn}">Read the note</a></p>` : '';
  if (q.pq) return html`<h4>Why the answer is ${ans}</h4><p style="margin:0">${rich(q.why)}</p>
    <h4>Where it is in the slides</h4>${where}<p class="small muted" style="margin:8px 0 0">${q.papers.join(' · ')}. The answer is the one the presenters gave on slide ${q.src.as}.</p>`;
  if (q.tn && !q.short) return html`<h4>Why the answer is ${ans}</h4><p style="margin:0">${rich(q.why)}</p>
    <h4>Where it is in the slides</h4>${where}${fromNote}`;
  if (q.ai && !q.short) return html`${every()}
    ${await topHTML(q)}
    <h4>Where it is in the slides</h4>${where}`;
  const all = !q.short && q.wrong && q.why;
  return html`${all ? every() : html`<h4>Why the answer is ${ans}</h4>
    <p style="margin:0">${q.why ? rich(q.why) : 'The bank gives no explanation for this question.'}</p>`}
    ${q.flags?.includes('wrong') ? html`<p class="small" style="margin:8px 0 0"><b>About the key:</b> the bank's printed key is different and is most likely wrong. The answer shown here follows the lecture, or the source named above when the slides do not cover it.</p>` : ''}
    <h4>Where it is in the slides</h4>${where}
    ${others.length && !all ? html`<h4>The other choices, in the lecture's words</h4>
      <ul class="others">${others.map((c) => { const o = e.others[c[0]]; return html`<li><b>${c[0]}. ${c[1]}</b> <span class="muted small">· slide ${o.s}</span>${o.x ? html`<br><span class="oq">${rich(o.x)}</span>` : html`<br><span class="muted small">Named on that slide. Open it to see what it is.</span>`}</li>`; })}</ul>
      <p class="small muted" style="margin:6px 0 0">These lines are quoted from the lecture so you can see what each other choice really is.</p>` : ''}`;
}
// One listener for every page that shows questions: the button opens the panel under its question.
// It is data-qmore, not data-more: pages use data-more for their own "Show all" buttons, which redraw the list.
if (typeof document !== 'undefined' && !window.b15More) {
  window.b15More = true;
  document.addEventListener('click', async (ev) => {
    const b = ev.target.closest?.('[data-qmore], [data-openslide], [data-slidepic], [data-notepic]'); if (!b) return;
    const qid = b.dataset.qmore || b.dataset.openslide || b.dataset.slidepic || b.dataset.notepic; const q = (await allQuestions()).find((x) => x.id === qid); if (!q) return;
    if (b.dataset.notepic) {
      const { openViewer } = await import('./viewer.js');
      openViewer([{ src: () => D.imgURL(q.pic), cap: q.papers.join(' · '), alt: 'The question as asked in class' }], { title: 'As asked in class' });
      return;
    }
    if (b.dataset.slidepic) {
      const e = (q.ai || q.tn || q.pq) ? q.src : (await D.data('explain').catch(() => null))?.[qid]; if (!e?.img) return;
      const { openViewer } = await import('./viewer.js');
      openViewer([{ src: () => D.imgURL(e.img), cap: `${e.lec || `${q.lec} ${q.lecture}`} · slide ${e.s}`, alt: `Slide ${e.s} of ${q.lecture}` }], { title: `Slide ${e.s}` });
      return;
    }
    if (b.dataset.openslide && q.tn) { if (q.src?.s) location.hash = `#/lecture/${encodeURIComponent(q.lec.split(' + ').pop())}/${q.src.s}`; return; }
    if (b.dataset.openslide) {
      const e = (q.ai || q.pq) ? q.src : (await D.data('explain').catch(() => null))?.[qid]; if (!e) return;
      const f = D.files().find((x) => x.name === e.file && x.order.startsWith('10_')) || D.files().find((x) => x.name === e.file);
      if (!f) return toast('That lecture file is not on the site.');
      const { preview } = await import('./files.js'); preview(f, null, { page: e.p || e.s || null });
      return;
    }
    const box = b.closest('.qfoot')?.nextElementSibling; if (!box?.classList.contains('more')) return;
    const open = box.hidden; b.setAttribute('aria-expanded', String(open));
    if (!open) { box.hidden = true; return; }
    if (!box.dataset.done) { mount(box, html`<p class="muted small" style="margin:0">Loading…</p>`); box.hidden = false; mount(box, await moreHTML(q)); D.hydrate(box); box.dataset.done = '1'; }
    box.hidden = false;
  });
}
/** "Report a mistake": sent straight to the owner page (net.js sendReport); with no connection it is copied instead,
 *  ready to paste to the owner. No name or badge number goes with it. */
export function reportMistake(q) {
  const key = q.short ? q.key : `${q.key[0]}. ${(q.ch.find((c) => c[0] === q.key[0]) || [, ''])[1]}`;
  const KINDS = ['The answer is wrong', 'The explanation is wrong', 'A choice or the question is mistyped', 'It is in the wrong lecture', 'The picture is wrong', 'Something else'];
  const d = dialog(html`<div class="spread"><h2 style="margin:0">Report a mistake</h2><button class="btn ghost icon-btn" data-x aria-label="Close">${icon('x')}</button></div>
    <p class="small muted" style="margin:0">Question <b>${q.id}</b> · ${q.lec} · ${q.lecture}</p>
    <p class="small" style="margin:0;padding:10px 12px;border-radius:10px;background:var(--soft)">${q.stem}<br><b>Answer on the site:</b> ${key}</p>
    <form class="stack" id="rf">
      <label class="field">What kind of mistake?<select name="kind">${KINDS.map((k) => html`<option>${k}</option>`)}</select></label>
      <label class="field">What should it be?<textarea name="what" maxlength="1200" required placeholder="e.g. The answer should be B, not D."></textarea></label>
      <label class="field">Proof (slide number, or book and page)<input name="proof" maxlength="200" placeholder="e.g. Hand lecture, slide 14"></label>
      <p class="small muted" style="margin:0">It goes straight to the site owner, without your name.</p>
      <div class="row end"><button type="button" class="btn" data-x>Cancel</button><button class="btn" type="submit" value="copy">${icon('share')} Copy it instead</button><button class="btn primary" type="submit" value="send">${icon('send')} Send</button></div></form>`, { className: 'fdlg' });
  d.querySelectorAll('[data-x]').forEach((b) => b.addEventListener('click', () => d.close()));
  d.querySelector('#rf').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); const what = f.what.trim(); const proof = f.proof.trim();
    if (!what) return toast('Write what it should be first');
    const copy = (copied) => shareOrCopy({ title: 'B15 Study · mistake report', copied, text: `B15 Study · mistake report\nQuestion ${q.id} · ${q.lec} · ${q.lecture}\n“${q.stem}”\nAnswer on the site: ${key}\n\n${f.kind}: ${what}${proof ? `\nProof: ${proof}` : ''}` });
    if (e.submitter?.value === 'copy') { await copy('Report copied. Paste it to the site owner or in the batch group.'); return d.close(); }
    const bt = e.submitter || d.querySelector('[value="send"]'); bt.disabled = true;
    try { await (await import('../net.js')).sendReport({ id: q.id, lec: q.lec, stem: q.stem, what: `${f.kind}: ${what}`, proof }); toast('Sent to the site owner. Thank you!'); d.close(); }
    catch { bt.disabled = false; await copy('Could not send it just now, so it is copied. Paste it to the site owner or in the batch group.'); d.close(); }
  });
}
