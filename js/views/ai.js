// B15 AI: ask about the block in plain words. The answer is written from what the site holds (lecture slides,
// past exam questions, notes, summaries, the schedule, exams, news), and every claim carries the piece it came
// from, which opens with a tap. Chats are kept on this device (aichat:<block>, the last 40) and listed beside the chat.
// The same chat opens in a side panel from any page (the "Ask B15 AI" button, js/app.js), with that page's lecture.
import * as D from '../data.js';
import * as store from '../store.js';
import * as S from '../slides.js';
import * as AI from '../ai.js';
import * as K from '../aikey.js';
import { tally } from '../aisrc.js';
import { html, mount, icon, on, raw, esc, $, toast, dialog, confirmBox } from '../ui.js';
import { preview } from './files.js';

const chat = { bid: null, scope: null, msgs: [], left: null, id: null }; // the open chat; saved chats are in aichat:<bid>
const MAXCHATS = 40;
const saved = (bid) => store.get(`aichat:${bid}`, []);
/** Keeps the open chat (only finished answers, sources without their long text). */
function keep(bid, decks) {
  const msgs = chat.msgs.filter((m) => m.r === 'u' || (m.done && m.t)).map((m) => (m.r === 'u' ? { r: 'u', t: m.t } : { r: 'a', t: m.t, done: true, via: m.via, own: m.own, model: m.model, src: (m.src || []).map((h) => ({ ...h, text: String(h.text || '').slice(0, 1200) })) }));
  if (!msgs.some((m) => m.r === 'a')) return;
  const list = saved(bid).filter((c) => c.id !== chat.id);
  chat.id ||= Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const lec = decks.find((d) => d.i === chat.scope)?.lec || null;
  list.unshift({ id: chat.id, at: Date.now(), title: msgs[0].t.slice(0, 90), lec, scope: chat.scope, msgs });
  try { store.set(`aichat:${bid}`, list.slice(0, MAXCHATS)); } catch { store.set(`aichat:${bid}`, list.slice(0, 10)); }
}
let busy = null; // AbortController while an answer is being written

/** A short name for a source chip (a slide: its lecture and number; a past question; the schedule; ...). */
const chipText = (h) => h.chip;
/** Opens what the AI read: a slide or summary page in the file preview, anything else as its text with a way on. */
function openSource(h) {
  if (h.f) return preview(h.f, null, { page: h.page, text: h.text, ocr: h.ocr, unit: h.unit || 'Slide' });
  const d = dialog(html`<div class="spread"><h2 style="margin:0">${h.title}</h2><button class="btn ghost icon-btn" data-x aria-label="Close">${icon('x')}</button></div>
    <p class="small muted" style="margin:6px 0 0">This is what B15 AI was given.</p><div class="slidetext"><div>${h.text}</div></div>
    ${h.href ? html`<div class="row" style="margin-top:14px"><a class="btn primary" href="${h.href}" data-x>${h.go || 'Open'}</a></div>` : ''}`, { className: 'aidlg' });
  d.addEventListener('click', (e) => { if (e.target.closest('[data-x]')) d.close(); });
}

