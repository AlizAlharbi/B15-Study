import * as D from '../data.js';
import * as store from '../store.js';
import * as sync from '../sync.js';
import { html, mount, icon, localISO, fmtDay, daysBetween, parseDay, pct } from '../ui.js';
import { block, questions, typeColor } from './common.js';
import { dueCount } from './flashcards.js';
import { buildPlan } from '../planner.js';
import { contStrip } from './continue.js';
import { collect as newsList, iconOf as newsIcon } from './news.js';
import { on } from '../ui.js';
import { examWeight, gradeItems, examsAt, hours, finalSittings, moment } from '../exams.js';

import { NAV_LIST, favs, CATS } from '../app.js';
// "Where to go": one tile per group of the menu, opening All tools at that group.
const GO = [['learn', 'book', 'Learn', 'Lectures, notes, high-yield, flashcards'], ['test', 'quiz', 'Test yourself', 'Question bank, AI questions, exams'], ['review', 'redo', 'Fix my mistakes', 'Wrong and flagged questions'], ['anat', 'nerve', 'Anatomy tools', 'Nerves, dermatomes, 3D'], ['ospe', 'bone', 'OSPE', 'Stations, slides, atlas'], ['osce', 'steth', 'OSCE & CRE', 'Trainer, clinical skills, CRE'], ['plan', 'flag', 'Plan', 'Study plan, schedule, exam day'], ['batch', 'users', 'The batch', 'Challenge, live quiz, notes']];

/** Today's line of the study plan: lectures and own tasks, or a day off. */
function planCard(d) {
  const nl = d.lecs.length + d.done.length; const nt = d.tasks.length; const done = d.items.filter((x) => x.done).length; const n = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
  const verb = d.items.some((x) => x.k === 's') ? 'study' : 'revise';
  const head = [nl ? `${verb} ${n(nl, 'lecture')}` : '', nt ? n(nt, 'task') : ''].filter(Boolean).join(' + ') || (d.kind === 'off' ? 'day off' : 'nothing left');
  return html`<a class="card link plan-today" href="#/plan"><span class="sres-i">${icon('flag')}</span><span class="sres-t"><b>Today’s plan · ${head}${done ? ` · ${done} done` : ''}</b><span class="small muted">${d.items.slice(0, 4).map((x) => (x.l ? `${x.l.code} ${x.l.title}` : x.t.t)).join(' · ') || (d.kind === 'off' ? 'Enjoy the rest.' : 'Nothing left for today: questions or rest.')}${d.items.length > 4 ? ' …' : ''}</span></span><span class="btn sm">Open plan</span></a>`;
}

