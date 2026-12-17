// Flashcards with spaced repetition (SM-2 style): Again / Hard / Good / Easy.
import * as D from '../data.js';
import * as store from '../store.js';
import { html, mount, icon, on, rich, localISO, parseDay, shuffle, pct, $ } from '../ui.js';
import { block, questions, topics } from './common.js';
import { cardsFromNotes } from './mynotes.js';
import { codesMatch } from './lectures.js';

const DAY = 86400000;
const todayN = () => Math.floor(parseDay(localISO()).getTime() / DAY);

async function allCards(bid) {
  const [qs, notes] = await Promise.all([questions(), D.data('notes', bid)]);
  const cards = [];
  for (const [code, n] of Object.entries(notes || {})) for (const s of n.slides) for (const [f, bk] of s.self) cards.push({ id: `s:${code}:${s.s}:${f.slice(0, 30)}`, front: f, back: bk, extra: s.hack ? 'Memory hack: ' + s.hack : '', lec: code, src: 'Study notes · slide ' + s.s });
  for (const q of qs) {
    const ans = q.short ? q.key : `${q.key[0]}. ${(q.ch.find((c) => c[0] === q.key[0]) || [, ''])[1]}`;
    cards.push({ id: 'q:' + q.id, front: q.stem, back: ans, extra: q.why, lec: q.lec, src: 'Past paper ×' + q.n });
  }
  cards.push(...cardsFromNotes(bid));
  return cards;
}
export async function dueCount(bid) {
  const st = store.get(`fc:${bid}`, {}); const t = todayN();
  return Object.values(st).filter((s) => s.due <= t).length;
}
function grade(s, g) { // g: 0 again, 1 hard, 2 good, 3 easy
  s = s ? { ...s } : { ef: 2.5, ivl: 0, reps: 0 };
  if (g === 0) { s.reps = 0; s.ivl = 0; s.ef = Math.max(1.3, s.ef - 0.2); }
  else {
    s.reps++;
    s.ivl = s.reps === 1 ? (g === 3 ? 3 : 1) : s.reps === 2 ? (g === 1 ? 3 : 6) : Math.round(s.ivl * (g === 1 ? 1.2 : g === 3 ? s.ef * 1.3 : s.ef));
    s.ef = Math.max(1.3, s.ef + [0, -0.15, 0, 0.15][g]);
  }
  s.due = todayN() + s.ivl; s.last = Date.now();
  return s;
}

