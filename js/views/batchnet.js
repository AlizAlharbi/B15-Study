// The batch together:
//   polls     - quick questions from the owner; one vote per student, results as bars
//   calendar  - changes to sessions, labs and exams posted by the owner, next to the block schedule
//   suggest   - write a question for the bank; the owner checks it; approved ones are listed for everyone
//   challenge - send a friend the same 10 questions in a link and compare scores (nothing stored online)
//   live      - live group quiz: one student hosts a room, the others join with its 6-digit number
//   health    - content status: what each lecture has on the site (for the owner, open to all)
import * as store from '../store.js';
import * as D from '../data.js';
import { html, mount, icon, on, toast, shuffle, pct, localISO, fmtDay, $ } from '../ui.js';
import { block, questions, aiQuestions, allQuestions } from './common.js';
import { examsAt, hours } from '../exams.js';
import { runQuiz } from './quiz.js';
import { db, member, feed, invite, myInvite, badgeHash, myBadgeHash } from '../net.js';
import { account } from '../sync.js';

export async function render(el, rest, ctx) {
  const b = await block(); const bid = b.block.id;
  const v = ctx.view;
  if (v === 'polls') return polls(el);
  if (v === 'calendar') return calendar(el, b);
  if (v === 'suggest') return suggest(el, b);
  if (v === 'challenge' && rest?.[0] === 'duel') return duel(el, b, bid, rest[1]);
  if (v === 'challenge') return challenge(el, b, bid, rest?.[0]);
  if (v === 'live') return live(el, b, bid, rest?.[0]);
  if (v === 'health') return health(el, b);
}
const offline = (what) => html`<div class="note warn section">${what} needs an internet connection and your account. Check the connection and try again.</div>`;

// ------------------------------------------------------------------ polls
async function polls(el) {
  const draw = async (force) => {
    const f = await feed(force); const mine = store.get('ui:votes', {});
    const P = (f.poll || []).sort((a, b2) => (b2.t || 0) - (a.t || 0));
    mount(el, html`<div class="phead"><h1>Polls</h1><p class="muted">Quick questions to the whole batch. One vote each, and no one sees who voted for what.</p></div>
      ${P.length ? html`<div class="stack section">${P.map((p) => { const opts = p.opts || []; const tot = opts.reduce((n, _, i) => n + (p['c' + i] || 0), 0); const voted = mine[p.id] != null; const show = voted || !p.open;
        return html`<article class="card"><div class="spread"><h3 style="margin:0">${p.q}</h3><span class="pill ${p.open ? 'ok' : ''}">${p.open ? 'Open' : 'Closed'}</span></div>
          <div class="stack" style="margin-top:10px;gap:8px">${opts.map((o, i) => show ? html`<div class="pollbar ${mine[p.id] === i ? 'me' : ''}"><i style="width:${pct(p['c' + i] || 0, tot)}%"></i><span>${o}</span><b>${pct(p['c' + i] || 0, tot)}%</b></div>` : html`<button class="btn" data-vote="${p.id}:${i}" style="justify-content:flex-start">${o}</button>`)}</div>
          <p class="small muted" style="margin:8px 0 0">${tot} vote${tot === 1 ? '' : 's'}${voted ? ' · you voted' : ''}</p></article>`; })}</div>` : html`<div class="empty"><h3>No polls right now</h3><p>When there is a question for the batch, it shows here and on Home.</p></div>`}`);
  };
  await draw(true);
  on(el, 'click', '[data-vote]', async (e, t) => {
    const [pid, o] = t.dataset.vote.split(':'); const i = +o; const d = db(); const h = await member();
    if (!d || !h) return toast('Voting needs the internet and your account.');
    t.disabled = true;
    try {
      await d.commit([{ path: `poll/${pid}`, set: { last: h }, only: ['last'], inc: { ['c' + i]: 1 } }, { path: `poll/${pid}/v/${h}`, set: { o: i, t: Date.now() }, pre: { exists: false } }]);
      store.set('ui:votes', { ...store.get('ui:votes', {}), [pid]: i }); toast('Vote counted');
    } catch (ex) { if (ex.code === 'conflict' || ex.code === 'denied') { store.set('ui:votes', { ...store.get('ui:votes', {}), [pid]: -1 }); toast('You have voted on this one already, or it is closed.'); } else toast('Could not send the vote. Try again.'); }
    draw(true);
  });
}

