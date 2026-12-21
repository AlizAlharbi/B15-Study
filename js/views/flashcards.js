// Flashcards with spaced repetition (SM-2 style): Again / Hard / Good / Easy.
import * as D from '../data.js';
import * as store from '../store.js';
import { html, mount, icon, on, rich, localISO, parseDay, shuffle, pct, $ } from '../ui.js';
import { block, questions, topics } from './common.js';
import { cardsFromNotes } from './mynotes.js';
import { codesMatch } from './lectures.js';
import { lfMount, lfMatch, lfOn, lfText } from '../lecfilter.js';

const DAY = 86400000;
const todayN = () => Math.floor(parseDay(localISO()).getTime() / DAY);

async function allCards(bid) {
  const [qs, notes] = await Promise.all([questions(), D.data('notes', bid)]);
  const cards = [];
  for (const [code, n] of Object.entries(notes || {})) for (const s of n.slides) for (const [f, bk] of s.self) cards.push({ id: `s:${code}:${s.s}:${f.slice(0, 30)}`, front: f, back: bk, extra: s.hack ? 'Memory hack: ' + s.hack : '', lec: code, src: 'Study notes · slide ' + s.s });
  for (const q of qs) {
    const ans = q.short ? q.key : `${q.key[0]}. ${(q.ch.find((c) => c[0] === q.key[0]) || [, ''])[1]}`;
    cards.push({ id: 'q:' + q.id, front: q.stem, back: ans, ch: q.short ? null : q.ch, key: q.short ? null : q.key[0], extra: q.why, lec: q.lec, src: 'Past paper ×' + q.n });
  }
  cards.push(...cardsFromNotes(bid));
  return cards;
}
export async function dueCount(bid) {
  const st = store.get(`fc:${bid}`, {}); const t = todayN();
  return Object.values(st).filter((s) => s.due <= t).length;
}
/** `cap`: days left to the final. No gap goes past it, so every card you started comes back at least once before the exam. */
function grade(s, g, cap = Infinity) { // g: 0 again, 1 hard, 2 good, 3 easy
  s = s ? { ...s } : { ef: 2.5, ivl: 0, reps: 0 };
  if (g === 0) { s.reps = 0; s.ivl = 0; s.ef = Math.max(1.3, s.ef - 0.2); }
  else {
    s.reps++;
    s.ivl = s.reps === 1 ? (g === 3 ? 3 : 1) : s.reps === 2 ? (g === 1 ? 3 : 6) : Math.round(s.ivl * (g === 1 ? 1.2 : g === 3 ? s.ef * 1.3 : s.ef));
    s.ef = Math.max(1.3, s.ef + [0, -0.15, 0, 0.15][g]);
  }
  if (cap >= 1 && s.ivl > cap) s.ivl = cap;
  s.due = todayN() + s.ivl; s.last = Date.now();
  return s;
}