/** The AI's text as safe HTML: bold, lists, small tables, and [n] turned into slide buttons. */
export function toHTML(text, sources) {
  const cite = (n) => { const h = sources[n - 1]; return h ? `<button type="button" class="cite" data-c="${n}" title="${esc(h.title)}">${esc(chipText(h))}</button>` : ''; };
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

const STARTERS_ALL = ['What are the contents of the carpal tunnel?', 'What did past exams ask about the brachial plexus?', 'Compare osteoarthritis and rheumatoid arthritis', 'What do we have tomorrow?', 'When is the final exam and how is it graded?', 'Quiz me with past questions on fracture healing'];
const STARTERS_LEC = [['Summarise this lecture', 'Summarise this lecture for revision: the main ideas in order, as short bullet points.'], ['High-yield points', 'List the high-yield points of this lecture: the facts most worth memorising for an exam.'], ['Quiz me', 'Quiz me on this lecture with 5 single-best-answer questions (A to D), past exam questions first. Put the answers after all the questions.'], ['What did past exams ask?', 'What did past exams ask from this lecture? Group the questions by topic and give the keyed answers.'], ['Explain it simply', 'Explain the hardest idea in this lecture in simple words, step by step.'], ['Compare and contrast', 'Which things in this lecture are easy to confuse? Compare them in a small table.']];

/** The class service is a chain of AI services; this names the one that answered. */
const VIA = { openrouter: 'OpenRouter', gemini: 'Google Gemini', groq: 'Groq', cerebras: 'Cerebras', mistral: 'Mistral', nvidia: 'NVIDIA', extra: 'the extra AI service', cf: 'the backup AI (Cloudflare)' };
export async function render(el, params = [], ctx = {}) {
  const compact = !!ctx.compact;
  const bid = D.currentBlockId(); const short = D.blockMeta().short;
  if (chat.bid !== bid) { chat.bid = bid; chat.scope = null; chat.msgs = []; chat.id = null; }
  const decks = await S.decks(bid).catch(() => []);
  const lectures = decks.filter((d) => d.pages.some((p) => p.length > 25)).sort((a, b) => (a.lec || 'zz').localeCompare(b.lec || 'zz', 'en', { numeric: true }) || a.title.localeCompare(b.title));
  const keyPage = params[0] === 'key';
  if (params[0] && !keyPage) { const want = decks.find((d) => d.lec === params[0] && d.f.order.startsWith('16')) || decks.find((d) => d.lec === params[0]); if (want && chat.scope !== want.i) { chat.scope = want.i; chat.msgs = []; chat.id = null; } }
  const ready = AI.available(); const own = AI.own(); const mine = K.saved(); const classOn = !!AI.relay();

  mount(el, html`${compact ? '' : html`<header class="phead"><h1>B15 AI</h1><p class="muted">Ask about ${short} in your own words: the lectures, what past exams asked, the summaries, the schedule, the exams, anything on this site. The answer is written from what the site holds, and each point shows where it came from so you can check it. Your chats are kept on this device. You can also ask from any page with <b>Ask AI</b> in the bar.</p></header>`}
    <div class="ailayout ${compact ? 'compact' : ''}"><aside class="aihist" id="aihist" ${compact ? 'hidden' : ''}></aside><div class="aimain">
    ${ready ? '' : html`<div class="note info"><b>The class’s B15 AI is not switched on yet.</b> It is being set up. Until then you can use B15 AI free with your own OpenRouter account: press <b>Connect OpenRouter</b> below. <a href="#/search">Search</a> already looks inside every slide.</div>`}
    <div class="aibar"><label class="field" style="margin:0;flex:1 1 280px"><span class="small muted">Look in</span><select id="aiscope" aria-label="What to read"><option value="">Everything on the site</option>${lectures.map((d) => html`<option value="${d.i}" ${chat.scope === d.i ? 'selected' : ''}>${d.lec ? d.lec + ' · ' : ''}${d.title}</option>`)}</select></label>
      <button class="btn" id="ainew" ${chat.msgs.length ? '' : 'hidden'}>${icon('refresh')} New chat</button></div>
    <div id="aithread" class="aithread" aria-live="polite"></div>
    <form class="aicomp" id="aiform" autocomplete="off"><textarea id="aiq" rows="1" maxlength="2000" placeholder="Ask anything about ${short}…" aria-label="Your question" enterkeyhint="send" ${ready ? '' : 'disabled'}></textarea><button class="btn primary" id="aisend" ${ready ? '' : 'disabled'}>${icon('up')}<span>Ask</span></button></form>
    <p class="small muted aifoot"><span id="aileft"></span> AI can make mistakes. Tap a source to see what it used.${compact ? html` <a href="#/ai">Open the full page</a>` : ''}</p>
    </div></div>
    <details class="aihow small" id="aikey" ${keyPage || (!classOn && !mine) ? 'open' : ''} ${compact ? 'hidden' : ''}><summary>Use your own AI account (optional)</summary>
      <p>With your own OpenRouter account, or your own key for Google Gemini, OpenAI (ChatGPT) or Anthropic (Claude), B15 AI can ask that service directly from this device. You choose the model, so you can pick a stronger one for more exact answers, and your questions do not count against the class’s daily limit. Everything else stays the same: the answer is still written from this site’s material, with the sources shown.</p>
      <p>A ChatGPT Plus, Claude Pro or Gemini app subscription cannot be linked to a website; those companies only allow it in their own apps. What works is an <b>API key</b> from the company’s developer page. OpenRouter and Gemini are free to start. OpenAI and Anthropic keys are paid by use, on your own account.</p>
      <form id="keyform" class="aikeyform" autocomplete="off">
        <label class="field"><span>AI service</span><select id="kp">${Object.entries(K.PROVIDERS).map(([id, p]) => html`<option value="${id}" ${(mine?.p || 'openrouter') === id ? 'selected' : ''}>${p.name}</option>`)}</select></label>
        <p class="small muted" id="khint" style="margin:0"></p>
        <div class="korow" id="korow" hidden><button type="button" class="btn primary" id="kconnect">${icon('spark')} Connect OpenRouter</button><p class="small muted" style="margin:0">Opens openrouter.ai. Log in or make a free account there, press Authorize, and you come back here ready to ask. Nothing to copy. If you would rather paste a key, use the box below.</p></div>
        <label class="field"><span>Your key</span><input id="kk" type="password" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="${mine ? `Saved (ends in ${mine.tail}). Paste a new one to replace it` : 'Paste your key here'}"></label>
        <div class="row"><button type="button" class="btn" id="kcheck">Check the key</button><span class="small muted" id="kstate" role="status"></span></div>
        <label class="field"><span>Model</span><input id="km" list="kmodels" autocomplete="off" autocapitalize="none" spellcheck="false" value="${mine?.m || ''}" placeholder="Check the key to see your models"><datalist id="kmodels"></datalist></label>
        <div class="row"><button class="btn primary" id="ksave">Save and use my key</button>${mine ? html`<button type="button" class="btn" id="ktoggle">${mine.on ? 'Switch my key off' : 'Switch my key on'}</button><button type="button" class="btn danger" id="kdel">Remove my key</button>` : ''}</div>
      </form>
      <p>Your key is kept on this device only. It is not saved to your account, not in a backup file, and it is sent to nobody except the company it belongs to. Logging out removes it from this device (a key made by Connect OpenRouter stays listed at openrouter.ai/keys until you delete it there). Anyone who can open this device while you are logged in could use it, so set a spending limit on that account, and remove the key on a shared device.</p></details>
    <details class="aihow small" ${compact ? 'hidden' : ''}><summary>How it works, and your privacy</summary>
      <p>When you ask, this device picks the pieces of the site that match your question: slides, past exam questions with their answers, study notes, summary pages and, when you ask about them, the schedule, exams and news (or the whole lecture you chose). It sends their text with your question to the AI. The AI is told to answer only from those pieces, to keep the lecture slides first, and to say so when they do not cover the question.</p>
      <p>What is sent: your question, the earlier questions and answers of this chat, the text of those pieces, and (for the class service) the id of your access code so your daily questions can be counted. Your name, badge number, password, progress, answers and your own notes are not sent. Your chats are saved on this device only (the last 40), not in your account; delete one with its ✕, or all of them in the list.</p>
      <p>The class service passes your question to one AI service, whichever has free room at that moment: OpenRouter, Google Gemini, Groq, Cerebras, Mistral, NVIDIA or Cloudflare Workers AI. The answer says which one it was. Free AI services may keep what is sent or use it to improve their products, so do not type personal details. The site owner cannot read your questions. With your own key, the question goes from this device straight to the company you chose, under your own account and its terms. OpenRouter passes it on to the company that runs the model you picked; some of its free models may keep or learn from what is sent, so do not type personal details.</p></details>`);

  const thread = $('#aithread', el); const ta = $('#aiq', el); const sendBtn = $('#aisend', el);
  const showLeft = () => { $('#aileft', el).textContent = own ? `Using your own ${K.PROVIDERS[mine.p].short} key (${mine.m}).` : chat.left == null ? '' : `${chat.left} question${chat.left === 1 ? '' : 's'} left today.`; };
  const scopeDeck = () => decks.find((d) => d.i === chat.scope) || null;

  const msgHTML = (m, i) => {
    if (m.r === 'u') return html`<div class="aim u"><div class="aibub">${m.t}</div></div>`;
    const src = m.src || [];
    return html`<div class="aim a" data-i="${i}"><div class="aibub">
      ${m.t ? raw(`<div class="aitext">${toHTML(m.t, src)}</div>`) : m.err ? '' : html`<p class="muted aiwait"><span class="aidots" aria-hidden="true"><i></i><i></i><i></i></span> ${m.wait || 'Thinking…'}</p>`}
      ${m.err ? html`<div class="note ${m.code === 'limit' || m.code === 'class-limit' ? 'info' : 'bad'} small">${m.err}</div>` : ''}
      ${m.note ? html`<div class="note warn small">${m.note}</div>` : ''}
      ${m.done && src.length ? html`<details class="aisrc small"><summary>It read ${tally(src)}${!m.own && VIA[m.via] ? ` · answered by ${VIA[m.via]}` : m.own && K.PROVIDERS[m.via] ? ` · answered by your ${K.PROVIDERS[m.via].short} ${m.via === 'openrouter' ? 'account' : 'key'}${m.via === 'openrouter' && m.model ? ` (${m.model})` : ''}` : ''}</summary><div class="aichips">${src.map((h, k) => html`<button type="button" class="cite" data-c="${k + 1}" title="${h.title}">${chipText(h)}</button>`)}</div>${m.cut ? html`<p class="muted" style="margin:8px 0 0">${m.via === 'cf' ? 'The backup AI reads less at a time' : 'There was more than fits in one question'}: ${m.cut} more piece${m.cut === 1 ? ' was' : 's were'} left out of this answer.</p>` : ''}</details>` : ''}
      ${m.done && !src.length && !m.err ? html`<p class="small muted" style="margin:8px 0 0">Nothing on the site matched this question, so nothing here comes from the site’s material.</p>` : ''}
      ${m.done && m.t ? html`<div class="aiacts"><button type="button" class="btn ghost sm" data-copy="${i}">${icon('copy')} Copy</button></div>` : ''}
    </div></div>`;
  };
  const ago = (t) => { const d = Math.round((Date.now() - t) / 86400000); return d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : d < 7 ? `${d} days ago` : new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); };
  function drawHist() {
    const box = $('#aihist', el); if (!box || compact) return; const list = saved(bid);
    mount(box, html`<button class="btn primary" data-newchat style="width:100%">${icon('plus')} New chat</button>
      <h3 class="small muted" style="margin:16px 4px 6px">Your chats</h3>
      ${list.length ? html`<div class="aihl">${list.map((c) => html`<div class="aihi ${c.id === chat.id ? 'on' : ''}"><button type="button" data-chat="${c.id}"><b>${c.title}</b><small>${c.lec ? c.lec + ' · ' : ''}${ago(c.at)}</small></button><button type="button" class="aihx" data-delchat="${c.id}" aria-label="Delete this chat">${icon('x')}</button></div>`)}</div>
        <button class="btn ghost sm" data-clearchats style="margin-top:8px">Delete all</button>` : html`<p class="small muted" style="margin:0 4px">Your questions and answers are kept here, on this device.</p>`}`);
  }
  function draw({ stick = true } = {}) {
    drawHist();
    const d = scopeDeck();
    if (!chat.msgs.length) {
      mount(thread, html`<div class="aiempty"><h3>${d ? `Ask about ${d.lec ? d.lec + ' · ' : ''}${d.title}` : 'What do you want to understand?'}</h3>
        <p class="muted small">${d ? `B15 AI will read all ${d.pages.filter((p) => p.length > 24).length} slides of this ${d.lec ? 'lecture, with its past exam questions and study notes' : 'file'}.` : `B15 AI looks through ${decks.reduce((a, x) => a + x.pages.length, 0).toLocaleString('en-GB')} slides, the past exam questions, the notes and summaries, the schedule, the exams and the news, and reads what matches. Pick a lecture above to have it read that whole lecture.`}</p>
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
    const asked = { r: 'u', t: q }; const ans = { r: 'a', t: '', src: [], wait: 'Looking through the site…' };
    chat.msgs.push(asked, ans); const i = chat.msgs.length - 1;
    ta.value = ''; grow(); draw();
    busy = new AbortController(); sendBtn.querySelector('span').textContent = 'Stop'; sendBtn.classList.add('stop');
    try {
      const r = await AI.ask({ question: q, hist, scope: chat.scope, signal: busy.signal,
        onSources: (s) => { ans.src = s; ans.wait = s.length ? `Reading ${tally(s)}…` : 'Thinking…'; paint(ans, i); },
        onText: (t) => { ans.t = t; paint(ans, i); } });
      ans.t = r.text; ans.src = r.sources; ans.via = r.via; ans.own = !!r.own; ans.model = r.model || ''; ans.cut = r.cut; ans.note = r.note; if (r.left != null) chat.left = r.left;
    } catch (e) {
      if (e.name === 'AbortError') ans.note = ans.t ? 'Stopped.' : ''; else { ans.err = e.message; ans.code = e.code; }
      if (!ans.t && e.name === 'AbortError') { chat.msgs.splice(i - 1, 2); ta.value = q; grow(); }
    }
    ans.done = true; busy = null; sendBtn.querySelector('span').textContent = 'Ask'; sendBtn.classList.remove('stop');
    keep(bid, decks);
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (el.isConnected) { draw({ stick: false }); showLeft(); thread.querySelector(`.aim.a[data-i="${i}"]`)?.scrollIntoView({ block: 'nearest' }); }
  }
  const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(180, ta.scrollHeight + 2) + 'px'; };
  ta.addEventListener('input', grow);
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !matchMedia('(pointer: coarse)').matches) { e.preventDefault(); $('#aiform', el).requestSubmit(); } });
  $('#aiform', el).addEventListener('submit', (e) => { e.preventDefault(); if (busy) return busy.abort(); send(ta.value); });
  $('#aiscope', el).addEventListener('change', (e) => { if (busy) busy.abort(); chat.scope = e.target.value === '' ? null : +e.target.value; chat.msgs = []; chat.id = null; draw(); history.replaceState(null, '', '#/ai' + (scopeDeck()?.lec ? '/' + encodeURIComponent(scopeDeck().lec) : '')); });
  // ---- the student's own key
  const again = () => { if (busy) busy.abort(); history.replaceState(null, '', '#/ai'); window.dispatchEvent(new HashChangeEvent('hashchange')); };
  const kp = $('#kp', el); const kk = $('#kk', el); const km = $('#km', el); const kstate = $('#kstate', el);
  const hint = () => { const p = K.PROVIDERS[kp.value]; $('#khint', el).textContent = `${p.hint} Get a key at ${p.page}.`; $('#korow', el).hidden = !p.connect; };
  $('#kconnect', el).addEventListener('click', async (e) => { e.currentTarget.disabled = true; kstate.textContent = 'Opening OpenRouter…'; try { await K.connectOpenRouter(); } catch { e.currentTarget.disabled = false; kstate.textContent = 'OpenRouter could not be opened. Paste a key instead.'; } });
  hint();
  kp.addEventListener('change', () => { hint(); kk.value = ''; km.value = mine?.p === kp.value ? mine.m : ''; mount($('#kmodels', el), ''); kstate.textContent = ''; kk.placeholder = mine?.p === kp.value ? `Saved (ends in ${mine.tail}). Paste a new one to replace it` : 'Paste your key here'; });
  let models = [];
  async function check() {
    kstate.textContent = 'Checking…';
    try {
      const list = await K.models(kp.value, kk.value);
      mount($('#kmodels', el), html`${list.map((m) => html`<option value="${m.id}">${m.name}</option>`)}`); models = list;
      const def = K.PROVIDERS[kp.value].model;
      if (!km.value || !list.some((m) => m.id === km.value)) km.value = ((kp.value === 'openrouter' ? list[0] : null) || list.find((m) => m.id === def) || list[0] || { id: def }).id;
      kstate.textContent = (list.length ? `The key works. ${list.length} model${list.length === 1 ? '' : 's'} to choose from.` : 'The key works, but no model was listed. Type the model name.') + (list.note ? ` ${list.note}` : '');
      return true;
    } catch (e) { kstate.textContent = e.message; return false; }
  }
  $('#kcheck', el).addEventListener('click', check);
  $('#keyform', el).addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!kk.value.trim() && !(mine && mine.p === kp.value)) { kstate.textContent = 'Paste your key first.'; kk.focus(); return; }
    if (kk.value.trim() || !km.value.trim()) { if (!(await check())) return; }
    if (!km.value.trim()) { kstate.textContent = 'Choose a model.'; km.focus(); return; }
    try { K.save({ p: kp.value, k: kk.value, m: km.value, ctx: models.find((m) => m.id === km.value.trim())?.ctx, ...(models.length ? { list: models } : {}) }); } catch (err) { kstate.textContent = err.message; return; }
    kk.value = ''; toast('Saved. B15 AI now uses your own key.'); chat.left = null; again();
  });
  $('#ktoggle', el)?.addEventListener('click', () => { K.setOn(!mine.on); toast(mine.on ? 'Your key is off. B15 AI uses the class service.' : 'Your key is on.'); chat.left = null; again(); });
  $('#kdel', el)?.addEventListener('click', () => { K.forget(); toast('Your key was removed from this device.'); chat.left = null; again(); });
  const fresh = () => { if (busy) busy.abort(); chat.msgs = []; chat.id = null; draw(); ta.focus(); };
  $('#ainew', el).addEventListener('click', fresh);
  on(el, 'click', '[data-newchat]', fresh);
  on(el, 'click', '[data-chat]', (e, t) => { const c = saved(bid).find((x) => x.id === t.dataset.chat); if (!c) return; if (busy) busy.abort(); chat.id = c.id; chat.msgs = c.msgs.map((m) => ({ ...m })); const dk = c.lec ? decks.find((x) => x.lec === c.lec && x.f.order.startsWith('16')) || decks.find((x) => x.lec === c.lec) : null; chat.scope = dk ? dk.i : null; $('#aiscope', el).value = chat.scope == null ? '' : String(chat.scope); draw(); });
  on(el, 'click', '[data-delchat]', (e, t) => { store.set(`aichat:${bid}`, saved(bid).filter((c) => c.id !== t.dataset.delchat)); if (chat.id === t.dataset.delchat) chat.id = null; drawHist(); });
  on(el, 'click', '[data-clearchats]', async () => { if (await confirmBox('Delete all your saved chats?', 'They are removed from this device. This cannot be undone.', { ok: 'Delete all', danger: true })) { store.set(`aichat:${bid}`, []); chat.id = null; drawHist(); } });
  on(el, 'click', '[data-start]', (e, t) => { const k = +t.dataset.start; send(scopeDeck() ? STARTERS_LEC[k][1] : STARTERS_ALL[k]); });
  on(el, 'click', '[data-copy]', (e, t) => { const m = chat.msgs[+t.dataset.copy]; if (!m) return; navigator.clipboard?.writeText(m.t.replace(/\s*\[\d+\]/g, '')).then(() => toast('Copied'), () => toast('Could not copy')); });
  on(el, 'click', '.cite', (e, t) => { const m = chat.msgs[+t.closest('.aim')?.dataset.i]; const h = m?.src?.[+t.dataset.c - 1]; if (h) openSource(h); });
  draw({ stick: false }); showLeft();
  // "Explain it simply" from a lecture note: #/ai/<lecture>/<question> asks at once
  if (params[1] && ready && !keyPage) { let q = ''; try { q = decodeURIComponent(params[1]); } catch { q = ''; } if (q && !chat.msgs.some((m) => m.r === 'u' && m.t === q)) send(q.slice(0, 2000)); }
  if (ready && chat.left == null) AI.left().then((r) => { if (r && el.isConnected) { chat.left = r.left; showLeft(); } });
  return () => { if (busy) busy.abort(); };
}
