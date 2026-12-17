// B15 AI, the part that asks. Two ways:
//  - the class service: the relay (relay/worker.js) holds the AI key. The site sends the question and the sources
//    it picked; the relay checks the student's account, counts the question and asks the AI.
//  - the student's own AI key (js/aikey.js): the same question goes straight from this device to that company.
// What leaves this device: the question, the earlier turns of this chat, the text of the picked sources and, for
// the class service, the id of the student's code (not their name, badge number or password).
import * as D from './data.js';
import * as SRC from './aisrc.js';
import * as K from './aikey.js';
import { SYSTEM, prompt } from './aiprompt.js';
import { account } from './sync.js';

export const relay = () => { const u = D.site()?.ai?.url; return typeof u === 'string' && /^https:\/\/|^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(u) ? u.replace(/\/+$/, '') : null; };
/** Is the student using their own key right now? (never with the free code) */
export const own = () => !D.isFree() && !!account() && K.active();
export const available = () => !!account() && !D.isFree() && (!!relay() || K.active());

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
  const a = account(); if (!relay() || !a || own()) return null;
  try { return await (await post('/left', { c: a.cid })).json(); } catch { return null; }
}

/** Picks the sources for a question. scope = a deck index (one lecture) or null (everything on the site). */
export const pick = (question, o) => SRC.pick(question, o);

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
    else if (o.error) stop = 'error'; // OpenRouter reports a failure after the start inside the stream
    else if (o.choices) { add = o.choices[0]?.delta?.content || ''; if (o.choices[0]?.finish_reason && stop !== 'error') stop = o.choices[0].finish_reason; }
    else if (o.error) stop = 'ERROR';
    if (add) { text = K.marks(text + add); onText?.(text); }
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

/** Asks. hist = earlier turns [{ r: 'u' | 'a', t }]. -> { text, sources, via, left, cut, note, model }. */
export async function ask({ question, hist = [], scope = null, onText, onSources, signal }) {
  const a = account(); const mine = own();
  if (!a || (!mine && !relay())) throw new AiError('setup');
  const lastQ = [...hist].reverse().find((h) => h.r === 'u')?.t || '';
  const sources = await pick(question, { scope, earlier: scope == null ? lastQ : '' });
  onSources?.(sources);
  const q = question.slice(0, 2000);
  const turns = hist.slice(-8).map((h) => ({ r: h.r, t: h.r === 'a' ? h.t.replace(/\s*\[\d+\]/g, '') : h.t }));
  const src = sources.map((h) => ({ k: h.k, t: h.text, ...(h.ocr ? { p: true } : {}) }));
  if (mine) {
    while (turns.length && turns[0].r !== 'u') turns.shift();
    const p = prompt(src, q, K.room());
    const res = await K.ask({ system: SYSTEM, turns, text: p.text, onText, signal });
    const note = res.stop === 'refused' ? 'The AI service declined to answer this one. Try wording it differently.' : res.stop === 'length' ? 'The answer was cut short because it got too long. Ask for the rest, or ask something narrower.' : !res.text.trim() ? 'No answer came back. Try again.' : '';
    return { text: res.text, sources: sources.slice(0, p.n), via: res.via, own: true, model: res.model, left: null, cut: sources.length - p.n, note, empty: !res.text.trim() };
  }
  const r = await post('/ask', { c: a.cid, q, hist: turns, src }, signal);
  const cut = +(r.headers.get('x-ai-cut') || 0) || 0; const lf = r.headers.get('x-ai-left');
  const res = await readStream(r, onText, signal);
  let note = '';
  if (res.blocked || /SAFETY|BLOCK|PROHIBITED/i.test(res.stop)) note = 'The AI service refused to answer this one. Try wording it differently.';
  else if (/MAX_TOKENS|length/i.test(res.stop)) note = 'The answer was cut short because it got too long. Ask for the rest, or ask something narrower.';
  else if (res.stop === 'error') note = res.text.trim() ? 'The AI service stopped before it finished. Ask again for the rest.' : 'The AI service could not answer just now. Try again in a moment.';
  else if (!res.text.trim()) note = 'No answer came back. Try again.';
  return { text: res.text, sources: cut ? sources.slice(0, cut) : sources, via: res.via, left: lf == null ? null : +lf, cut: cut ? sources.length - cut : 0, note, empty: !res.text.trim() };
}