export async function render(el, params) {
  const b = await block(); const bid = b.block.id; const tps = await topics();
  const cards = await allCards(bid);
  let sel = params[0] ? [params[0]] : store.get('fc:sel', []);
  let src = store.get('fc:src', 'all');
  let session = null; let i = 0; let flipped = false; let fq = '';

  const inSel = (c) => (!sel.length || sel.some((s) => c.lec === s || codesMatch(c.lec, s))) && (src === 'all' || c.id.startsWith(src));
  function setup() {
    const st = store.get(`fc:${bid}`, {}); const t = todayN();
    const mine = cards.filter(inSel); const due = mine.filter((c) => st[c.id] && st[c.id].due <= t); const fresh = mine.filter((c) => !st[c.id]);
    mount(el, html`<h1>Flashcards</h1><p class="muted">Cards come from the lecture study notes (self-test), every past-paper question, and your own doctor’s notes (lines written as <b>question :: answer</b>). Rate each card and it comes back right before you’d forget it.</p>
      <div class="grid stats section"><div class="card stat"><b>${due.length}</b><span>due now</span></div><div class="card stat"><b>${fresh.length}</b><span>new cards</span></div><div class="card stat"><b>${mine.length - fresh.length}</b><span>learning / learned</span></div></div>
      <section class="card section stack"><h2 style="margin:0">Deck</h2>
        <div class="chips">${[['all', 'All sources'], ['s:', 'Study notes'], ['q:', 'Past papers'], ['n:', 'My notes']].map(([k, t]) => html`<button class="chip" data-src="${k}" aria-pressed="${src === k}">${t}</button>`)}</div>
        <div class="spread"><label class="search" style="flex:1;max-width:460px">${icon('search')}<input type="search" id="fcq" placeholder="Find a lecture by name, code or topic" aria-label="Find a lecture"></label>
          <button class="chip" data-lec="" aria-pressed="${!sel.length}">All lectures</button></div>
        <div class="lecpick" id="lp" role="group" aria-label="Lectures"></div>
        <div class="row end"><button class="btn" data-cram ${mine.length ? '' : 'disabled'}>${icon('shuffle')} Cram 30 random</button><button class="btn primary" data-go ${due.length + fresh.length ? '' : 'disabled'}>${icon('play')} Study ${due.length} due + ${Math.min(20, fresh.length)} new</button></div></section>`);
    drawPicks();
    const qi = $('#fcq', el); qi.value = fq; if (fq) drawPicks(fq);
    qi.addEventListener('input', (e) => { fq = e.target.value; drawPicks(fq); });
  }
  function drawPicks(query = '') {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const n = (code) => cards.filter((c) => (c.lec === code || codesMatch(c.lec, code)) && (src === 'all' || c.id.startsWith(src))).length;
    const list = tps.filter((t) => words.every((w) => (t.code + ' ' + t.title).toLowerCase().includes(w)));
    const box = $('#lp', el); if (!box) return;
    mount(box, list.length ? html`${list.map((t) => html`<button class="lp" data-lec="${t.code}" aria-pressed="${sel.includes(t.code)}"><span class="lpc">${t.code}</span><span class="lpt">${t.title}</span><span class="lpn">${n(t.code)}</span></button>`)}` : html`<p class="muted small" style="padding:12px">No lecture matches “${query}”.</p>`);
  }
  function startSession(list) { session = list; i = 0; flipped = false; if (!list.length) return setup(); card(); }
  function card(animate) {
    if (i >= session.length) {
      mount(el, html`<div class="card fade-in" style="text-align:center"><h1>Done for now 🎉</h1><p class="muted">You reviewed ${session.length} cards. Come back tomorrow for the ones that are due.</p><div class="row" style="justify-content:center"><button class="btn primary" data-back>Back to decks</button></div></div>`); return;
    }
    const c = session[i];
    mount(el, html`<div class="spread" style="margin-bottom:10px"><b>${i + 1} / ${session.length}</b><div class="bar" style="flex:1;max-width:360px"><i style="width:${pct(i, session.length)}%"></i></div><button class="btn sm" data-back>Stop</button></div>
      <div class="flash ${flipped && !animate ? 'flipped' : ''}" id="fc"><div class="inner" role="button" tabindex="0" aria-label="${flipped ? 'Answer side' : 'Question side'}. Press space to flip.">
        <div class="face"><span class="pill block">${c.lec}${tps.find((t) => t.code === c.lec) ? ' · ' + tps.find((t) => t.code === c.lec).title : ''}</span><div class="big">${rich(c.front)}</div><span class="muted small">${c.src} · tap to flip</span></div>
        <div class="face back"><div class="big">${rich(c.back)}</div>${c.extra ? html`<div class="small rich">${rich(c.extra)}</div>` : ''}</div></div></div>
      <div class="row" style="justify-content:center;margin-top:16px">${flipped ? html`${['Again', 'Hard', 'Good', 'Easy'].map((t, g) => html`<button class="btn ${g === 2 ? 'primary' : ''}" data-g="${g}"><span class="kbd">${g + 1}</span> ${t}</button>`)}` : html`<button class="btn primary" data-flip><span class="kbd">Space</span> Show answer</button>`}</div>`);
    const fc = $('#fc', el);
    if (animate && flipped) requestAnimationFrame(() => requestAnimationFrame(() => fc.classList.add('flipped')));
    let sx = 0; fc.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; }, { passive: true });
    fc.addEventListener('touchend', (e) => { const dx = e.changedTouches[0].clientX - sx; if (flipped && Math.abs(dx) > 70) rate(dx > 0 ? 2 : 0); });
  }
  function flip() { flipped = !flipped; card(true); }
  function rate(g) {
    const c = session[i]; store.update(`fc:${bid}`, {}, (m) => { m[c.id] = grade(m[c.id], g); }); store.logDay(bid, 'f');
    if (g === 0) session.push(c); // see it again this session
    i++; flipped = false; card();
  }
  setup();
  on(el, 'click', '[data-src]', (e, t) => { src = t.dataset.src; store.set('fc:src', src); setup(); });
  on(el, 'click', '[data-lec]', (e, t) => { const c = t.dataset.lec; sel = !c ? [] : sel.includes(c) ? sel.filter((x) => x !== c) : [...sel, c]; store.set('fc:sel', sel); const y = window.scrollY; setup(); window.scrollTo({ top: y }); });
  on(el, 'click', '[data-go]', () => { const st = store.get(`fc:${bid}`, {}); const t = todayN(); const mine = cards.filter(inSel); startSession([...shuffle(mine.filter((c) => st[c.id] && st[c.id].due <= t)), ...mine.filter((c) => !st[c.id]).slice(0, 20)]); });
  on(el, 'click', '[data-cram]', () => startSession(shuffle(cards.filter(inSel)).slice(0, 30)));
  on(el, 'click', '[data-back]', () => { session = null; setup(); });
  on(el, 'click', '#fc .inner', () => flip());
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
  };
  document.addEventListener('keydown', key);
  return () => document.removeEventListener('keydown', key);
}
