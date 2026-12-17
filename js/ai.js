// B15 AI, the part that talks to the relay (relay/worker.js). The site holds no AI key: it sends the question and
// the slides it picked to the relay, which checks the student's account, counts the question and asks the AI.
// What leaves this device: the question, the earlier turns of this chat, the text of the picked slides and the
// id of the student's code (not their name, badge number or password).
import * as D from './data.js';
import * as S from './slides.js';
import { account } from './sync.js';

export const relay = () => { const u = D.site()?.ai?.url; return typeof u === 'string' && /^https:\/\/|^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(u) ? u.replace(/\/+$/, '') : null; };
export const available = () => !!relay() && !!account() && !D.isFree();

const WHY = {
  account: 'Your account could not be checked. Log out and in again, then try once more.',
  limit: 'You have used today’s questions. They come back at midnight.',
  'class-limit': 'The class has used today’s free AI allowance. It comes back at midnight. Search still looks inside every slide.',
  'ai-busy': 'The AI is busy or has run out of its free allowance for now. Try again in a little while.',
  busy: 'The AI could not be reached just now. Try again in a moment.',
  setup: 'B15 AI is not switched on yet.',
  'too-long': 'That is too much text for one question. Pick one lecture, or ask a shorter question.',
  'bad-request': 'That question could not be sent. Shorten it and try again.',
  origin: 'B15 AI only works from the study site itself.',
  offline: 'No internet. B15 AI needs a connection; Search works without one.',
};
export class AiError extends Error { constructor(code, extra) { super(WHY[code] || WHY.busy); this.code = code; Object.assign(this, extra || {}); } }

async function post(path, body, signal) {
  let r;
  try { r = await fetch(relay() + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' }); }
  catch (e) { if (e.name === 'AbortError') throw e; throw new AiError(navigator.onLine === false ? 'offline' : 'busy'); }
  if (!r.ok) { let j = {}; try { j = await r.json(); } catch { /* not ours */ } throw new AiError(j.error || 'busy', j); }
  return r;
}
/** Questions left today, or null when it cannot be asked. */
export async function left() {
  const a = account(); if (!relay() || !a) return null;
  try { return await (await post('/left', { c: a.cid })).json(); } catch { return null; }
}

const label = (h) => `${h.deck.lec ? h.deck.lec + ' ' : ''}${h.deck.title}, slide ${h.page}`;
/** Picks the slides for a question. scope = a deck index (one lecture file) or null (every lecture). */
export async function pick(question, { scope = null, earlier = '' } = {}) {
  if (scope != null) {
    const d = (await S.decks()).find((x) => x.i === scope); if (!d) return [];
    const out = []; let n = 0;
    for (let p = 0; p < d.pages.length; p++) { const t = d.pages[p]; if (t.length < 12) continue; if (n + t.length > 110000) break; n += t.length; out.push({ deck: d, page: p + 1, text: t, ocr: d.ocr.has(p + 1) }); }
    return out;
  }
  // every lecture: the slides most about the question (and about the question before it, for a follow-up)
  const top = await S.rank(question + ' ' + earlier, { limit: 14 });
  // a slide rarely stands alone: add the slide after each of the best three, when it is not there already
  const have = new Set(top.map((h) => h.deck.i + ':' + h.page));
  for (const h of top.slice(0, 3)) {
    const k = h.deck.i + ':' + (h.page + 1); const t = h.deck.pages[h.page];
    if (t && t.length > 25 && !have.has(k)) { have.add(k); top.push({ deck: h.deck, page: h.page + 1, text: t, ocr: h.deck.ocr.has(h.page + 1) }); }
  }
  return top;
}

/** Reads the relay's answer as it arrives. Two formats, named by the x-ai header: Google's and Cloudflare's. */
async function readStream(r, onText, signal) {
  const via = r.headers.get('x-ai') || ''; const rd = r.body.getReader(); const dec = new TextDecoder();
  let buf = ''; let text = ''; let stop = ''; let blocked = false;
  const line = (ln) => {
    if (!ln.startsWith('data:')) return;
    const data = ln.slice(5).trim(); if (!data || data === '[DONE]') return;
    let o; try { o = JSON.parse(data); } catch { return; }
    let add = '';
    if (o.candidates) { // Google
      const c = o.candidates[0] || {};
      for (const p of c.content?.parts || []) if (typeof p.text === 'string' && !p.thought) add += p.text;
      if (c.finishReason) stop = c.finishReason;
    } else if (o.promptFeedback?.blockReason) blocked = true;
    else if (typeof o.response === 'string') add = o.response; // Cloudflare
    else if (o.choices) { add = o.choices[0]?.delta?.content || ''; if (o.choices[0]?.finish_reason) stop = o.choices[0].finish_reason; }
    else if (o.error) stop = 'ERROR';
    if (add) { text += add; onText?.(text); }
  };
  for (;;) {
    if (signal?.aborted) { rd.cancel().catch(() => {}); break; }
    const { done, value } = await rd.read(); if (done) break;
    buf += dec.decode(value, { stream: true });
    let k; while ((k = buf.indexOf('\n')) >= 0) { line(buf.slice(0, k).replace(/\r$/, '')); buf = buf.slice(k + 1); }
  }
  line(buf);
  return { text, via, stop, blocked };
}

/** Asks. hist = earlier turns [{ r: 'u' | 'a', t }]. -> { text, sources, via, left, cut, note }. */
export async function ask({ question, hist = [], scope = null, onText, onSources, signal }) {
  const a = account(); if (!relay() || !a) throw new AiError('setup');
  const lastQ = [...hist].reverse().find((h) => h.r === 'u')?.t || '';
  const sources = await pick(question, { scope, earlier: scope == null ? lastQ : '' });
  onSources?.(sources);
  const body = { c: a.cid, q: question.slice(0, 2000), hist: hist.slice(-8).map((h) => ({ r: h.r, t: h.r === 'a' ? h.t.replace(/\s*\[\d+\]/g, '') : h.t })), src: sources.map((h) => ({ k: label(h), t: h.text, ...(h.ocr ? { p: true } : {}) })) };
  const r = await post('/ask', body, signal);
  const cut = +(r.headers.get('x-ai-cut') || 0) || 0; const lf = r.headers.get('x-ai-left');
  const res = await readStream(r, onText, signal);
  let note = '';
  if (res.blocked || /SAFETY|BLOCK|PROHIBITED/i.test(res.stop)) note = 'The AI service refused to answer this one. Try wording it differently.';
  else if (/MAX_TOKENS|length/i.test(res.stop)) note = 'The answer was cut short because it got too long. Ask for the rest, or ask something narrower.';
  else if (!res.text.trim()) note = 'No answer came back. Try again.';
  return { text: res.text, sources: cut ? sources.slice(0, cut) : sources, via: res.via, left: lf == null ? null : +lf, cut: cut ? sources.length - cut : 0, note, empty: !res.text.trim() };
}
