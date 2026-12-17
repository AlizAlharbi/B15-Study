// Badges: milestones read from what is saved (streaks, questions, exams, mistakes cleared, lectures studied). The day a
// badge is first seen is kept (badge:<bid>), so it stays earned.
import * as store from '../store.js';
import { html, mount, icon, localISO, fmtDay, toast } from '../ui.js';
import { block } from './common.js';

export function allBadges(b) {
  const bid = b.block.id; const qst = store.qstat(bid); const seen = Object.values(qst).filter((x) => x.a).length;
  const res = store.results(bid); const goal = store.goalState(bid); const mis = store.mistakes(bid);
  const ck = store.get(`check:${bid}`, {}); const lecs = b.lectures.filter((l) => l.date); const weeks = [...new Set(lecs.map((l) => l.week))];
  const qotdN = Object.keys(store.getMap('qotd', bid)).length; const fcN = Object.keys(store.get(`fc:${bid}`, {}) || {}).length;
  const best = Math.max(0, ...res.filter((r) => r.mode === 'exam' && r.n >= 20).map((r) => Math.round((r.right / r.n) * 100)));
  const L = [
    ['first', 'First step', 'Answer your first question', seen >= 1], ['q100', 'Century', 'Answer 100 different questions', seen >= 100], ['q500', 'Bank raider', 'Answer 500 different questions', seen >= 500], ['qall', 'Whole bank', 'Answer every bank question', seen >= 770],
    ['s3', 'On a roll', 'Meet your daily goal 3 days in a row', goal.streak >= 3], ['s7', 'One week strong', 'Meet your daily goal 7 days in a row', goal.streak >= 7], ['s14', 'Unstoppable', 'Daily goal 14 days in a row', goal.streak >= 14],
    ['exam1', 'Under the clock', 'Finish a timed exam', res.some((r) => r.mode === 'exam')], ['exam80', 'Exam ready', 'Score 80% or more in a timed exam of 20+ questions', best >= 80], ['exam5', 'Exam regular', 'Finish 5 timed exams', res.filter((r) => r.mode === 'exam').length >= 5],
    ['mis10', 'Fixer', 'Clear 10 mistakes from My mistakes', (Number(mis._done) || 0) >= 10], ['mis50', 'Clean slate', 'Clear 50 mistakes', (Number(mis._done) || 0) >= 50],
    ['fc100', 'Card shark', 'Study 100 different flashcards', fcN >= 100], ['qotd7', 'Daily habit', 'Answer 7 questions of the day', qotdN >= 7],
    ...weeks.map((w) => [`wk${w}`, `Week ${w} done`, `Tick every lecture of week ${w} as studied`, lecs.filter((l) => l.week === w).every((l) => ck[l.code]?.s)]),
    ['all', 'Block covered', 'Every lecture studied', lecs.every((l) => ck[l.code]?.s)], ['rev', 'Revised it all', 'Every lecture revised', lecs.every((l) => ck[l.code]?.r)],
  ];
  const got = store.getMap('badge', bid); const today = localISO(); const fresh = [];
  for (const [id, , , ok] of L) if (ok && !got[id]) { store.setIn('badge', bid, id, today); fresh.push(id); }
  const now = store.getMap('badge', bid);
  return { list: L.map(([id, t, d]) => ({ id, t, d, at: now[id] || null })), fresh: L.filter((x) => fresh.includes(x[0])).map((x) => x[1]) };
}
/** Called on Home: a toast for any badge earned since last time. */
export async function check(b) { const { fresh } = allBadges(b); if (fresh.length) toast(`New badge: ${fresh.join(', ')} 🏅`, 4000); }
export async function render(el) {
  const b = await block(); const { list } = allBadges(b); const n = list.filter((x) => x.at).length;
  mount(el, html`<div class="phead"><h1>Badges</h1><p class="muted">${n} of ${list.length} earned. They come from what you do on the site; nothing to claim.</p></div>
    <div class="tools-grid section">${list.map((x) => html`<div class="tool badge ${x.at ? 'got' : ''}">${icon(x.at ? 'award' : 'lock')}<span><b>${x.t}</b><span>${x.d}${x.at ? ` · earned ${fmtDay(x.at)}` : ''}</span></span></div>`)}</div>`);
}
