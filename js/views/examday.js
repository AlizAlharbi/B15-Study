// Exam day: every exam of the block with its format from the block book, the time it takes (2 minutes per MCQ or
// station), the block book's rules for the clinical exam, and a last-hour list built from your own data.
import * as store from '../store.js';
import { html, mount, icon, localISO, fmtDay, daysBetween } from '../ui.js';
import { block, questions } from './common.js';

export async function render(el) {
  const [b, qs] = await Promise.all([block(), questions()]); const bid = b.block.id; const today = localISO();
  const gItems = (b.block.grading?.groups || []).flatMap((g) => g.items); const w = (id) => gItems.find((i) => i.id === id || i.id === { osce: 'cre' }[id])?.weight;
  const exams = b.block.exams.filter((x) => !x.done);
  const wrongSure = Object.values(store.answerLog(bid)).filter((e) => !e.ok && e.conf === 'sure').length;
  const misDue = Object.entries(store.mistakes(bid)).filter(([k, x]) => k !== '_done' && x?.due <= today).length;
  const top = [...qs].filter((q) => q.lec !== 'APP').sort((a, c) => c.n - a.n).slice(0, 1)[0];
  mount(el, html`<div class="phead"><h1>Exam day</h1><p class="muted">Format and timing from the block book (MSKS-321, AY 2026–2027). Dates and times follow the college's announcements; “to be announced” means not announced yet.</p></div>
    <div class="grid wide section">${exams.map((x) => { const d = x.date ? daysBetween(today, x.date) : null; return html`<article class="card"><div class="spread"><h2 style="margin:0">${x.name}</h2>${w(x.id) ? html`<span class="pill block">${w(x.id)}% of the grade</span>` : ''}</div>
      <p style="margin:8px 0"><b>${x.date ? fmtDay(x.date, { weekday: 'long', day: 'numeric', month: 'long' }) : 'Date to be announced'}</b>${x.time ? ` · ${x.time}` : x.date ? ' · time to be announced' : ''}${d != null && d >= 0 ? html` <span class="pill ${d <= 3 ? 'bad' : 'warn'}">${d === 0 ? 'today' : `in ${d} day${d > 1 ? 's' : ''}`}</span>` : ''}</p>
      <div class="ex-f">${(x.facts || []).map((f) => html`<span>${f}</span>`)}</div><p class="small muted">${x.detail}</p>
      ${x.go?.length ? html`<div class="row">${x.go.map(([r, t]) => html`<a class="btn sm" href="#/${r}">${t}</a>`)}</div>` : ''}</article>`; })}</div>
    <section class="section"><h2>How long each exam takes</h2><div class="card"><ul>
      <li><b>Final written:</b> 60 MCQs × 2 min = <b>120 minutes</b>. The 6 theme MCQs (CDT, PPD, EBM) are sat with it: 6 × 2 = 12 more minutes.</li>
      <li><b>Clinical exam:</b> 5 minutes per station; the unmanned stations are done in one 15-minute paper session. The CRE takes 2 minutes per MCQ.</li>
      <li><b>OSPE:</b> 2 minutes per station. There is no dissection-hall exam this block, so its whole 15% is on computer slides.</li></ul>
      <p class="small muted" style="margin:0">Block book §3.1–3.3 and §5.</p></div></section>
    <section class="section"><h2>Clinical exam rules (block book §3.2)</h2><div class="card"><ol>
      <li>Students abide by any restrictions set by the College.</li><li>No communication is allowed during the exam, in the exam room or in the waiting room.</li>
      <li>At an unmanned station, when you finish, hand your papers to the invigilator.</li><li>Stay seated in the waiting area until you are called for the manned stations.</li></ol>
      <p class="small" style="margin:0"><b>Also in the block book (§6):</b> there are no remedial (re-sit) exams for Phase II and III blocks; a student who fails the block repeats it.</p></div></section>
    <section class="section"><h2>Your last hour</h2><div class="grid wide">
      <a class="card link" href="#/highyield"><b>${icon('star')} High-yield</b><br><span class="small muted">What past finals asked again and again${top ? `, led by ${top.lec}` : ''}.</span></a>
      <a class="card link" href="#/mistakes"><b>${icon('redo')} My mistakes</b><br><span class="small muted">${misDue ? `${misDue} due for a re-test today.` : 'Questions you missed, one more time.'}</span></a>
      <a class="card link" href="#/patterns"><b>${icon('chart')} Sure but wrong</b><br><span class="small muted">${wrongSure ? `${wrongSure} answers you were sure of were wrong. Fix these first.` : 'Rate your confidence in quizzes to see these.'}</span></a>
      <a class="card link" href="#/compare"><b>${icon('table')} Tell them apart</b><br><span class="small muted">The look-alikes the exam likes to mix.</span></a></div></section>
    <section class="section"><h2>In the exam (study tips, not college rules)</h2><div class="card"><ul class="small">
      <li>You have 2 minutes a question. If one takes longer, flag it and move on; come back at the end.</li>
      <li>Circle the “EXCEPT / NOT” in the stem before reading the choices.</li>
      <li>Change an answer only when you find a real reason in the stem. Your exam review shows whether your changes help you.</li>
      <li>Practise in the Exam simulator with the “Exam hall” look so the layout feels familiar.</li></ul></div></section>`);
}