// ------------------------------------------------------------------ calendar
async function calendar(el, b) {
  const today = localISO();
  const f = await feed(true);
  const C = (f.cal || []).filter((c) => c.date).sort((x, y) => String(x.date + (x.time || '')).localeCompare(String(y.date + (y.time || ''))));
  const up = C.filter((c) => c.date >= today); const past = C.filter((c) => c.date < today).reverse().slice(0, 10);
  const exams = examsAt(b, today).flatMap((x) => x.sits.map((s) => ({ ...s, detail: x.detail }))).filter((s) => s.date >= today).sort((x, y) => (x.date + (x.start || '')).localeCompare(y.date + (y.start || '')));
  const KIND = { change: ['Changed', 'warn'], cancel: ['Cancelled', 'bad'], extra: ['Extra session', 'info'], exam: ['Exam', 'bad'], deadline: ['Deadline', 'warn'], event: ['Event', ''] };
  const row = (c) => html`<article class="card calrow"><div class="caldate"><b>${new Date(c.date + 'T12:00').getDate()}</b><span>${fmtDay(c.date, { month: 'short' })}</span></div><div><span class="pill ${KIND[c.kind]?.[1] || ''}">${KIND[c.kind]?.[0] || 'Note'}</span> ${c.time ? html`<span class="small muted">${c.time}</span>` : ''}<h3 style="margin:6px 0 2px">${c.title}</h3>${c.note ? html`<p class="small" style="margin:0">${c.note}</p>` : ''}</div></article>`;
  mount(el, html`<div class="phead"><h1>Batch calendar</h1><p class="muted">Changes to sessions, labs and exams as they are announced, on top of the <a href="#/schedule">block schedule</a>.</p></div>
    ${exams.length ? html`<section class="section"><h2>Exams</h2><div class="stack">${exams.map((x) => row({ date: x.date, time: [hours(x), x.room].filter(Boolean).join(' · '), kind: 'exam', title: x.name, note: x.detail }))}</div></section>` : ''}
    <section class="section"><h2>Coming up</h2>${up.length ? html`<div class="stack">${up.map(row)}</div>` : html`<p class="muted">No changes announced. The block schedule stands.</p>`}</section>
    ${past.length ? html`<section class="section"><h2>Earlier</h2><div class="stack" style="opacity:.75">${past.map(row)}</div></section>` : ''}
    ${f.at ? '' : offline('The batch calendar')}`);
}

// ------------------------------------------------------------------ suggest a question
async function suggest(el, b) {
  const lecs = b.lectures;
  const d = db(); let approved = [];
  try { approved = d ? await d.query('', 'sug', ['st', 'ok'], { limit: 300 }) : []; approved = approved.filter((x) => x.key !== 'R!'); } catch { approved = []; }
  const L = ['A', 'B', 'C', 'D', 'E'];
  const draw = () => mount(el, html`<div class="phead"><h1>Suggest a question</h1><p class="muted">Write a question the way our doctors would ask it, from a lecture slide. The site's owner checks every one; approved questions are listed below for the whole batch.</p></div>
    <form class="card stack section" id="sf">
      <label class="field">Lecture<select id="sl" required><option value="">Choose…</option>${lecs.map((l) => html`<option value="${l.code}">${l.code} ${l.title}</option>`)}</select></label>
      <label class="field">Question<textarea id="ss" required maxlength="1200" rows="3" placeholder="A 30-year-old man falls on his outstretched hand…"></textarea></label>
      ${L.map((x, i) => html`<label class="field" style="margin:0">${x}<input id="sc${i}" maxlength="300" ${i < 2 ? 'required' : ''} placeholder="${i < 4 ? 'Choice ' + x : 'Choice E (optional)'}"></label>`)}
      <label class="field">Right answer<select id="sk" required>${L.map((x) => html`<option>${x}</option>`)}</select></label>
      <label class="field">Why (from the slide)<textarea id="sw" maxlength="1500" rows="2" placeholder="Slide 14 says…"></textarea></label>
      <label class="field">Where it comes from<input id="sr" maxlength="200" placeholder="e.g. 6.03 slide 14"></label>
      <label class="field">Your name (optional, shown if approved)<input id="sn" maxlength="40"></label>
      <div class="row end"><button class="btn primary">${icon('send')} Send to the owner</button></div></form>
    <section class="section"><h2>Approved questions from students (${approved.length})</h2>${approved.length ? html`<div class="row"><button class="btn" data-try>${icon('play')} Try them</button></div>` : html`<p class="muted">None yet. Yours could be the first.</p>`}</section>
    ${d ? '' : offline('Sending a question')}`);
  draw();
  el.addEventListener('submit', async (e) => {
    if (e.target.id !== 'sf') return; e.preventDefault();
    const h = await member(); if (!d || !h) return toast('Sending needs the internet and your account.');
    const ch = {}; L.forEach((x, i) => { const v = $('#sc' + i, el).value.trim(); if (v) ch[x] = v; });
    const key = $('#sk', el).value; if (!ch[key]) return toast(`Choice ${key} is empty.`);
    const doc = { m: h, n: $('#sn', el).value.trim(), lec: $('#sl', el).value, stem: $('#ss', el).value.trim(), ch, key, why: $('#sw', el).value.trim(), src: $('#sr', el).value.trim(), st: 'new', t: Date.now() };
    try { await d.patch(`sug/${store.uid()}`, doc, { pre: { exists: false } }); toast('Sent. Thank you!'); draw(); } catch { toast('Could not send. Try again.'); }
  });
  on(el, 'click', '[data-try]', () => {
    const qs = approved.map((x) => ({ id: 'st-' + x.id, lec: x.lec, lecture: lecs.find((l) => l.code === x.lec)?.title || x.lec, stem: x.stem, ch: Object.entries(x.ch || {}).sort(), key: [x.key], why: `${x.why || ''}${x.src ? ` (${x.src})` : ''}${x.n ? ` · Suggested by ${x.n}` : ''}`, papers: ['Student question, checked by the owner'], n: 0, flags: [], short: false, own: false }));
    const box = document.createElement('div'); el.replaceChildren(box);
    runQuiz(box, { bid: b.block.id, qs: shuffle(qs), mode: 'tutor', title: 'Questions from students', noConf: true, cont: false, onExit: () => suggest(el, b), onRetry: () => suggest(el, b) });
  });
}

