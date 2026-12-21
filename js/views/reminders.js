// The "Today" card on Home: what to do today, in order, from the plan, the mistakes notebook, flashcards and the
// question of the day, plus smart reminders (a lecture you studied but have not practised for 10 days or more).
import * as store from '../store.js';
import { html, icon, localISO, daysBetween } from '../ui.js';
import { dueCount } from './flashcards.js';
import { dueCount as teachDue } from './teach.js';
import { codesMatch } from './lectures.js';
import { buildPlan } from '../planner.js';

export async function card(b, qs) {
  const bid = b.block.id; const today = localISO(); const items = [];
  const misDue = Object.entries(store.mistakes(bid)).filter(([k, x]) => k !== '_done' && x?.due <= today).length;
  const due = await dueCount(bid).catch(() => 0);
  if (!store.getMap('qotd', bid)[today]) items.push(['bolt', 'Answer today’s question of the day', '#/qotd']);
  if (misDue) items.push(['redo', `Re-test ${misDue} mistake${misDue > 1 ? 's' : ''} due today`, '#/mistakes/review']);
  if (due) items.push(['cards', `Review ${due} flashcard${due > 1 ? 's' : ''} due`, '#/flashcards']);
  const slides = teachDue(bid); if (slides) items.push(['present', `Review ${slides} slide${slides > 1 ? 's' : ''} from Teach me`, '#/teach/review']);
  // smart reminders: studied lectures you have not practised for 10+ days (from the last time you answered one of its questions)
  const qst = store.qstat(bid); const ck = store.get(`check:${bid}`, {});
  const stale = b.lectures.filter((l) => l.date && ck[l.code]?.s).map((l) => {
    const last = Math.max(0, ...qs.filter((q) => codesMatch(q.lec, l.code)).map((q) => qst[q.id]?.last || 0));
    const nq = qs.filter((q) => codesMatch(q.lec, l.code)).length;
    return { l, days: last ? daysBetween(localISO(new Date(last)), today) : daysBetween(ck[l.code].sAt || today, today), nq };
  }).filter((x) => x.nq && x.days >= 10).sort((a, c) => c.days - a.days).slice(0, 2);
  for (const x of stale) items.push(['clock', `You haven’t practised ${x.l.code} ${x.l.title} for ${x.days} days`, `#/practice/${encodeURIComponent(x.l.code)}`]);
  // from the study plan: the student's own tasks for today, and the next lecture to study
  const plan = buildPlan(b, qs, bid, today); const day = plan.days?.[0];
  for (const x of (day?.tasks || []).filter((t) => !t.done).slice(0, 2)) items.push(['flag', x.t.t, x.t.h || '#/plan']);
  const next = day?.items.find((x) => x.k === 's' && !x.done)?.l || (day ? null : b.lectures.find((l) => l.date && l.date <= today && !ck[l.code]?.s));
  if (next) items.push(['book', `Study ${next.code} ${next.title}`, `#/lecture/${encodeURIComponent(next.code)}`]);
  if (!items.length) return '';
  return html`<section class="card today-card" aria-label="To do today"><div class="spread"><h2 style="margin:0">${icon('check')} To do</h2><a class="small" href="#/plan">Study plan</a></div>
    <div class="stack" style="gap:6px;margin-top:10px">${items.slice(0, 5).map(([i, t, h]) => html`<a class="row-btn" href="${h}"><span class="sres-i">${icon(i)}</span><span class="sres-t"><b>${t}</b></span></a>`)}</div></section>`;
}