export async function render(el) {
  const [b, qs] = await Promise.all([block(), questions()]);
  const today = localISO();
  const s = store.settings();
  const qst = store.qstat(b.block.id);
  const answered = Object.values(qst).filter((x) => x.a).length;
  const correct = Object.values(qst).reduce((a, x) => a + (x.c ? 1 : 0), 0);
  const mine = [store.get(`events:${b.block.id}`, [])].flat().filter((e) => e && typeof e.date === 'string' && typeof e.start === 'string' && typeof e.title === 'string');
  // Coming up: what is on now and what is next. A session leaves the list when it ends (one hour after it starts
  // when it has no end time), and the next one in the schedule takes its place. Redrawn while the page is open.
  const allEvents = [...b.events, ...mine.map((e) => ({ ...e, type: 'Mine' }))].sort((x, y) => (x.date + x.start).localeCompare(y.date + y.start));
  const toMin = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + (m || 0); };
  const endMin = (e) => (/^\d{1,2}:\d{2}$/.test(e.end || '') && toMin(e.end) > toMin(e.start) ? toMin(e.end) : toMin(e.start) + 60);
  const comingUp = (at = new Date()) => {
    const day = localISO(at); const min = at.getHours() * 60 + at.getMinutes();
    return allEvents.filter((e) => e.date > day || (e.date === day && endMin(e) > min)).slice(0, 6)
      .map((e) => ({ ...e, today: e.date === day, now: e.date === day && toMin(e.start) <= min, inMin: e.date === day ? toMin(e.start) - min : null, until: e.end && toMin(e.end) > toMin(e.start) ? e.end : null }));
  };
  const upHTML = () => { const up = comingUp();
    return up.length ? html`${up.map((e) => html`<div class="ev${e.now ? ' now' : ''}"><div class="t">${e.now ? html`<span class="nowtag"><i></i>Now</span>` : e.today ? 'Today' : fmtDay(e.date, { weekday: 'short', day: 'numeric' })}<br><span class="muted small">${e.now ? (e.until ? 'until ' + e.until : 'since ' + e.start) : e.start}</span></div><div><span class="ty" style="background:${typeColor(e.type)}"></span><b>${e.type}</b> · ${e.title}${e.who || ((e.now || e.type === 'Exam') && e.room) || (e.inMin > 0 && e.inMin <= 60) ? html`<div class="muted small">${[e.who, e.now || e.type === 'Exam' ? e.room : null].filter(Boolean).join(' · ')}${e.inMin > 0 && e.inMin <= 60 ? html`${e.who ? ' · ' : ''}<span class="soon">starts in ${e.inMin} min</span>` : ''}</div>` : ''}</div></div>`)}`
      : html`<p class="muted">No more sessions in the schedule.</p>`; };
  // The countdown runs to the final written exam, then to each exam after it. Redrawn when one starts or ends.
  const sits = finalSittings(b);
  const cdNow = () => { const t = Date.now(); const e = sits.find((x) => moment(x.date, x.end) > t); return e ? { e, on: moment(e.date, e.start) <= t } : null; };
  const cdHTML = () => { const c = cdNow(); if (!c) return html`<div class="cd-label">Final exams</div><div class="cd-done">Done. Well done for getting through them.</div>`;
    const { e } = c; const d = daysBetween(localISO(), e.date);
    return html`<div class="cd-label">${e.title}${c.on || (tm === 'days' && d <= 0) ? '' : ' in'}</div>
      ${c.on ? html`<div class="cd-done">${e.noTime ? 'Today is the day. You’ve got this.' : 'On now. You’ve got this.'}</div>` : tm === 'days' ? (d <= 0 ? html`<div class="cd-done">Today is the day. You’ve got this.</div>` : html`<div class="cd-boxes"><div><b>${d}</b><span>${d === 1 ? 'day' : 'days'}</span></div></div>`) : html`<div class="cd-boxes"><div><b id="cdD">–</b><span>days</span></div><div><b id="cdH">–</b><span>hours</span></div><div><b id="cdM">–</b><span>min</span></div><div><b id="cdS">–</b><span>sec</span></div></div>`}
      <div class="cd-sub">${fmtDay(e.date, { weekday: 'long', day: 'numeric', month: 'long' })} · ${e.noTime ? 'time to be announced' : hours(e)}${e.room ? ` · ${e.room}` : ''} · <a href="#/settings" class="cd-hide">change or hide</a></div>`; };
  const ck = store.get(`check:${b.block.id}`, {}); const studied = b.lectures.filter((l) => l.date && ck[l.code]?.s).length;
  const start = parseDay(b.block.start), end = parseDay(b.block.end);
  const prog = Math.min(100, Math.max(0, Math.round(((parseDay(today) - start) / (end - start)) * 100)));
  const due = await dueCount(b.block.id).catch(() => 0);
  const tnRemind = await import('./inotes.js').then((m) => m.notesReminder(b.block.id, b.block.end)).catch(() => '');
  // Announcements come from the site owner (site.json). New ones sit at the top until the student taps "Got it"; all stay listed below.
  const annId = (a) => a.id || `${a.date}:${String(a.text).length}:${String(a.text).slice(0, 24)}`;
  const ann = (D.site().announcements || []).filter((a) => a && a.text && (!a.until || a.until >= today)).sort((x, y) => String(y.date).localeCompare(String(x.date)));
  const annSeen = () => { const m = store.get('news:seen', {}); return m && typeof m === 'object' ? m : {}; };
  const annNew = ann.filter((a) => !annSeen()[annId(a)]);
  const goal = store.goalState(b.block.id);
  const misDue = Object.entries(store.mistakes(b.block.id)).filter(([k, x]) => k !== '_done' && x && x.due <= today && qs.some((q) => q.id === k)).length;
  const ring = (v, g, r) => { const c = 2 * Math.PI * r; const f = g ? Math.min(1, v / g) : 0; return html`<circle cx="40" cy="40" r="${r}" fill="none" stroke="var(--soft)" stroke-width="7"/><circle cx="40" cy="40" r="${r}" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round" stroke-dasharray="${(c * f).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 40 40)"/>`; };
  const plan = buildPlan(b, qs, b.block.id, today); const pt = plan.days?.[0];
  // News: the latest changes (files, questions, announcements). It moves up under the hero while something is unseen.
  const news = await newsList(b.block.id).catch(() => []); const newsSince = store.get(`news:last:${b.block.id}`, '') || '';
  const newsNew = newsSince ? news.filter((g) => g.at > newsSince) : [];
  const newsCard = (items) => html`<section class="card newscard" aria-labelledby="nw"><div class="spread"><h2 id="nw" style="margin:0">News${newsNew.length ? html` <span class="pill block">${newsNew.length} new</span>` : ''}</h2><a class="btn sm" href="#/news">All news</a></div>
    <div class="stack" style="gap:8px;margin-top:12px">${items.map((g) => html`<a class="row-btn" href="#/news"><span class="sres-i">${icon(newsIcon(g))}</span><span class="sres-t"><b>${g.title}</b><small class="muted">${g.day === today ? 'Today' : fmtDay(g.day)}</small></span>${newsSince && g.at > newsSince ? html`<span class="pill block">New</span>` : ''}</a>`)}</div></section>`;
  // Exams: weight of each one from the block book grading table
  const gItems = (b.block.grading?.groups || []).flatMap((g) => g.items);
  const exams = examsAt(b, today).map((x) => ({ ...x, w: examWeight(b, x.id) })); const exSum = exams.reduce((a, x) => a + (x.w || 0), 0);
  const exOther = gItems.filter((i) => !exams.some((x) => gradeItems(b, x.id).includes(i)));
  const exNext = exams.filter((x) => !x.done && x.next).sort((x, y) => (x.next.date + (x.next.start || '')).localeCompare(y.next.date + (y.next.start || '')))[0];
  const mon = (d) => fmtDay(d, { month: 'short' }); const dnum = (d) => String(parseDay(d).getDate());
  const winTxt = (w) => (w ? (mon(w[0]) === mon(w[1]) ? `${dnum(w[0])}–${dnum(w[1])} ${mon(w[1])}` : `${dnum(w[0])} ${mon(w[0])} – ${dnum(w[1])} ${mon(w[1])}`) : '');
  const tm = s.timer || 'full';
  const hi = s.name ? `Hi ${s.name}` : 'Welcome back';

  mount(el, html`
  ${annNew.length ? html`<div class="news" id="news">${annNew.map((a) => html`<div class="newsitem" data-news="${annId(a)}" role="status"><span class="sres-i">${icon('bell')}</span><span class="sres-t">${a.title ? html`<b>${a.title}</b>` : ''}<span>${a.text}</span><small class="muted">${fmtDay(a.date, { weekday: 'short', day: 'numeric', month: 'short' })}</small></span>${a.link ? html`<a class="btn sm primary" href="${a.link}">${a.linkText || 'Open'}</a>` : ''}<button class="btn sm" data-newsok="${annId(a)}">Got it</button></div>`)}</div>` : ''}
  <section class="hero">
    <svg class="bones" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.2"><path d="M17 10c.7-.7 1.7-.6 2.4 0a2 2 0 1 0-1.4-3.4A2 2 0 1 0 14.6 5c.6.7.7 1.7 0 2.4l-7.2 7.2c-.7.7-1.7.6-2.4 0A2 2 0 1 0 6.4 18 2 2 0 1 0 9.4 19c-.6-.7-.7-1.7 0-2.4z"/></svg>
    <p class="eyebrow" style="margin:0 0 10px">${hi} · ${b.block.code}</p>
    <h1>${b.block.name}</h1>
    ${sits.length && tm !== 'off' ? html`<div id="cd" class="cd ${tm === 'days' ? 'cd-days' : ''}" role="timer" aria-label="Time until the next final exam">${cdHTML()}</div>` : ''}
    <div class="bar" style="background:rgba(255,255,255,.22);max-width:520px" role="img" aria-label="Block progress ${prog}%"><i style="width:${prog}%;background:#fff"></i></div>
    <p class="small" style="margin-top:6px">${prog}% of the block (${fmtDay(b.block.start, { day: 'numeric', month: 'short' })} – ${fmtDay(b.block.end, { day: 'numeric', month: 'short', year: 'numeric' })})</p>
    <div class="row" style="margin-top:14px">
      <a class="btn primary" href="#/exam">${icon('clock')} Start a timed exam</a>
      <a class="btn" href="#/practice">${icon('quiz')} Practise by lecture</a>
      <a class="btn" href="#/flashcards">${icon('cards')} Flashcards${due ? ` · ${due} due` : ''}</a>
    </div>
  </section>

  ${newsNew.length ? html`<div class="newslinew"><a class="newsline" href="#/news">${icon('bell')}<span><b>${newsNew.length} new in News</b> · ${newsNew[0].title}</span>${icon('right')}</a><button type="button" class="btn ghost icon-btn newsx" data-newsx aria-label="Dismiss: mark the news as seen" title="Dismiss (marks it as seen)">${icon('x')}</button></div>` : ''}
  <h2 class="home-h">${icon('today')} Today</h2>
  ${contStrip(b.block.id)}
  ${tnRemind}
  ${goal.gq || goal.gf ? html`<section class="card goal" aria-label="Daily goal">
      <svg viewBox="0 0 80 80" width="76" height="76" aria-hidden="true"><g class="g-q">${ring(goal.q, goal.gq, 34)}</g><g class="g-f">${goal.gf ? ring(goal.f, goal.gf, 24) : ''}</g></svg>
      <div class="sres-t"><b>${goal.met ? 'Today’s goal is done' : 'Today’s goal'}${goal.streak ? html` <span class="pill ok">${goal.streak}-day streak</span>` : ''}</b>
        <span class="small">${goal.gq ? html`<span class="g-q">●</span> <b>${goal.q}</b> / ${goal.gq} questions` : ''}${goal.gq && goal.gf ? ' · ' : ''}${goal.gf ? html`<span class="g-f">●</span> <b>${goal.f}</b> / ${goal.gf} flashcards` : ''}</span>
        <small class="muted">${goal.met ? 'Anything more today is a bonus.' : `${[goal.gq > goal.q ? `${goal.gq - goal.q} questions` : '', goal.gf > goal.f ? `${goal.gf - goal.f} flashcards` : ''].filter(Boolean).join(' and ')} to go.`} <a href="#/settings/goal">Change the goal</a></small></div>
      <span class="row" style="flex:none">${misDue ? html`<a class="btn sm" href="#/mistakes">${icon('redo')} ${misDue} ${misDue === 1 ? 'mistake' : 'mistakes'} to re-test</a>` : ''}<a class="btn sm primary" href="#/practice">${icon('quiz')} Questions</a></span>
    </section>` : misDue ? html`<a class="card link plan-today" href="#/mistakes"><span class="sres-i">${icon('redo')}</span><span class="sres-t"><b>${misDue} ${misDue === 1 ? 'mistake is' : 'mistakes are'} due for a re-test</b><span class="small muted">Questions you got wrong come back until you know them.</span></span><span class="btn sm">Open</span></a>` : ''}
  ${pt ? planCard(pt) : ''}

  <div id="homeextra" class="grid wide" style="margin-top:14px"></div>
  <div class="grid wide section upnews">
    <section class="card" aria-labelledby="up">
      <div class="spread"><h2 id="up">Coming up</h2><a href="#/schedule" class="small">Full schedule</a></div>
      <div id="uplist">${upHTML()}</div>
    </section>
    ${news.length ? newsCard(news.slice(0, 5)) : ''}
  </div>

  <section class="section" aria-labelledby="ex">
    <div class="spread"><h2 id="ex" style="margin:0">Exams</h2><a class="btn sm" href="#/grades">${icon('calc')} Grade calculator</a></div>
    ${exSum ? html`<p class="muted" style="margin:6px 0 0;max-width:80ch">These ${exams.filter((x) => x.w).length} exams are ${exSum}% of the block grade (block book).${exOther.length ? ` The other ${100 - exSum}%: ${exOther.map((i) => `${i.name} ${i.weight}%`).join(', ')}.` : ''}</p>` : ''}
    <div class="exgrid">${exams.map((x) => html`<article class="card ex ${x.done ? 'done' : ''} ${x === exNext ? 'next' : ''}">
      <div class="ex-top"><div class="ex-d">${x.done ? html`${icon('check')}<span>Done</span>` : x.next ? html`<b>${dnum(x.next.date)}</b><span>${mon(x.next.date)}</span>` : html`<b class="tba">TBA</b><span>${winTxt(x.window)}</span>`}</div>
        ${x.w ? html`<div class="ex-w"><b>${x.w}%</b><span>of the grade</span></div>` : ''}</div>
      <h3>${x.name}</h3>
      ${x === exNext ? html`<p class="ex-in">${((d) => (d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : `In ${d} days`))(daysBetween(today, x.next.date))} · ${fmtDay(x.next.date, { weekday: 'long', day: 'numeric', month: 'long' })}</p>` : ''}
      ${!x.done && x.sits.some((s) => s.start) ? html`<ul class="ex-s">${x.sits.map((s) => html`<li class="${s.date < today ? 'past' : ''}">${x.sits.length > 1 ? html`<b>${s.name}</b>` : ''}<span>${fmtDay(s.date, { weekday: 'short', day: 'numeric', month: 'short' })} · ${hours(s) || 'time to be announced'}</span>${s.room ? html`<small class="muted">${s.room}</small>` : ''}</li>`)}</ul>` : ''}
      ${x.facts?.length ? html`<div class="ex-f">${x.facts.map((f) => html`<span>${f}</span>`)}</div>` : html`<p class="muted small">${x.detail}</p>`}
      ${x.note ? html`<p class="muted small ex-n">${x.note}</p>` : ''}
      ${!x.done && x.go?.length ? html`<div class="ex-go">${x.go.map(([r, t]) => html`<a href="#/${r}">${t} ${icon('right')}</a>`)}</div>` : ''}
    </article>`)}</div>
  </section>

  ${favs().length ? html`<section class="section" aria-labelledby="myfav"><h2 id="myfav" style="margin:0 0 10px">${icon('star')} My favorites</h2><div class="favrow">${favs().map((r) => { const n = NAV_LIST().find((x) => x.r === r); return html`<a class="favchip" data-cat="${n.cat}" href="#/${r}">${icon(n.i)}<span>${n.t}</span></a>`; })}</div></section>` : ''}
  <section class="section" aria-labelledby="every"><div class="spread"><h2 id="every" style="margin:0">Where to go</h2><a class="btn sm primary" href="#/tools">${icon('grid')} All tools</a></div>
    <div class="gotiles">${GO.map(([g, i, t, d]) => html`<a class="card link gotile" data-cat="${g}" href="#/tools/${g}"><span class="ic">${icon(i)}</span><b>${t}</b><small>${d}</small><span class="small muted">${NAV_LIST().filter((n) => n.r && n.cat === g).length} pages</span></a>`)}</div>
  </section>
  <div class="grid stats section" style="margin-top:28px">
    <div class="card stat"><b>${qs.length}</b><span>bank questions with answers & why</span></div>
    <div class="card stat"><b>${answered}</b><span>you’ve answered · ${pct(correct, answered)}% right</span></div>
    <div class="card stat"><b>${due}</b><span>flashcards due today</span></div>
    <a class="card stat link" href="#/checklist"><b>${studied}/${b.lectures.filter((l) => l.date).length}</b><span>lectures ticked off · open checklist</span></a>
  </div>

`);
  // extra cards: question of the day (and, as they arrive, reminders and the weekly report)
  (async () => { const box = el.querySelector('#homeextra'); if (!box) return; const parts = [];
    try { const m = await import('./reminders.js'); parts.push(m.card(b, qs)); } catch { /* none */ }
    try { parts.unshift((await import('../net.js')).homeCard()); } catch { /* none */ }
    try { parts.push((await import('./qotd.js')).card(b.block.id)); } catch { /* none */ }
    if (new Date().getDay() === 5) { try { const w = (await import('./report.js')).weekStats(b.block.id); parts.push(Promise.resolve(html`<a class="card link" href="#/report"><span class="pill me">${icon('note')} Your week</span><p style="margin:8px 0 0"><b>${w.q}</b> questions${w.acc != null ? `, ${w.acc}% right` : ''} · <b>${w.f}</b> flashcards · studied on <b>${w.active}</b> of 7 days</p><span class="small muted">Open your weekly report</span></a>`)); } catch { /* none */ } }
    import('./badges.js').then((m) => m.check(b)).catch(() => {});
    const h = (await Promise.all(parts)).filter((x) => x && String(x)).join(''); if (h) box.innerHTML = h; else box.remove(); })();
  on(el, 'click', '[data-newsx]', (e, t) => { const top = news.reduce((m, g) => (g.at > m ? g.at : m), newsSince); store.set(`news:last:${b.block.id}`, top); t.closest('.newslinew')?.remove(); for (const p of el.querySelectorAll('.newscard .pill.block')) p.remove(); for (const a of document.querySelectorAll('[data-r="news"]')) a.removeAttribute('data-dot'); });
  on(el, 'click', '[data-annok]', (e, t) => { store.set('ui:annOk', [...store.get('ui:annOk', []), t.dataset.annok].slice(-200)); t.closest('.newsitem')?.remove(); });
  on(el, 'click', '[data-newsok]', (e, t) => { store.set('news:seen', { ...annSeen(), [t.dataset.newsok]: 1 }); t.closest('.newsitem')?.remove(); if (!el.querySelector('.newsitem')) el.querySelector('#news')?.remove(); });
  // keep "Coming up" true to the clock: sessions end, the next one moves up, "Now" appears
  let upSig = '';
  const timers = [setInterval(() => { const h = upHTML().toString(); if (h !== upSig) { upSig = h; const box = el.querySelector('#uplist'); if (box) box.innerHTML = h; } }, 20000)];
  if (sits.length && tm !== 'off') {
    const z = (n) => String(n).padStart(2, '0'); const sigOf = () => { const c = cdNow(); return c ? `${sits.indexOf(c.e)}:${c.on}:${localISO()}` : 'done'; };
    let sig = sigOf();
    const tick = () => { const box = el.querySelector('#cd'); if (!box) return; const now = sigOf(); if (now !== sig) { sig = now; box.innerHTML = cdHTML().toString(); }
      const c = cdNow(); if (!c || c.on) return; const d = Math.max(0, moment(c.e.date, c.e.start) - Date.now()) / 1000;
      const set = (id, v) => { const e = box.querySelector(id); if (e && e.textContent !== v) e.textContent = v; };
      set('#cdD', String(Math.floor(d / 86400))); set('#cdH', z(Math.floor(d / 3600) % 24)); set('#cdM', z(Math.floor(d / 60) % 60)); set('#cdS', z(Math.floor(d) % 60)); };
    tick(); timers.push(setInterval(tick, 1000));
  }
  return () => timers.forEach(clearInterval);
}
