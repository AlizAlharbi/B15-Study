// Quick games built only from the study notes (notes.json, one entry per lecture slide):
//   rapid  - Rapid fire: true or false in 10 seconds. A real question-and-answer pair from a slide, or the same
//            question with the answer of another question of the same lecture (clearly false, never a made-up fact).
//   cloze  - Fill in the blanks: a key sentence of a slide with one of its bold key words hidden.
//   odd    - Odd one out: four key lines of a lecture and one from a different lecture of the same subject.
import * as store from '../store.js';
import { html, mount, icon, on, shuffle, rich, esc, pct, raw, toTop, reveal } from '../ui.js';
import { block } from './common.js';
import * as D from '../data.js';

const plain = (s) => String(s || '').replace(/\*\*/g, '');
const KEYS = { rapid: 'Keys: → or T for true, ← or F for false, Enter for next.', cloze: 'Keys: Enter to reveal, 1 if you had it, 2 if you missed it.', odd: 'Keys: 1 to 5 to pick a line, Enter for next.' };
const NAMES = { rapid: 'Rapid fire', cloze: 'Fill in the blanks', odd: 'Odd one out' };
const INTRO = {
  rapid: 'True or false, 10 seconds each. Every statement pairs a question from a lecture slide with an answer: its own (true) or the answer to a different question of the same lecture (false).',
  cloze: 'A key sentence from a slide with one key word hidden. Say it in your head (or type it), then reveal and mark yourself.',
  odd: 'Five key lines. Four come from the lecture named at the top, one is from a different lecture of the same subject. Find the one that does not belong.',
};

async function source() {
  const [b, notes] = await Promise.all([block(), D.data('notes')]);
  const lecs = b.lectures.filter((l) => notes?.[l.code]?.slides?.length);
  return { b, notes: notes || {}, lecs };
}
const slidesOf = (notes, code) => (notes[code]?.slides || []).filter((s) => !/^(Section title|End of lecture)/i.test((s.b || [])[0] || '') && !/^(Thank|References|Contents|Objectives)/i.test(s.t));

function rapidItems(notes, codes, n) {
  const out = [];
  for (const c of codes) {
    const pairs = slidesOf(notes, c).flatMap((s) => (s.self || []).map(([q, a]) => ({ q: plain(q), a: plain(a), s: s.s, c }))).filter((p) => p.q.length > 8 && p.a.length && p.a.length < 90);
    const answers = [...new Set(pairs.map((p) => p.a))];
    for (const p of pairs) {
      if (Math.random() < 0.5 || answers.length < 3) out.push({ ...p, shown: p.a, truth: true });
      else { const others = answers.filter((x) => x !== p.a && !x.toLowerCase().includes(p.a.toLowerCase()) && !p.a.toLowerCase().includes(x.toLowerCase())); if (others.length) out.push({ ...p, shown: others[Math.floor(Math.random() * others.length)], truth: false }); }
    }
  }
  return shuffle(out).slice(0, n);
}
function clozeItems(notes, codes, n) {
  const out = [];
  for (const c of codes) for (const s of slidesOf(notes, c)) for (const b of s.b || []) {
    const t = b.replace(/^[•–-]\s*/, ''); const bold = [...t.matchAll(/\*\*(.+?)\*\*/g)].map((m) => m[1]).filter((w) => w.length >= 3 && w.length <= 40);
    if (t.length < 40 || t.length > 260 || !bold.length) continue;
    const w = bold[Math.floor(Math.random() * bold.length)];
    out.push({ c, s: s.s, title: s.t, text: t, word: w });
  }
  return shuffle(out).slice(0, n);
}
function oddItems(notes, lecs, codes, n) {
  const out = []; const subj = new Map(lecs.map((l) => [l.code, l.subject || '']));
  for (const c of shuffle([...codes])) {
    const own = shuffle(slidesOf(notes, c).map((s) => ({ t: plain(s.one), s: s.s })).filter((x) => x.t.length > 15 && x.t.length < 140));
    const pool = lecs.filter((l) => l.code !== c && (subj.get(l.code) === subj.get(c))).map((l) => l.code);
    const other = pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
    if (own.length < 4 || !other) continue;
    const odd = shuffle(slidesOf(notes, other).map((s) => ({ t: plain(s.one), s: s.s })).filter((x) => x.t.length > 15 && x.t.length < 140))[0];
    if (!odd) continue;
    out.push({ c, other, lines: shuffle([...own.slice(0, 4).map((x) => ({ ...x, own: true })), { ...odd, own: false }]) });
    if (out.length >= n) break;
  }
  return out;
}

