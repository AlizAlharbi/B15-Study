// B15 AI: ask about the lectures in plain words. The answer is written from the lecture slides, and every claim
// carries the slide it came from, which opens with a tap. The chat lives in this tab only: it is not saved.
import * as D from '../data.js';
import * as S from '../slides.js';
import * as AI from '../ai.js';
import { html, mount, icon, on, raw, esc, $, toast } from '../ui.js';
import { preview } from './files.js';

const chat = { bid: null, scope: null, msgs: [], left: null }; // survives page changes, not a reload
let busy = null; // AbortController while an answer is being written

/** A short name for a source chip: the lecture code (or the start of the title) and the slide number. */
const chipText = (h) => `${h.deck.lec || h.deck.title.split(/\s+/).slice(0, 3).join(' ')} · ${h.page}`;

/** The AI's text as safe HTML: bold, lists, small tables, and [n] turned into slide buttons. */
export function toHTML(text, sources) {
  const cite = (n) => { const h = sources[n - 1]; return h ? `<button type="button" class="cite" data-c="${n}" title="${esc(h.deck.title)}, slide ${h.page}">${esc(chipText(h))}</button>` : ''; };
  const inline = (s) => esc(s)
    .replace(/\[(\d{1,3})\s*[-–]\s*(\d{1,3})\]/g, (m, a, b) => { a = +a; b = +b; if (b < a || b - a > 6) return m; let o = ''; for (let i = a; i <= b; i++) o += `[${i}]`; return o; })
    .replace(/\[(\d{1,3}(?:\s*[,;]\s*\d{1,3})+)\]/g, (m, l) => l.split(/[,;]/).map((x) => `[${x.trim()}]`).join(''))
    .replace(/\s*\[(\d{1,3})\]/g, (m, n) => { const c = cite(+n); return c ? ' ' + c : ''; })
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[\s(])\*(?!\s)([^*\n]+?)\*(?=[\s).,;:!?]|$)/g, '$1<i>$2</i>').replace(/`([^`\n]+)`/g, '<code>$1</code>');
  let out = ''; let list = ''; let table = null; let para = [];
  const flush = () => {
    if (para.length) { out += `<p>${para.map(inline).join('<br>')}</p>`; para = []; }
    if (list) { out += `</${list}>`; list = ''; }
    if (table) { const [head, ...rows] = table; out += `<div class="aitable"><table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`; table = null; }
  };
  for (const ln of String(text).replace(/\r/g, '').split('\n')) {
    const t = ln.trim(); let m;
    if (!t) { flush(); continue; }
    if (t.startsWith('|') && t.endsWith('|') && t.length > 2) {
      if (!table) { flush(); table = []; }
      if (!/^\|[\s:|-]+\|$/.test(t)) table.push(t.slice(1, -1).split('|').map((c) => c.trim()));
      continue;
    }
    if (table) flush();
    if ((m = t.match(/^#{1,4}\s+(.*)$/))) { flush(); out += `<h4>${inline(m[1].replace(/\*\*/g, ''))}</h4>`; continue; }
    if ((m = t.match(/^[-*•]\s+(.*)$/))) { if (para.length || list === 'ol') flush(); if (!list) { out += '<ul>'; list = 'ul'; } out += `<li>${inline(m[1])}</li>`; continue; }
    if ((m = t.match(/^(\d{1,2})[.)]\s+(.*)$/))) { if (para.length || list === 'ul') flush(); if (!list) { out += `<ol start="${+m[1]}">`; list = 'ol'; } out += `<li>${inline(m[2])}</li>`; continue; }
    if (list) flush();
    para.push(t);
  }
  flush();
  return out;
}

const STARTERS_ALL = ['What are the contents of the carpal tunnel?', 'Compare osteoarthritis and rheumatoid arthritis', 'Which nerve is injured in a fracture of the surgical neck of the humerus?', 'Explain the stages of fracture healing'];
const STARTERS_LEC = [['Summarise this lecture', 'Summarise this lecture for revision: the main ideas in order, as short bullet points.'], ['High-yield points', 'List the high-yield points of this lecture: the facts most worth memorising for an exam.'], ['Quiz me', 'Quiz me on this lecture with 5 single-best-answer questions (A to D). Put the answers after all the questions.'], ['Explain it simply', 'Explain the hardest idea in this lecture in simple words, step by step.'], ['Compare and contrast', 'Which things in this lecture are easy to confuse? Compare them in a small table.']];

export async function render(el, params = []) {
  const bid = D.currentBlockId(); const short = D.blockMeta().short;
  if (chat.bid !== bid) { chat.bid = bid; chat.scope = null; chat.msgs = []; }
  const decks = await S.decks(bid).catch(() => []);
  const lectures = decks.filter((d) => d.pages.some((p) => p.length > 25)).sort((a, b) => (a.lec || 'zz').localeCompare(b.lec || 'zz', 'en', { numeric: true }) || a.title.localeCompare(b.title));
  if (params[0]) { const want = decks.find((d) => d.lec === params[0] && d.f.order.startsWith('16')) || decks.find((d) => d.lec === params[0]); if (want && chat.scope !== want.i) { chat.scope = want.i; chat.msgs = []; } }
  const ready = AI.available();

  mount(el, html`<header class="phead"><h1>B15 AI</h1><p class="muted">Ask about your ${short} lectures in your own words. The answer is written from the lecture slides, and each point shows the slide it came from so you can check it.</p></header>
    ${ready ? '' : html`<div class="note info"><b>B15 AI is not switched on yet.</b> It is being set up. Until then, <a href="#/search">Search</a> already looks inside every slide.</div>`}
    <div class="aibar"><label class="field" style="margin:0;flex:1 1 280px"><span class="small muted">Look in</span><select id="aiscope" aria-label="Which slides to read"><option value="">All ${short} lecture slides</option>${lectures.map((d) => html`<option value="${d.i}" ${chat.scope === d.i ? 'selected' : ''}>${d.lec ? d.lec + ' · ' : ''}${d.title}</option>`)}</select></label>
      <button class="btn" id="ainew" ${chat.msgs.length ? '' : 'hidden'}>${icon('refresh')} New chat</button></div>
    <div id="aithread" class="aithread" aria-live="polite"></div>
    <form class="aicomp" id="aiform" autocomplete="off"><textarea id="aiq" rows="1" maxlength="2000" placeholder="Ask about a lecture…" aria-label="Your question" enterkeyhint="send" ${ready ? '' : 'disabled'}></textarea><button class="btn primary" id="aisend" ${ready ? '' : 'disabled'}>${icon('up')}<span>Ask</span></button></form>
    <p class="small muted aifoot"><span id="aileft"></span> AI can make mistakes. Tap a slide number to see the slide it used.</p>
    <details class="aihow small"><summary>How it works, and your privacy</summary>
      <p>When you ask, this device picks the slides that match your question (or the whole lecture you chose) and sends their text with your question to the AI. The AI is told to answer only from those slides and to say so when they do not cover the question.</p>
      <p>What is sent: your question, the earlier questions and answers of this chat, the slide text, and the id of your access code so your daily questions can be counted. Your name, badge number, password, progress and notes are not sent. The chat is not saved: it is gone when you close or reload the page.</p>
      <p>The AI is Google Gemini, with Cloudflare Workers AI as the backup when Gemini’s free allowance for the day is used up. Google may use what is sent through its free service to improve its products, so do not type personal details. The site owner cannot read your questions.</p></details>`);

  const thread = $('#aithread', el); const ta = $('#aiq', el); const sendBtn = $('#aisend', el);
  const showLeft = () => { $('#aileft', el).textContent = chat.left == null ? '' : `${chat.left} question${chat.left === 1 ? '' : 's'} left today.`; };
  const scopeDeck = () => decks.find((d) => d.i === chat.scope) || null;

  const msgHTML = (m, i) => {
    if (m.r === 'u') return html`<div class="aim u"><div class="aibub">${m.t}</div></div>`;
    const src = m.src || [];
    return html`<div class="aim a" data-i="${i}"><div class="aibub">
      ${m.t ? raw(`<div class="aitext">${toHTML(m.t, src)}</div>`) : m.err ? '' : html`<p class="muted aiwait"><span class="aidots" aria-hidden="true"><i></i><i></i><i></i></span> ${m.wait || 'Thinking…'}</p>`}
      ${m.err ? html`<div class="note ${m.code === 'limit' || m.code === 'class-limit' ? 'info' : 'bad'} small">${m.err}</div>` : ''}
      ${m.note ? html`<div class="note warn small">${m.note}</div>` : ''}
      ${m.done && src.length ? html`<details class="aisrc small"><summary>${src.length} slide${src.length === 1 ? '' : 's'} it read${m.via === 'cf' ? ' · answered by the backup AI' : ''}</summary><div class="aichips">${src.map((h, k) => html`<button type="button" class="cite" data-c="${k + 1}" title="${h.deck.title}, slide ${h.page}">${chipText(h)}</button>`)}</div>${m.cut ? html`<p class="muted" style="margin:8px 0 0">The backup AI reads less at a time: ${m.cut} more slide${m.cut === 1 ? ' was' : 's were'} left out of this answer.</p>` : ''}</details>` : ''}
      ${m.done && !src.length && !m.err ? html`<p class="small muted" style="margin:8px 0 0">No slide matched this question, so nothing here comes from the lectures.</p>` : ''}
      ${m.done && m.t ? html`<div class="aiacts"><button type="button" class="btn ghost sm" data-copy="${i}">${icon('copy')} Copy</button></div>` : ''}
    </div></div>`;
  };
  function draw({ stick = true } = {}) {
    const d = scopeDeck();
    if (!chat.msgs.length) {
      mount(thread, html`<div class="aiempty"><h3>${d ? `Ask about ${d.lec ? d.lec + ' · ' : ''}${d.title}` : 'What do you want to understand?'}</h3>
        <p class="muted small">${d ? `B15 AI will read all ${d.pages.filter((p) => p.length > 11).length} slides of this lecture.` : `B15 AI will look through ${decks.reduce((a, x) => a + x.pages.length, 0).toLocaleString('en-GB')} slides and read the ones that match. Pick a lecture above to have it read that whole lecture.`}</p>
        <div class="aistart">${d ? STARTERS_LEC.map(([t], k) => html`<button type="button" class="chip" data-start="${k}" ${ready ? '' : 'disabled'}>${t}</button>`) : STARTERS_ALL.map((t, k) => html`<button type="button" class="chip" data-start="${k}" ${ready ? '' : 'disabled'}>${t}</button>`)}</div></div>`);
    } else mount(thread, html`${chat.msgs.map(msgHTML)}`);
    $('#ainew', el).hidden = !chat.msgs.length;
    if (stick && chat.msgs.length) thread.lastElementChild?.scrollIntoView({ block: 'end', behavior: 'auto' });
  }
  /** Redraws only the answer being written, a few times a second. */
  let raf = 0;
  const paint = (m, i) => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; const node = thread.querySelector(`.aim.a[data-i="${i}"]`); if (!node) return; const near = innerHeight + scrollY > document.documentElement.scrollHeight - 160; const tmp = document.createElement('div'); mount(tmp, msgHTML(m, i)); node.replaceWith(tmp.firstElementChild); if (near) thread.lastElementChild?.scrollIntoView({ block: 'end' }); }); };

  async function send(text) {
    const q = text.trim(); if (!q || busy || !ready) return;
    const hist = chat.msgs.filter((m) => m.t && !m.err).map((m) => ({ r: m.r, t: m.t }));
    const mine = { r: 'u', t: q }; const ans = { r: 'a', t: '', src: [], wait: 'Finding the slides…' };
    chat.msgs.push(mine, ans); const i = chat.msgs.length - 1;
    ta.value = ''; grow(); draw();
    busy = new AbortController(); sendBtn.querySelector('span').textContent = 'Stop'; sendBtn.classList.add('stop');
    try {
      const r = await AI.ask({ question: q, hist, scope: chat.scope, signal: busy.signal,
        onSources: (s) => { ans.src = s; ans.wait = s.length ? `Reading ${s.length} slide${s.length === 1 ? '' : 's'}…` : 'Thinking…'; paint(ans, i); },
        onText: (t) => { ans.t = t; paint(ans, i); } });
      ans.t = r.text; ans.src = r.sources; ans.via = r.via; ans.cut = r.cut; ans.note = r.note; if (r.left != null) chat.left = r.left;
    } catch (e) {
      if (e.name === 'AbortError') ans.note = ans.t ? 'Stopped.' : ''; else { ans.err = e.message; ans.code = e.code; }
      if (!ans.t && e.name === 'AbortError') { chat.msgs.splice(i - 1, 2); ta.value = q; grow(); }
    }
    ans.done = true; busy = null; sendBtn.querySelector('span').textContent = 'Ask'; sendBtn.classList.remove('stop');
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (el.isConnected) { draw({ stick: false }); showLeft(); thread.querySelector(`.aim.a[data-i="${i}"]`)?.scrollIntoView({ block: 'nearest' }); }
  }
  const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(180, ta.scrollHeight + 2) + 'px'; };
  ta.addEventListener('input', grow);
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !matchMedia('(pointer: coarse)').matches) { e.preventDefault(); $('#aiform', el).requestSubmit(); } });
  $('#aiform', el).addEventListener('submit', (e) => { e.preventDefault(); if (busy) return busy.abort(); send(ta.value); });
  $('#aiscope', el).addEventListener('change', (e) => { if (busy) busy.abort(); chat.scope = e.target.value === '' ? null : +e.target.value; chat.msgs = []; draw(); history.replaceState(null, '', '#/ai' + (scopeDeck()?.lec ? '/' + encodeURIComponent(scopeDeck().lec) : '')); });
  $('#ainew', el).addEventListener('click', () => { if (busy) busy.abort(); chat.msgs = []; draw(); ta.focus(); });
  on(el, 'click', '[data-start]', (e, t) => { const k = +t.dataset.start; send(scopeDeck() ? STARTERS_LEC[k][1] : STARTERS_ALL[k]); });
  on(el, 'click', '[data-copy]', (e, t) => { const m = chat.msgs[+t.dataset.copy]; if (!m) return; navigator.clipboard?.writeText(m.t.replace(/\s*\[\d+\]/g, '')).then(() => toast('Copied'), () => toast('Could not copy')); });
  on(el, 'click', '.cite', (e, t) => { const m = chat.msgs[+t.closest('.aim')?.dataset.i]; const h = m?.src?.[+t.dataset.c - 1]; if (h) preview(h.deck.f, null, { page: h.page, text: h.text, ocr: h.ocr }); });
  draw({ stick: false }); showLeft();
  if (ready && chat.left == null) AI.left().then((r) => { if (r && el.isConnected) { chat.left = r.left; showLeft(); } });
  return () => { if (busy) busy.abort(); };
}