// ------------------------------------------------------------------ challenge a friend
const enc64 = (o) => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const dec64 = (s) => JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/')))));
async function challenge(el, b, bid, token) {
  const all = (await allQuestions()).filter((q) => !q.short && q.ch?.length);
  const byId = new Map(all.map((q) => [q.id, q]));
  const name = store.settings().name || '';
  if (token) {
    let c = null; try { c = dec64(token); } catch { c = null; }
    const qs = (c?.q || []).map((id) => byId.get(id)).filter(Boolean);
    if (!c || !qs.length) { mount(el, html`<h1>Challenge</h1><p class="muted">This challenge link is broken or its questions are not on the site. <a href="#/challenge">Make a new one</a>.</p>`); return; }
    const done = store.get('ui:chal', {})[token];
    const compare = (mine) => {
      const rows = qs.map((q) => ({ q, them: c.a?.[q.id] === q.key[0], me: mine.a[q.id] === q.key[0] }));
      mount(el, html`<div class="phead"><h1>${mine.s > c.s ? 'You won!' : mine.s === c.s ? 'A draw!' : `${c.n || 'Your friend'} won this one`}</h1></div>
        <div class="grid stats"><div class="card stat"><b>${mine.s}/${qs.length}</b><span>You</span></div><div class="card stat"><b>${c.s}/${qs.length}</b><span>${c.n || 'Your friend'}</span></div></div>
        <div class="scroll section"><table class="small"><thead><tr><th>#</th><th>Question</th><th>You</th><th>${c.n || 'Friend'}</th></tr></thead><tbody>${rows.map((r, i) => html`<tr><td>${i + 1}</td><td>${String(r.q.stem).slice(0, 90)}…</td><td>${r.me ? '✓' : '✗'}</td><td>${r.them ? '✓' : '✗'}</td></tr>`)}</tbody></table></div>
        <div class="row"><button class="btn primary" data-back-chal>${icon('share')} Send them a challenge back</button><a class="btn" href="#/challenge">New challenge</a></div>`);
    };
    if (done) return compare(done);
    mount(el, html`<div class="phead"><h1>${c.n || 'A friend'} challenged you</h1><p class="muted">${qs.length} questions. ${c.n || 'They'} got <b>${c.s} / ${qs.length}</b>. Answer the same ones, then compare.</p></div><button class="btn primary" data-go>${icon('play')} Start</button>`);
    on(el, 'click', '[data-go]', () => { const box = document.createElement('div'); el.replaceChildren(box); runQuiz(box, { bid, qs, mode: 'exam', title: 'Challenge', noConf: true, onFinish: (res, ans) => { const mine = { s: res.right, a: ans }; store.set('ui:chal', { ...store.get('ui:chal', {}), [token]: mine }); compare(mine); }, onExit: () => challenge(el, b, bid, token) }); });
    on(el, 'click', '[data-back-chal]', () => share({ q: c.q, n: name, s: store.get('ui:chal', {})[token]?.s ?? 0, a: store.get('ui:chal', {})[token]?.a || {} }));
    return;
  }
  const lecs = b.lectures.filter((l) => all.some((q) => q.lec === l.code));
  mount(el, html`<div class="phead"><h1>Challenge a friend</h1><p class="muted">Play live against a friend by their badge number: you both get the same 10 questions at the same time and see each other's score as you go. Or send a link they can answer later.</p></div>
    <div id="duelin"></div>
    <section class="card stack section duelcard"><h2 style="margin:0">${icon('bolt')} Play now, by badge number</h2>
      <div class="grid2"><label class="field">Your friend's badge number<input id="db" inputmode="numeric" maxlength="14" placeholder="e.g. 961999"></label><label class="field">Questions from<select id="dl"><option value="">All lectures (most examined)</option>${lecs.map((l) => html`<option value="${l.code}">${l.code} ${l.title}</option>`)}</select></label></div>
      <label class="field">Your name in the game<input id="dn" maxlength="30" value="${name}"></label>
      <div class="row"><button class="btn primary" data-duel>${icon('play')} Challenge now</button><span class="small muted">They get a message on B15 Study and join in one tap. 20 seconds a question.</span></div></section>
    <h2 class="section" style="margin-bottom:8px">Or send a link</h2>
    <div class="card stack"><label class="field">From<select id="cl"><option value="">All lectures (most examined)</option>${lecs.map((l) => html`<option value="${l.code}">${l.code} ${l.title}</option>`)}</select></label>
    <label class="field">Your name in the challenge<input id="cn" maxlength="30" value="${name}"></label>
    <div class="row end"><button class="btn primary" data-start>${icon('play')} Answer my 10</button></div></div>`);
  myInvite().then((v) => { const box = $('#duelin', el); if (v && box) mount(box, html`<div class="note ok section"><b>${v.n} challenged you.</b> <a class="btn sm primary" href="#/challenge/duel/${v.r}">${icon('play')} Play now</a></div>`); }).catch(() => {});
  on(el, 'click', '[data-duel]', async (e, t) => {
    const badge = $('#db', el).value.replace(/\D/g, ''); const nm = $('#dn', el).value.trim().slice(0, 30) || name || 'A friend';
    if (badge.length < 4) return toast('Type your friend\'s badge number.');
    if ((await badgeHash(badge)) === (await myBadgeHash())) return toast('That is your own badge number.');
    const d = db(); const h = await member(); if (!d || !h) return toast('This needs the internet and your account.');
    t.disabled = true; store.saveSettings({ name: nm });
    const lc = $('#dl', el).value; let pool = all.filter((q) => !q.ai && (!lc || q.lec === lc)); if (!lc) pool = pool.sort((x, y) => y.n - x.n).slice(0, 200);
    const qs = shuffle(pool).slice(0, 10).map((q) => q.id);
    for (let k = 0; k < 5; k++) {
      const r = String(Math.floor(100000 + Math.random() * 900000));
      try {
        await d.patch(`live/${r}`, { m: h, qs, cur: -1, st: 'lobby', n: 'Duel', t: Date.now(), at: Date.now() }, { pre: { exists: false } });
        await d.patch(`live/${r}/p/${duelPid()}`, { m: h, n: nm, s: 0, a: {}, t: Date.now() });
        await invite(badge, r, nm); location.hash = `#/challenge/duel/${r}`; return;
      } catch (ex) { if (ex.code !== 'conflict') { t.disabled = false; return toast(ex.code === 'denied' ? 'Live challenges are not switched on yet.' : 'Could not start the challenge.'); } }
    }
    t.disabled = false;
  });
  on(el, 'click', '[data-start]', () => {
    const lc = $('#cl', el).value; const nm = $('#cn', el).value.trim().slice(0, 30);
    let pool = all.filter((q) => !q.ai && (!lc || q.lec === lc)); if (!lc) pool = pool.sort((x, y) => y.n - x.n).slice(0, 200);
    const qs = shuffle(pool).slice(0, 10);
    const box = document.createElement('div'); el.replaceChildren(box);
    runQuiz(box, { bid, qs, mode: 'exam', title: 'Challenge', noConf: true, onFinish: (res, ans) => { const a = {}; for (const q of qs) if (ans[q.id]) a[q.id] = ans[q.id]; share({ q: qs.map((q) => q.id), n: nm, s: res.right, a }, res.right, qs.length); }, onExit: () => challenge(el, b, bid) });
  });
  function share(c, s, n) {
    const url = `${location.origin}${location.pathname}#/challenge/${enc64(c)}`;
    mount(el, html`<div class="phead"><h1>${s != null ? `You got ${s} / ${n}` : 'Challenge ready'}</h1><p class="muted">Send this link to a friend in the batch. It opens only for students with an account.</p></div>
      <div class="card stack"><input id="cu" readonly value="${url}"><div class="row"><button class="btn primary" data-copy>${icon('copy')} Copy the link</button>${navigator.share ? html`<button class="btn" data-sh>${icon('share')} Share</button>` : ''}<a class="btn" href="https://wa.me/?text=${encodeURIComponent('Beat my score on B15 Study: ' + url)}" target="_blank" rel="noopener">WhatsApp</a></div></div>`);
    on(el, 'click', '[data-copy]', () => navigator.clipboard?.writeText(url).then(() => toast('Link copied'), () => { $('#cu', el).select(); }));
    on(el, 'click', '[data-sh]', () => navigator.share({ title: 'B15 Study challenge', text: 'Beat my score on B15 Study', url }).catch(() => {}));
  }
}