export async function render(el, rest, ctx) {
  const kind = ctx.view; // rapid | cloze | odd
  const { b, notes, lecs } = await source(); const bid = b.block.id;
  const best = () => store.getMap('games', bid)[kind];
  let sel = store.get(`ui:game:${kind}`, 'all');
  const hist = () => store.getMap('games', bid)[kind + ':h'] || [];
  const weeksL = [...new Set(lecs.map((l) => l.week))].filter((w) => w != null);
  function setup() {
    const bs = best(); const h = hist();
    const one = sel !== 'all' && !sel.startsWith('w');
    mount(el, html`<div class="phead"><h1>${NAMES[kind]}</h1><p class="muted" style="max-width:70ch">${INTRO[kind]}</p></div>
      <nav class="seg gamesw" aria-label="Games">${Object.entries(NAMES).map(([k, t]) => html`<a href="#/${k}" aria-current="${k === kind ? 'page' : 'false'}">${t}</a>`)}</nav>
      <div class="gstats section"><div><b>${bs ? `${bs.r}/${bs.n}` : '–'}</b><span>your best</span></div><div><b>${h.length}</b><span>games played</span></div>
        <div class="ghist" aria-label="Last games">${h.length ? h.slice(-10).map((x) => html`<i style="height:${Math.max(4, Math.round(x.r / x.n * 48))}px" title="${x.r}/${x.n}"></i>`) : html`<span class="muted small">Your last 10 games show here.</span>`}</div></div>
      <div class="card section stack"><b>Which lectures</b>
        <div class="chips" role="group" aria-label="Weeks"><button class="chip" data-gw="all" aria-pressed="${sel === 'all'}">All (${lecs.length})</button>${weeksL.map((w) => html`<button class="chip" data-gw="w${w}" aria-pressed="${sel === 'w' + w}">Week ${w}</button>`)}</div>
        <label class="field">Or one lecture<select id="gl"><option value="" ${one ? '' : 'selected'}>Choose a lecture</option>${lecs.map((l) => html`<option value="${l.code}" ${sel === l.code ? 'selected' : ''}>${l.code} · ${l.title}</option>`)}</select></label>
        <div class="spread"><span class="muted small">${KEYS[kind]}</span><button class="btn primary" data-start>${icon('play')} Start</button></div></div>`);
  }
  function codes() { return sel === 'all' ? lecs.map((l) => l.code) : sel.startsWith('w') ? lecs.filter((l) => 'w' + l.week === sel).map((l) => l.code) : [sel]; }
  let timer = 0;
  function play() {
    const cs = codes(); const N = kind === 'odd' ? 10 : 20;
    const items = kind === 'rapid' ? rapidItems(notes, cs, N) : kind === 'cloze' ? clozeItems(notes, cs, N) : oddItems(notes, lecs, cs, N);
    if (!items.length) { mount(el, html`<p class="muted">Not enough notes in that choice. Pick more lectures.</p><button class="btn" data-back>Back</button>`); return; }
    let i = 0, right = 0, streak = 0, bestStreak = 0; const missed = [];
    const title = (c) => lecs.find((l) => l.code === c)?.title || c;
    const step = () => {
      clearInterval(timer);
      toTop(); if (i >= items.length) return end();
      const it = items[i]; const head = html`<div class="spread"><b>${i + 1} / ${items.length}</b><span class="row" style="gap:6px">${streak >= 3 ? html`<span class="pill warn gstreak">${streak} in a row</span>` : ''}<span class="pill ok">${right} right</span></span></div><div class="gprog"><i style="width:${pct(i, items.length)}%"></i></div>`;
      if (kind === 'rapid') {
        let left = 10;
        mount(el, html`${head}<article class="card section game"><span class="pill block">${it.c} · slide ${it.s}</span><p class="q" style="margin-top:10px">${it.q}</p><p class="game-claim">→ ${it.shown}</p>
          <div class="bar" style="margin:12px 0"><i id="gt" style="width:100%"></i></div><div class="row" style="justify-content:center"><button class="btn big ok" data-tf="1">${icon('check')} True</button><button class="btn big bad" data-tf="0">${icon('x')} False</button></div></article>`);
        timer = setInterval(() => { left -= 0.1; const g = el.querySelector('#gt'); if (g) { g.style.width = Math.max(0, left * 10) + '%'; g.classList.toggle('low', left < 3.5); } if (left <= 0) answer(null); }, 100);
      } else if (kind === 'cloze') {
        const blanked = esc(it.text).replace(/\*\*(.+?)\*\*/g, (m, w) => (w === esc(it.word) ? '<span class="blank">_____</span>' : `<b>${w}</b>`));
        mount(el, html`${head}<article class="card section game"><span class="pill block">${it.c} · slide ${it.s} · ${it.title}</span><p class="q" style="margin-top:10px">${raw(blanked)}</p>
          <label class="field"><span class="sr">Your answer</span><input id="cz" autocomplete="off" placeholder="Type it, or just think it"></label>
          <div class="spread"><button class="btn sm" data-hint>${icon('eye')} Hint</button><button class="btn primary" data-reveal>Reveal</button></div><p class="muted small" id="czh" hidden>${/\s/.test(it.word.trim()) ? `${it.word.trim().split(/\s+/).length} words` : `${it.word.length} letters`}, starts with “${it.word[0]}”</p></article>`);
        if (matchMedia('(hover: hover)').matches) el.querySelector('#cz').focus(); // on touch the keyboard would cover the line
      } else {
        mount(el, html`${head}<article class="card section game"><p style="margin:0">Which line is <b>not</b> from <b>${it.c} · ${title(it.c)}</b>?</p><div class="opts" style="margin-top:12px">${it.lines.map((x, k) => html`<button class="opt" data-odd="${k}"><span class="l">${k + 1}</span><span class="t">${x.t}</span></button>`)}</div></article>`);
      }
    };
    function answer(v) {
      clearInterval(timer); const it = items[i];
      const ok = v != null && (v === '1') === it.truth; if (ok) { right++; streak++; bestStreak = Math.max(bestStreak, streak); } else { missed.push(it); streak = 0; }
      mount(el.querySelector('.game'), html`<div class="note ${ok ? 'ok' : 'bad'}"><b>${v == null ? 'Time is up.' : ok ? 'Right.' : 'Not quite.'}</b> ${it.truth ? 'True' : 'False'}: the slide's answer to “${it.q}” is <b>${it.a}</b>.<div class="small muted" style="margin-top:4px">${it.c} ${title(it.c)} · slide ${it.s}</div></div><div class="row end" style="margin-top:12px"><button class="btn primary" data-next>Next ${icon('right')}</button></div>`);
      el.querySelector('[data-next]').focus();
    }
    function end() {
      store.setIn('games', bid, kind + ':h', [...hist(), { r: right, n: items.length, at: Date.now() }].slice(-20));
      const prev = best(); const isBest = !prev || right / items.length > prev.r / prev.n; if (!prev || right / items.length > prev.r / prev.n || (right === prev.r && items.length >= prev.n)) store.setIn('games', bid, kind, { r: right, n: items.length, at: Date.now() });
      mount(el, html`<div class="card" style="text-align:center"><div class="ring" style="--p:${pct(right, items.length)};margin:8px auto 14px"><div>${pct(right, items.length)}%</div></div><h1 style="font-size:1.5rem">${right} / ${items.length}</h1>${isBest ? html`<p class="pill ok">New best</p>` : ''}${kind === 'rapid' && bestStreak >= 3 ? html`<p class="muted">Longest run: ${bestStreak} in a row</p>` : ''}
        <div class="row" style="justify-content:center"><button class="btn primary" data-again>${icon('refresh')} Play again</button><button class="btn" data-back>Change lectures</button></div></div>
        ${missed.length ? html`<section class="section"><h2>To look at again</h2><div class="stack">${missed.map((m) => html`<a class="card" href="#/lecture/${encodeURIComponent(m.c)}"><span class="pill block">${m.c} · slide ${m.s}</span> ${kind === 'rapid' ? html`${m.q} → <b>${m.a}</b>` : kind === 'cloze' ? rich(m.text) : html`From ${m.other}: “${m.lines.find((x) => !x.own).t}”`}</a>`)}</div></section>` : ''}`);
    }
    el.onclick = (e) => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.tf != null) answer(t.dataset.tf);
      else if (t.hasAttribute('data-next')) { i++; step(); }
      else if (t.hasAttribute('data-hint')) { el.querySelector('#czh').hidden = false; t.disabled = true; }
      else if (t.hasAttribute('data-reveal')) {
        const it = items[i]; const typed = el.querySelector('#cz').value.trim().toLowerCase(); const exact = typed && it.word.toLowerCase().includes(typed) && typed.length >= Math.min(4, it.word.length);
        mount(el.querySelector('.game'), html`<p class="q">${rich(it.text)}</p><p>The hidden word: <b>${it.word}</b>${typed ? html` · you wrote “${typed}”${exact ? ' ✓' : ''}` : ''}</p><div class="row end"><button class="btn ok" data-self="1" autofocus>${icon('check')} I had it</button><button class="btn bad" data-self="0">${icon('x')} I missed it</button></div>`);
      } else if (t.dataset.self != null) { if (t.dataset.self === '1') right++; else missed.push(items[i]); i++; step(); }
      else if (t.dataset.odd != null) {
        const it = items[i]; const k = +t.dataset.odd; const ok = !it.lines[k].own; if (ok) right++; else missed.push(it);
        el.querySelectorAll('[data-odd]').forEach((b2, j) => { b2.disabled = true; b2.classList.add(it.lines[j].own ? 'muted' : 'right'); if (j === k && !ok) b2.classList.add('wrong'); });
        el.querySelectorAll('[data-odd]').forEach((b2, j) => b2.querySelector('.t').insertAdjacentHTML('beforeend', `<small class="oddsrc">${esc(it.lines[j].own ? it.c : it.other)} · slide ${it.lines[j].s}</small>`));
        el.querySelector('.game').insertAdjacentHTML('beforeend', `<div class="note ${ok ? 'ok' : 'bad'}" style="margin-top:12px">The odd one is from <b>${esc(it.other)} · ${esc(title(it.other))}</b>.</div><div class="row end" style="margin-top:12px"><button class="btn primary" data-next>Next</button></div>`); reveal(el.querySelector('.game > .row.end:last-child'));
      } else if (t.hasAttribute('data-again')) play();
      else if (t.hasAttribute('data-back')) { el.onclick = null; keyh = null; setup(); }
    };
    keyh = (e) => {
      if (e.target.closest('input, select, textarea') && e.key !== 'Enter') return;
      const q = (sel2) => el.querySelector(sel2);
      if (e.key === 'Enter') { const n = q('[data-next]') || q('[data-reveal]'); if (n) { e.preventDefault(); n.click(); } return; }
      if (kind === 'rapid') { if (['ArrowRight', 't', 'T'].includes(e.key)) q('[data-tf="1"]')?.click(); if (['ArrowLeft', 'f', 'F'].includes(e.key)) q('[data-tf="0"]')?.click(); }
      if (kind === 'cloze') { if (e.key === '1') q('[data-self="1"]')?.click(); if (e.key === '2') q('[data-self="0"]')?.click(); }
      if (kind === 'odd' && /^[1-5]$/.test(e.key)) q(`[data-odd="${+e.key - 1}"]:not([disabled])`)?.click();
    };
    step();
  }
  let keyh = null; const onKey = (e) => keyh?.(e); document.addEventListener('keydown', onKey);
  setup();
  on(el, 'change', '#gl', (e) => { sel = e.target.value || 'all'; store.set(`ui:game:${kind}`, sel); setup(); });
  on(el, 'click', '[data-gw]', (e, t) => { sel = t.dataset.gw; store.set(`ui:game:${kind}`, sel); setup(); });
  on(el, 'click', '[data-start]', () => play());
  return () => { clearInterval(timer); document.removeEventListener('keydown', onKey); };
}