export async function render(el, params) {
  const b = await block(); const bid = b.block.id; const tps = await topics();
  const cards = await allCards(bid);
  let sel = params[0] ? [params[0]] : store.get('fc:sel', []);
  let src = store.get('fc:src', 'all');
  let session = null; let i = 0; let flipped = false; let fq = ''; let quickSets = {}; let tally = [0, 0, 0, 0]; let cram = false; let back = []; let again = new Set();
  const fin = b.block.exams.find((e) => e.id === 'final' && e.date)?.date;
  const capDays = () => { const d = fin ? Math.floor(parseDay(fin).getTime() / DAY) - todayN() - 1 : 0; return d >= 1 ? d : Infinity; }; // the day before the exam

  // a lecture opened by link (#/flashcards/<code>) keeps all its cards; otherwise the subject/exam filter applies
  let pinned = !!params[0];
  const inSel = (c) => (!sel.length || sel.some((s) => c.lec === s || codesMatch(c.lec, s))) && (src === 'all' || c.id.startsWith(src)) && (pinned || lfMatch(b, c.lec));
  function setup() {
    const st = store.get(`fc:${bid}`, {}); const t = todayN();
    const mine = cards.filter(inSel); const due = mine.filter((c) => st[c.id] && st[c.id].due <= t); const fresh = mine.filter((c) => !st[c.id]);
    const allSt = cards.filter((c) => st[c.id]); const dueAll = allSt.filter((c) => st[c.id].due <= t);
    const weekNow = (() => { const today = localISO(); const L = b.lectures.filter((l) => l.date && l.date <= today).sort((x, y) => (x.date < y.date ? 1 : -1)); return L[0]?.week || null; })();
    const wk = weekNow ? b.lectures.filter((l) => l.week === weekNow).map((l) => l.code) : [];
    const wkCards = cards.filter((c) => wk.some((w) => c.lec === w || codesMatch(c.lec, w)));
    const rep = cards.filter((c) => /×[2-9]/.test(c.src));
    const hardOnes = allSt.filter((c) => st[c.id].reps === 0 || st[c.id].ef < 2.2);
    const lastN = store.get('ui:fcLast:' + bid, null);
    mount(el, html`<div class="phead"><h1>Flashcards</h1><p class="muted">Cards from the lecture study notes, every past-paper question and your own notes (lines written as <b>question :: answer</b>). Rate each card and it comes back just before you would forget it${fin ? ', and always before the final' : ''}.</p></div>
      <div class="fchero"><div class="fcnums"><div><b>${dueAll.length}</b><span>due today</span></div><div><b>${allSt.length}</b><span>cards started</span></div><div><b>${allSt.filter((c) => st[c.id].ivl >= 21).length}</b><span>learnt for 3 weeks+</span></div></div>
        <button class="btn primary fcgo" data-go ${due.length + fresh.length ? '' : 'disabled'}>${icon('play')} ${due.length ? `Review ${due.length} due${fresh.length ? ` + ${Math.min(20, fresh.length)} new` : ''}` : `Start ${Math.min(20, fresh.length)} new cards`}<small>${sel.length ? `${sel.length} lecture${sel.length > 1 ? 's' : ''} picked below` : lfOn() && !pinned ? `from ${lfText(b)} lectures` : 'from all lectures'}</small></button></div>
      <section class="section"><h2 style="margin-bottom:10px">Quick decks</h2><div class="fcquick">
        ${wkCards.length ? html`<button class="fcq" data-quick="week" style="--k:#3D7EA6">${icon('cal')}<b>This week's lectures</b><span>Week ${weekNow} · ${wkCards.length} cards</span></button>` : ''}
        <button class="fcq" data-quick="rep" style="--k:#B8505B">${icon('star')}<b>Repeated exam questions</b><span>Asked in 2+ past papers · ${rep.length} cards</span></button>
        ${hardOnes.length ? html`<button class="fcq" data-quick="hard" style="--k:#C0713B">${icon('redo')}<b>The ones I keep missing</b><span>${hardOnes.length} cards</span></button>` : ''}
        <button class="fcq" data-cram style="--k:#7B5EA7">${icon('shuffle')}<b>Cram 30 random</b><span>From the deck below, no scheduling</span></button>
      </div></section>
      <section class="card section stack"><h2 style="margin:0">Deck</h2>
        <div class="chips">${[['all', 'All sources'], ['s:', 'Study notes'], ['q:', 'Past papers'], ['n:', 'My notes']].map(([k, t]) => html`<button class="chip" data-src="${k}" aria-pressed="${src === k}">${t}</button>`)}</div>
        <div class="spread"><label class="search" style="flex:1;max-width:460px">${icon('search')}<input type="search" id="fcq" placeholder="Find a lecture by name, code or topic" aria-label="Find a lecture"></label>
          <button class="chip" data-lec="" aria-pressed="${!sel.length}">All lectures</button></div>
        <div id="lfbar"></div>
        <div class="lecpick" id="lp" role="group" aria-label="Lectures"></div>
        <div class="row end"><button class="btn primary" data-go ${due.length + fresh.length ? '' : 'disabled'}>${icon('play')} Study ${due.length} due + ${Math.min(20, fresh.length)} new</button></div></section>
      ${lastN ? html`<p class="small muted section">Last session: ${lastN.n} cards · ${lastN.g.map((x, k) => `${['Again', 'Hard', 'Good', 'Easy'][k]} ${x}`).join(' · ')}</p>` : ''}`);
    quickSets = { week: wkCards, rep, hard: hardOnes };
    lfMount($('#lfbar', el), b, tps.map((t) => t.code), () => { pinned = false; setup(); });
    drawPicks();
    const qi = $('#fcq', el); qi.value = fq; if (fq) drawPicks(fq);
    qi.addEventListener('input', (e) => { fq = e.target.value; drawPicks(fq); });
  }
  function drawPicks(query = '') {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const stx = store.get(`fc:${bid}`, {});
    const ofL = (code) => cards.filter((c) => (c.lec === code || codesMatch(c.lec, code)) && (src === 'all' || c.id.startsWith(src)));
    const n = (code) => { const L = ofL(code); const st2 = L.filter((c) => stx[c.id]).length; return html`${L.length}${st2 ? html`<i class="lpbar"><i style="width:${(100 * st2) / L.length}%"></i></i>` : ''}`; };
    const list = tps.filter((t) => words.every((w) => (t.code + ' ' + t.title).toLowerCase().includes(w)) && (lfMatch(b, t.code) || (pinned && sel.includes(t.code))));
    const box = $('#lp', el); if (!box) return;
    mount(box, list.length ? html`${list.map((t) => html`<button class="lp" data-lec="${t.code}" aria-pressed="${sel.includes(t.code)}"><span class="lpc">${t.code}</span><span class="lpt">${t.title}</span><span class="lpn">${n(t.code)}</span></button>`)}` : html`<p class="muted small" style="padding:12px">No lecture matches “${query}”.</p>`);
  }
  function startSession(list, isCram = false) { cram = isCram; back = []; again = new Set(); window.scrollTo({ top: 0 }); session = list; i = 0; flipped = false; tally = [0, 0, 0, 0]; if (!list.length) return setup(); card(); }
  const ivlTxt = (c, g) => { const s2 = grade(store.get(`fc:${bid}`, {})[c.id], g, capDays()); return g === 0 ? 'again now' : s2.ivl <= 1 ? '1 day' : s2.ivl < 30 ? `${s2.ivl} days` : `${Math.round(s2.ivl / 30)} mo`; };
  const slideOf = (c) => { const m = /^s:([^:]+):(\d+):/.exec(c.id); if (!m) return null; const mf = D.manifest()?.img || {}; const cc = m[1].replace(/\./g, '-').replace(/\s/g, ''); return { lec: m[1], s: m[2], im: [`ai_${cc}_${m[2]}.webp`, `sl_${cc}_${m[2]}.webp`].find((x) => mf[x]) || null }; };
  function card(animate) {
    if (i >= session.length) {
      mount(el, html`<div class="card fade-in" style="text-align:center"><h1>Done for now 🎉</h1><p class="muted">You went through ${session.length} cards. ${cram ? 'A cram does not change when cards come back.' : 'Each one comes back on the day it is due.'}</p><div class="fctally">${['Again', 'Hard', 'Good', 'Easy'].map((t, k) => html`<div class="g${k}"><b>${tally[k]}</b><span>${t}</span></div>`)}</div><div class="row" style="justify-content:center">${missed().length ? html`<button class="btn primary" data-again>${icon('refresh')} Go over the ${missed().length} you missed</button>` : ''}<button class="btn ${missed().length ? '' : 'primary'}" data-back>Back to decks</button></div></div>`); return;
    }
    const c = session[i];
    mount(el, html`<div class="spread fcbar"><b>${i + 1} / ${session.length}</b><div class="bar" style="flex:1;max-width:360px"><i style="width:${pct(i, session.length)}%"></i></div><span class="row" style="gap:6px;flex-wrap:nowrap">${back.length ? html`<button class="btn sm" data-undo title="Take back the last rating">${icon('left')} Undo</button>` : ''}<button class="btn sm" data-back>Stop</button></span></div>
      <div class="flash ${flipped && !animate ? 'flipped' : ''}" id="fc"><div class="inner" role="button" tabindex="0" aria-label="${flipped ? 'Answer side' : 'Question side'}. Press space to flip.">
        <div class="face"><span class="pill block">${c.lec}${tps.find((t) => t.code === c.lec) ? ' · ' + tps.find((t) => t.code === c.lec).title : ''}</span><div class="big">${rich(c.front)}</div>${c.ch?.length ? html`<ol class="fcch">${c.ch.map(([l, t]) => html`<li><b>${l}</b> ${t}</li>`)}</ol>` : ''}<span class="muted small">${c.src} · tap to flip</span></div>
        <div class="face back"><div class="big">${rich(c.back)}</div>${c.extra ? html`<div class="small rich">${rich(c.extra)}</div>` : ''}${(() => { const so = slideOf(c); return so ? html`<a class="small fcslide" href="#/lecture/${encodeURIComponent(so.lec)}/${so.s}">${so.im ? html`<img data-img="${so.im}" alt="Slide ${so.s}">` : ''}<span>Open slide ${so.s}</span></a>` : ''; })()}</div></div></div>
      <div class="qbar fcrate ${flipped ? 'four' : ''}">${flipped ? html`${['Again', 'Hard', 'Good', 'Easy'].map((t, g) => html`<button class="btn fcg g${g} ${g === 2 ? 'primary' : ''}" data-g="${g}"><span><span class="kbd">${g + 1}</span> ${t}</span><small>${cram ? '' : ivlTxt(c, g)}</small></button>`)}` : html`<button class="btn primary" data-flip><span class="kbd">Space</span> Show answer</button>`}</div>`);
    D.hydrate(el); const fc = $('#fc', el);
    if (animate && flipped) requestAnimationFrame(() => requestAnimationFrame(() => fc.classList.add('flipped')));
    let sx = 0; fc.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; }, { passive: true });
    fc.addEventListener('touchend', (e) => { const dx = e.changedTouches[0].clientX - sx; if (flipped && Math.abs(dx) > 70) rate(dx > 0 ? 2 : 0); });
  }
  const missed = () => [...new Set(session.slice(0, i).filter((c, k) => again.has(c.id)))];
  function flip() { flipped = !flipped; card(true); }
  function rate(g) {
    const c = session[i]; const was = store.get(`fc:${bid}`, {})[c.id] || null; back.push({ i, g, id: c.id, was, n: session.length }); if (back.length > 30) back.shift();
    if (!cram) store.update(`fc:${bid}`, {}, (m) => { m[c.id] = grade(m[c.id], g, capDays()); }); // a cram leaves the schedule alone
    store.logDay(bid, 'f'); tally[g]++;
    if (i + 1 >= session.length && g !== 0) store.set('ui:fcLast:' + bid, { n: session.length, g: tally, at: Date.now() });
    if (g === 0) { session.push(c); again.add(c.id); } // see it again this session
    i++; flipped = false; card();
  }
  function undo() {
    const u = back.pop(); if (!u) return;
    if (!cram) store.update(`fc:${bid}`, {}, (m) => { if (u.was) m[u.id] = u.was; else delete m[u.id]; });
    session.length = u.n; tally[u.g]--; i = u.i; flipped = true; card();
  }
  setup();
  on(el, 'click', '[data-src]', (e, t) => { src = t.dataset.src; store.set('fc:src', src); setup(); });
  on(el, 'click', '[data-lec]', (e, t) => { const c = t.dataset.lec; sel = !c ? [] : sel.includes(c) ? sel.filter((x) => x !== c) : [...sel, c]; store.set('fc:sel', sel); const y = window.scrollY; setup(); window.scrollTo({ top: y }); });
  on(el, 'click', '[data-go]', () => { const st = store.get(`fc:${bid}`, {}); const t = todayN(); const mine = cards.filter(inSel); startSession([...shuffle(mine.filter((c) => st[c.id] && st[c.id].due <= t)), ...mine.filter((c) => !st[c.id]).slice(0, 20)]); });
  on(el, 'click', '[data-quick]', (e, t) => { const L = quickSets[t.dataset.quick] || []; const st = store.get(`fc:${bid}`, {}); const tt = todayN(); startSession(t.dataset.quick === 'hard' ? shuffle(L).slice(0, 30) : [...shuffle(L.filter((c) => st[c.id] && st[c.id].due <= tt)), ...shuffle(L.filter((c) => !st[c.id])).slice(0, 25)].slice(0, 40)); });
  on(el, 'click', '[data-cram]', () => startSession(shuffle(cards.filter(inSel)).slice(0, 30), true));
  on(el, 'click', '[data-undo]', undo);
  on(el, 'click', '[data-again]', () => startSession(shuffle(missed()), true));
  on(el, 'click', '[data-back]', () => { session = null; setup(); });
  on(el, 'click', '#fc .inner', (e) => { if (!e.target.closest('a')) flip(); });
  on(el, 'click', '[data-flip]', () => flip());
  on(el, 'click', '[data-g]', (e, t) => rate(+t.dataset.g));
  const key = (e) => {
    if (!session || i >= session.length || e.target.closest?.('input,textarea,select') || e.metaKey || e.ctrlKey || e.altKey) return;
    if (document.querySelector('dialog[open], .viewer')) return;
    if (e.key === ' ' || e.key === 'Enter') {
      if (e.target.closest?.('button,a') && !e.target.closest('#fc')) return; // let the focused button do its own job
      e.preventDefault(); flip();
    }
    else if (flipped && /^[1-4]$/.test(e.key)) rate(+e.key - 1);
    else if (e.key === 'z' || e.key === 'Backspace') { e.preventDefault(); undo(); }
  };
  document.addEventListener('keydown', key);
  return () => document.removeEventListener('keydown', key);
}