// ------------------------------------------------------------------ duel: two students, same 10 questions, same time
const duelPid = () => { const p = store.get('ui:livepid', null) || store.uid(); store.set('ui:livepid', p); return p; };
async function duel(el, b, bid, r) {
  const d = db(); if (!d || !/^\d{6}$/.test(r || '')) { mount(el, html`<h1>Challenge</h1>${offline('A live challenge')}`); return; }
  const all = (await allQuestions()).filter((q) => !q.short && q.ch?.length); const byId = new Map(all.map((q) => [q.id, q]));
  const me = duelPid(); const SECS = 20; const X = await import('../access.js');
  let R = null; let ps = []; let i = 0; let qAt = 0; let mine = { s: 0, a: {} }; let timer = null; let poll = null; let joined = false; let lastSig = '';
  const stop = () => { clearInterval(timer); clearInterval(poll); };
  const load = async () => { const x = await d.get(`live/${r}`).catch(() => null); R = x ? X.fromDoc(x) : null; ps = R ? await d.list(`live/${r}/p`).catch(() => ps) : []; };
  await load();
  if (!R) { mount(el, html`<h1>Challenge</h1><p class="muted">This challenge is over or the link is wrong. <a href="#/challenge">Start a new one</a>.</p>`); return; }
  const qs = (R.qs || []).map((id) => byId.get(id)).filter(Boolean);
  const other = () => ps.find((p) => p.id !== me);
  const meP = () => ps.find((p) => p.id === me);
  joined = !!meP(); if (meP()) { mine = { s: meP().s || 0, a: meP().a || {} }; i = Object.keys(mine.a).length; }
  const save = async () => { const h = await member(); if (!h) return; try { await d.patch(`live/${r}/p/${me}`, { m: h, n: store.settings().name || 'Student', s: mine.s, a: mine.a, t: Date.now() }); } catch { toast('Your answer did not reach the game.'); } };
  const vs = () => { const o = other(); const on = o ? Object.keys(o.a || {}).length : 0; return html`<div class="duelvs"><div class="me"><span>You</span><b>${mine.s}</b><small>${Object.keys(mine.a).length}/${qs.length}</small></div><span class="vs">vs</span><div><span>${o?.n || 'Waiting…'}</span><b>${o ? o.s : '–'}</b><small>${o ? `${on}/${qs.length}` : ''}</small></div></div>`; };
  const draw = () => {
    const o = other(); const startIn = R.st === 'q' ? Math.ceil((R.at - Date.now()) / 1000) : null;
    if (!joined) { mount(el, html`<div class="phead"><h1>Live challenge</h1><p class="muted">${ps[0]?.n || 'A friend'} challenged you: ${qs.length} questions, ${SECS} seconds each, at the same time.</p></div><button class="btn primary" data-join>${icon('play')} Join and play</button>`); return; }
    if (R.st === 'lobby' || (startIn != null && startIn > 0)) { mount(el, html`<div class="phead"><h1>Live challenge</h1></div>${vs()}<div class="card section" style="text-align:center">${startIn > 0 ? html`<div class="bignum">${startIn}</div><p>Get ready…</p>` : html`<p>Waiting for ${o ? o.n : 'your friend'} to join…</p><p class="small muted">They got a message on B15 Study. You can also send them this link: <code>${location.origin}${location.pathname}#/challenge/duel/${r}</code></p>`}</div>`); return; }
    if (i >= qs.length) {
      const od = o && Object.keys(o.a || {}).length >= qs.length; const idle = o && Date.now() - (o.t || 0) > 60000;
      mount(el, html`<div class="phead"><h1>${!od && !idle ? 'Done! Waiting for your friend…' : mine.s > (o?.s || 0) ? 'You won!' : mine.s === (o?.s || 0) ? 'A draw!' : `${o?.n || 'Your friend'} won`}</h1></div>${vs()}
        <div class="scroll section"><table class="small"><thead><tr><th>#</th><th>Question</th><th>You</th><th>${o?.n || 'Friend'}</th></tr></thead><tbody>${qs.map((q, k) => html`<tr><td>${k + 1}</td><td>${String(q.stem).slice(0, 80)}…</td><td>${mine.a[q.id] ? (mine.a[q.id].p ? '✓' : '✗') : '–'}</td><td>${o?.a?.[q.id] ? (o.a[q.id].p ? '✓' : '✗') : '–'}</td></tr>`)}</tbody></table></div>
        <div class="row"><a class="btn primary" href="#/challenge">${icon('bolt')} New challenge</a></div>`); return;
    }
    const q = qs[i]; const left = Math.max(0, SECS - Math.floor((Date.now() - qAt) / 1000)); const got = mine.a[q.id];
    mount(el, html`${vs()}<article class="card section"><div class="spread"><b>Question ${i + 1} / ${qs.length}</b><span class="timer ${left <= 5 ? 'low' : ''}">${got ? '' : left + 's'}</span></div><p class="q">${q.stem}</p>
      <div class="opts">${q.ch.map(([l, t]) => html`<button class="opt ${got ? (q.key.includes(l) ? 'right' : got.c === l ? 'wrong' : '') : ''}" data-da="${l}" ${got ? 'disabled' : ''}><span class="l">${l}</span><span class="t">${t}</span></button>`)}</div>
      ${got ? html`<div class="row end"><button class="btn primary" data-dnext>${i + 1 >= qs.length ? 'See the result' : 'Next'} ${icon('right')}</button></div>` : ''}</article>`);
  };
  const answer = async (l) => {
    const q = qs[i]; if (!q || mine.a[q.id]) return; const secs = (Date.now() - qAt) / 1000; const ok = l && q.key.includes(l);
    const p = ok ? Math.max(100, Math.round(1000 - (secs / SECS) * 900)) : 0;
    mine.a = { ...mine.a, [q.id]: { c: l || '', p } }; mine.s += p; draw(); save();
    setTimeout(() => { if (qs[i] === q) { i++; qAt = Date.now(); draw(); } }, ok ? 1200 : 2200);
  };
  const tick = async () => {
    await load(); if (!R) return;
    if (R.st === 'lobby' && ps.length >= 2) { try { await d.patch(`live/${r}`, { st: 'q', cur: 0, at: Date.now() + 4000 }, { only: ['st', 'cur', 'at'] }); await load(); } catch { /* the other device did it */ } }
    if (R.st === 'q' && !qAt && Date.now() >= R.at) qAt = Date.now();
    const sig = `${R.st}:${ps.map((p) => `${p.id}${p.s}${Object.keys(p.a || {}).length}`).join()}`; if (sig !== lastSig || R.st === 'q') { lastSig = sig; if (!el.querySelector('[data-dnext]') || i >= qs.length) draw(); else { const v = el.querySelector('.duelvs'); if (v) v.outerHTML = vs().toString(); } }
  };
  timer = setInterval(() => {
    if (!R || R.st !== 'q' || !joined) return; if (!qAt && Date.now() >= R.at) { qAt = Date.now(); draw(); }
    if (qAt && i < qs.length && !mine.a[qs[i].id]) { const left = SECS - Math.floor((Date.now() - qAt) / 1000); if (left <= 0) answer(null); else { const tm = el.querySelector('.timer'); if (tm) { tm.textContent = left + 's'; tm.classList.toggle('low', left <= 5); } } }
    if (R.at > Date.now() && el.querySelector('.bignum')) el.querySelector('.bignum').textContent = Math.ceil((R.at - Date.now()) / 1000);
  }, 250);
  draw(); poll = setInterval(tick, 1500); tick();
  on(el, 'click', '[data-join]', async () => { joined = true; await save(); await tick(); draw(); });
  on(el, 'click', '[data-da]', (e, t) => answer(t.dataset.da));
  on(el, 'click', '[data-dnext]', () => { i++; qAt = Date.now(); draw(); });
  return stop;
}

// ------------------------------------------------------------------ live group quiz
async function live(el, b, bid, room) {
  const d = db(); const all = (await allQuestions()).filter((q) => !q.short && q.ch?.length && !q.ai);
  const byId = new Map(all.map((q) => [q.id, q]));
  let poll = null; const stopPoll = () => { clearInterval(poll); poll = null; };
  const name = () => store.settings().name || '';
  const me = store.get('ui:livepid', null) || store.uid(); store.set('ui:livepid', me);
  const SECS = 30;
  if (!d) { mount(el, html`<h1>Live quiz</h1>${offline('The live quiz')}`); return; }

  async function getRoom(r) { const x = await d.get(`live/${r}`); return x ? (await import('../access.js')).fromDoc(x) : null; }
  async function players(r) { return d.list(`live/${r}/p`).catch(() => []); }
  const board = (ps) => html`<ol class="liveboard">${[...ps].sort((x, y) => y.s - x.s).slice(0, 30).map((p) => html`<li class="${p.id === me ? 'me' : ''}"><span>${p.n || 'Student'}</span><b>${p.s}</b></li>`)}</ol>`;

  function home() {
    stopPoll();
    const lecs = b.lectures.filter((l) => all.some((q) => q.lec === l.code));
    mount(el, html`<div class="phead"><h1>Live quiz</h1><p class="muted">Quiz the batch together, like in class. One person hosts on a big screen or their phone; everyone joins with the room number and answers on their own phone. Faster right answers score more.</p></div>
      <div class="grid wide section"><section class="card stack"><h2 style="margin:0">Join a room</h2><label class="field">Room number<input id="jr" inputmode="numeric" maxlength="6" placeholder="6 digits"></label><label class="field">Your name<input id="jn" maxlength="30" value="${name()}"></label><button class="btn primary" data-join>${icon('play')} Join</button></section>
      <section class="card stack"><h2 style="margin:0">Host a room</h2><label class="field">Questions from<select id="hl"><option value="">All lectures (most examined)</option>${lecs.map((l) => html`<option value="${l.code}">${l.code} ${l.title}</option>`)}</select></label><label class="field">How many<select id="hn"><option>5</option><option selected>10</option><option>15</option><option>20</option></select></label><button class="btn" data-host>${icon('users')} Make a room</button></section></div>`);
  }
  async function host() {
    const h = await member(); if (!h) return toast('Hosting needs the internet and your account.');
    const lc = $('#hl', el).value; const n = +$('#hn', el).value;
    let pool = all.filter((q) => !lc || q.lec === lc); if (!lc) pool = pool.sort((x, y) => y.n - x.n).slice(0, 200);
    const qs = shuffle(pool).slice(0, n).map((q) => q.id);
    for (let k = 0; k < 5; k++) {
      const r = String(Math.floor(100000 + Math.random() * 900000));
      try { await d.patch(`live/${r}`, { m: h, qs, cur: -1, st: 'lobby', n: name() || 'Host', t: Date.now(), at: Date.now() }, { pre: { exists: false } }); store.set('ui:livehost', r); location.hash = `#/live/${r}`; return; } catch (e) { if (e.code !== 'conflict') return toast('Could not make the room.'); }
    }
  }
  async function join(r, nm) {
    const h = await member(); if (!h) return toast('Joining needs the internet and your account.');
    const R = await getRoom(r).catch(() => null); if (!R) return toast('No room with that number.');
    store.saveSettings({ name: nm || name() });
    try { await d.patch(`live/${r}/p/${me}`, { m: h, n: nm || name() || 'Student', s: 0, a: {}, t: Date.now() }); } catch { return toast('Could not join the room.'); }
    location.hash = `#/live/${r}`;
  }
  async function inRoom(r) {
    const isHost = store.get('ui:livehost', '') === r;
    let R = await getRoom(r).catch(() => null); if (!R) { mount(el, html`<h1>Live quiz</h1><p class="muted">This room is gone. <a href="#/live">Back</a></p>`); return; }
    const qs = (R.qs || []).map((id) => byId.get(id)).filter(Boolean);
    let mine = (await d.get(`live/${r}/p/${me}`).then((x) => (x ? null : null)).catch(() => null));
    const myP = async () => (await players(r)).find((p) => p.id === me);
    let answered = {}; let lastKey = '';
    const tick = async () => {
      R = await getRoom(r).catch(() => R); const ps = await players(r); const P = ps.find((p) => p.id === me); if (P) { answered = P.a || {}; mine = P; }
      const key = `${R.st}:${R.cur}:${ps.length}:${ps.reduce((n, p) => n + p.s + Object.keys(p.a || {}).length, 0)}`;
      if (key !== lastKey || R.st === 'q') { lastKey = key; paint(ps); }
    };
    const paint = (ps) => {
      const q = qs[R.cur]; const left = R.st === 'q' ? Math.max(0, SECS - Math.floor((Date.now() - R.at) / 1000)) : 0;
      const nAns = q ? ps.filter((p) => p.a?.[q.id]).length : 0;
      mount(el, html`<div class="spread"><h1 style="margin:0">Room ${r}</h1><span class="pill">${ps.length} player${ps.length === 1 ? '' : 's'}</span></div>
        ${R.st === 'lobby' ? html`<div class="card section" style="text-align:center"><p class="muted">Join at B15 Study › Live quiz with room number</p><div class="bignum">${r}</div>${isHost ? html`<button class="btn primary" data-next ${ps.length ? '' : 'disabled'}>${icon('play')} Start (${qs.length} questions)</button>` : html`<p>Waiting for the host to start…</p>`}</div>` : ''}
        ${R.st === 'q' && q ? html`<article class="card section"><div class="spread"><b>Question ${R.cur + 1} / ${qs.length}</b><span class="timer">${left}s</span></div><p class="q">${q.stem}</p>
          <div class="opts">${q.ch.map(([l, t]) => html`<button class="opt ${answered[q.id]?.c === l ? 'sel' : ''}" data-la="${l}" ${answered[q.id] || isHost && !mine ? 'disabled' : ''}><span class="l">${l}</span><span class="t">${t}</span></button>`)}</div>
          <p class="small muted">${nAns} of ${ps.length} answered</p>${isHost ? html`<div class="row end"><button class="btn primary" data-reveal>Show the answer</button></div>` : ''}</article>` : ''}
        ${R.st === 'reveal' && q ? html`<article class="card section"><b>Question ${R.cur + 1} / ${qs.length}</b><p class="q">${q.stem}</p><div class="opts">${q.ch.map(([l, t]) => html`<div class="opt ${q.key.includes(l) ? 'right' : answered[q.id]?.c === l ? 'wrong' : ''}"><span class="l">${l}</span><span class="t">${t}</span></div>`)}</div><p class="small">${q.why ? q.why.slice(0, 400) : ''}</p>${isHost ? html`<div class="row end"><button class="btn primary" data-next>${R.cur + 1 >= qs.length ? 'Final scores' : 'Next question'} ${icon('right')}</button></div>` : ''}</article>` : ''}
        ${R.st === 'end' ? html`<h2 class="section">Final scores</h2>` : ''}
        ${R.st !== 'lobby' || ps.length ? html`<section class="section"><h2>${R.st === 'end' ? '' : 'Scores'}</h2>${board(ps)}</section>` : ''}
        <p class="section"><a href="#/live" data-leave>Leave the room</a></p>`);
    };
    await tick(); poll = setInterval(tick, 2000);
    const set = async (o) => { try { await d.patch(`live/${r}`, o, { only: Object.keys(o) }); await tick(); } catch { toast('Could not update the room.'); } };
    on(el, 'click', '[data-next]', () => (R.cur + 1 >= qs.length ? set({ st: 'end', cur: R.cur, at: Date.now() }) : set({ st: 'q', cur: R.cur + 1, at: Date.now() })));
    on(el, 'click', '[data-reveal]', () => set({ st: 'reveal', cur: R.cur, at: Date.now() }));
    on(el, 'click', '[data-la]', async (e, t) => {
      const q = qs[R.cur]; if (!q || answered[q.id] || R.st !== 'q') return; const h = await member(); if (!h) return;
      const ok = q.key.includes(t.dataset.la); const secs = (Date.now() - R.at) / 1000; const pts = ok ? Math.max(100, Math.round(1000 - (secs / SECS) * 900)) : 0;
      const P = (await myP()) || { n: name() || 'Student', s: 0, a: {} };
      answered = { ...(P.a || {}), [q.id]: { c: t.dataset.la, p: pts } };
      el.querySelectorAll('[data-la]').forEach((x) => { x.disabled = true; x.classList.toggle('sel', x === t); });
      try { await d.patch(`live/${r}/p/${me}`, { m: h, n: P.n || 'Student', s: (P.s || 0) + pts, a: answered, t: Date.now() }); } catch { toast('Your answer did not reach the room.'); }
    });
  }
  if (room) { await inRoom(room); return stopPoll; }
  home();
  on(el, 'click', '[data-join]', () => { const r = $('#jr', el).value.replace(/\D/g, ''); if (r.length !== 6) return toast('The room number has 6 digits.'); join(r, $('#jn', el).value.trim()); });
  on(el, 'click', '[data-host]', host);
  return stopPoll;
}

// ------------------------------------------------------------------ content health
async function health(el, b) {
  const [notes, bank, ai, explain, slides] = await Promise.all([D.data('notes'), questions(), aiQuestions(), D.data('explain').catch(() => null), D.data('slides').catch(() => null)]);
  const files = D.files(); const today = localISO();
  const has = (code, test) => test(code);
  const rows = b.lectures.filter((l) => /^\d/.test(l.code)).map((l) => {
    // A combined entry ("1.07 + 1.08") counts what its parts have; a part counts what the combined entry has.
    const c = l.code; const parts = c.split('+').map((s) => s.trim()); const hit = (lec) => String(lec || '').split(/[,+]/).map((s) => s.trim()).some((x) => parts.includes(x));
    const lf = files.filter((f) => hit(f.lec)); const inSlides = (slides?.files || []).some((f) => hit(f.lec));
    const bq = bank.filter((q) => hit(q.lec)); const aq = ai.filter((q) => hit(q.lec));
    const ex = bq.filter((q) => explain?.[q.id]?.s).length; const notesOk = parts.every((p) => !!notes?.[p]) || !!notes?.[c];
    return { l, notes: notesOk, slidesFile: lf.some((f) => f.order.startsWith('16')) || inSlides, margins: lf.some((f) => f.order.startsWith('10')), bank: bq.length, ai: aq.length, ex, past: l.date && l.date < today };
  });
  // EBM, CDT and PPD sessions: their slide files (named "EBM · …" in the file list) and their AI questions (EBM I, EBM II …)
  const TH = /^(EBM|CDT|PPD)\b/; const theme = [];
  for (const f of files.filter((x) => TH.test(x.note || ''))) theme.push({ title: f.note, file: true, ai: 0, key: f.note });
  for (const [code, n] of ai.reduce((m, q) => (TH.test(q.lec) ? m.set(q.lec, (m.get(q.lec) || 0) + 1) : m), new Map())) {
    const roman = code.split(' ')[1]; const t = theme.find((x) => roman && new RegExp(`\\b${roman}\\b`).test(x.title)); if (t) t.ai = n; else theme.push({ title: code, file: false, ai: n });
  }
  const gaps = rows.filter((r) => r.past && (!r.notes || !r.slidesFile || !r.ai));
  const tick = (v) => (v ? html`<span class="pill ok">✓</span>` : html`<span class="pill bad">—</span>`);
  mount(el, html`<div class="phead"><h1>Content status</h1><p class="muted">What every lecture has on the site today. Lectures already given that still miss something are listed first.</p></div>
    <div class="grid stats section"><div class="card stat"><b>${rows.filter((r) => r.notes).length}/${rows.length}</b><span>with study notes</span></div><div class="card stat"><b>${rows.filter((r) => r.slidesFile).length}</b><span>with the slides file</span></div><div class="card stat"><b>${bank.length}</b><span>bank questions</span></div><div class="card stat"><b>${ai.length}</b><span>AI questions</span></div><div class="card stat"><b>${files.length}</b><span>files</span></div><div class="card stat"><b>${bank.filter((q) => q.flags.includes('disputed')).length}</b><span>disputed keys</span></div></div>
    ${gaps.length ? html`<div class="note warn section"><b>${gaps.length === 1 ? "1 lecture already given still misses" : `${gaps.length} lectures already given still miss`} something:</b> ${gaps.map((r) => r.l.code).join(', ')}</div>` : ''}
    <div class="scroll section"><table class="small"><thead><tr><th>Lecture</th><th>Date</th><th>Notes</th><th>Slides</th><th>Margins</th><th>Bank Qs</th><th>With slide no.</th><th>AI Qs</th></tr></thead><tbody>
      ${[...gaps, ...rows.filter((r) => !gaps.includes(r))].map((r) => html`<tr><td><a href="#/lecture/${encodeURIComponent(r.l.code)}">${r.l.code}</a> ${r.l.title}</td><td>${r.l.date ? fmtDay(r.l.date, { day: 'numeric', month: 'short' }) : ''}</td><td>${tick(r.notes)}</td><td>${tick(r.slidesFile)}</td><td>${tick(r.margins)}</td><td>${r.bank}</td><td>${r.bank ? pct(r.ex, r.bank) + '%' : ''}</td><td>${r.ai || html`<span class="pill bad">0</span>`}</td></tr>`)}</tbody></table></div>
    ${theme.length ? html`<h2 class="section">EBM, CDT, PPD</h2><div class="scroll" tabindex="0"><table class="small"><thead><tr><th>Session</th><th>Slides file</th><th>AI Qs</th></tr></thead><tbody>${theme.map((t) => html`<tr><td>${t.title}</td><td>${tick(t.file)}</td><td>${t.ai || html`<span class="pill bad">0</span>`}</td></tr>`)}</tbody></table></div>` : ''}`);
  void has; void slides;
}
