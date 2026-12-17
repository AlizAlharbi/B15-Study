// A student's own AI key (optional). With it, B15 AI asks Google Gemini, OpenAI (ChatGPT) or Anthropic (Claude)
// directly from this device, under the student's own account with that company, instead of the class's shared service.
//
// The key is kept on this device only, outside the "b15:" keys: it is not synced to the account, not in a backup
// file, and it is sent to nobody but the company it belongs to. Logging out or wiping the device removes it.
// A ChatGPT Plus, Claude Pro or Gemini app subscription cannot be linked to a website: those companies only let
// their own apps use it. What works here is an API key, which each of them gives out on its developer page.

const SLOT = 'b15dev:aikey';
export const PROVIDERS = {
  gemini: { name: 'Google Gemini', short: 'Gemini', page: 'aistudio.google.com/apikey', model: 'gemini-3.8-flash', hint: 'Free to make with a Google account. Flash models are free within Google’s daily limits; Pro models are more exact and may need billing.' },
  openai: { name: 'OpenAI (ChatGPT)', short: 'ChatGPT', page: 'platform.openai.com/api-keys', model: '', hint: 'Paid by use, apart from a ChatGPT Plus subscription. Set a monthly spending limit on your OpenAI account.' },
  claude: { name: 'Anthropic (Claude)', short: 'Claude', page: 'platform.claude.com/settings/keys', model: 'claude-opus-5-5', hint: 'Paid by use, apart from a Claude Pro subscription. Set a spending limit on your Anthropic account.' },
};

function read() { try { const j = JSON.parse(localStorage.getItem(SLOT) || 'null'); return j && PROVIDERS[j.p] && typeof j.k === 'string' && j.k ? j : null; } catch { return null; } }
/** What is saved, without the key itself: { p, m, on, tail } or null. */
export function saved() { const j = read(); return j ? { p: j.p, m: j.m || '', on: j.on !== false, tail: j.k.slice(-4) } : null; }
export const active = () => { const j = read(); return !!j && j.on !== false && !!j.m; };
export function save({ p, k, m }) { const old = read(); const key = (k || '').trim() || (old && old.p === p ? old.k : ''); if (!PROVIDERS[p] || !key) throw new KeyError('key-bad'); localStorage.setItem(SLOT, JSON.stringify({ p, k: key, m: String(m || '').trim(), on: true })); window.dispatchEvent(new CustomEvent('b15:aikey')); }
export function setOn(on) { const j = read(); if (!j) return; j.on = !!on; localStorage.setItem(SLOT, JSON.stringify(j)); window.dispatchEvent(new CustomEvent('b15:aikey')); }
export function forget() { try { localStorage.removeItem(SLOT); } catch { /* nothing saved */ } window.dispatchEvent(new CustomEvent('b15:aikey')); }

const WHY = {
  'key-bad': 'That key was refused. Check that you copied all of it, and that it is a key for this company.',
  'key-limit': 'Your own AI account has hit its limit or has no credit left. Check the usage page of that account, or switch your key off to use the class service.',
  'key-model': 'That model name was refused for your key. Pick another model from the list.',
  'key-big': 'That was too much text for this model. Pick one lecture, or ask a shorter question.',
  'key-fail': 'Your AI service did not answer. Try again in a moment.',
  'key-refused': 'The AI service declined to answer this one. Try wording it differently.',
  offline: 'No internet. B15 AI needs a connection; Search works without one.',
};
export class KeyError extends Error { constructor(code, detail) { super(WHY[code] || WHY['key-fail']); this.code = code; this.detail = detail || ''; } }
const fromStatus = (s, body = '') => new KeyError(s === 401 || s === 403 ? 'key-bad' : s === 429 || s === 402 ? 'key-limit' : s === 404 ? 'key-model' : s === 413 ? 'key-big' : s === 400 && /api.?key|credential|auth/i.test(body) ? 'key-bad' : s === 400 && /model/i.test(body) ? 'key-model' : s === 400 && /too (long|large)|context|token/i.test(body) ? 'key-big' : 'key-fail', String(s));
async function call(url, init) {
  let r;
  try { r = await fetch(url, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', ...init }); }
  catch (e) { if (e.name === 'AbortError') throw e; throw new KeyError(navigator.onLine === false ? 'offline' : 'key-fail'); }
  if (!r.ok) { const t = await r.text().catch(() => ''); throw fromStatus(r.status, t.slice(0, 600)); }
  return r;
}

const G = 'https://generativelanguage.googleapis.com/v1beta';
const O = 'https://api.openai.com/v1';
let sdk = null; // the official Anthropic SDK (vendor/anthropic.min.js), loaded only when a Claude key is used
async function anthropic(k) { sdk ||= await import('../vendor/anthropic.min.js'); return { client: new sdk.default({ apiKey: k, dangerouslyAllowBrowser: true, maxRetries: 1 }), APIError: sdk.APIError }; }
const claudeError = (e, APIError) => { if (e?.name === 'AbortError' || /abort/i.test(e?.name || '')) { const a = new Error('stopped'); a.name = 'AbortError'; return a; } if (e instanceof APIError && e.status) return fromStatus(e.status, String(e.message || '')); return new KeyError(navigator.onLine === false ? 'offline' : 'key-fail'); };

/** The models a key may use, best guess first. Asking for this list is also how a key is checked: it costs nothing. */
export async function models(p, k) {
  k = (k || '').trim() || (read()?.p === p ? read().k : ''); if (!k) throw new KeyError('key-bad');
  if (p === 'gemini') {
    const j = await (await call(`${G}/models?pageSize=200`, { headers: { 'x-goog-api-key': k } })).json();
    return (j.models || []).filter((m) => (m.supportedGenerationMethods || []).includes('generateContent') && !/embed|image|tts|audio|live|aqa|vision|robotics|computer/i.test(m.name)).map((m) => ({ id: m.name.replace(/^models\//, ''), name: m.displayName || '' })).sort((a, b) => b.id.localeCompare(a.id, 'en', { numeric: true }));
  }
  if (p === 'openai') {
    const j = await (await call(`${O}/models`, { headers: { authorization: `Bearer ${k}` } })).json();
    return (j.data || []).filter((m) => /^(gpt-|o\d|chatgpt-)/.test(m.id) && !/audio|realtime|image|tts|transcribe|embedding|search|moderation|instruct|codex|-\d{4}-\d{2}-\d{2}$/.test(m.id)).sort((a, b) => (b.created || 0) - (a.created || 0)).map((m) => ({ id: m.id, name: '' }));
  }
  if (p === 'claude') {
    const { client, APIError } = await anthropic(k); const out = [];
    try { for await (const m of client.models.list({ limit: 100 })) { out.push({ id: m.id, name: m.display_name || '' }); if (out.length >= 100) break; } } catch (e) { throw claudeError(e, APIError); }
    return out;
  }
  throw new KeyError('key-bad');
}

/** Reads a stream of "data: {json}" lines; `take` turns one object into the text it adds. */
async function sse(r, take, signal) {
  const rd = r.body.getReader(); const dec = new TextDecoder(); let buf = '';
  const line = (ln) => { if (!ln.startsWith('data:')) return; const d = ln.slice(5).trim(); if (!d || d === '[DONE]') return; try { take(JSON.parse(d)); } catch { /* a line that is not ours */ } };
  for (;;) {
    if (signal?.aborted) { rd.cancel().catch(() => {}); break; }
    const { done, value } = await rd.read(); if (done) break;
    buf += dec.decode(value, { stream: true });
    let i; while ((i = buf.indexOf('\n')) >= 0) { line(buf.slice(0, i).replace(/\r$/, '')); buf = buf.slice(i + 1); }
  }
  line(buf);
}

/** Asks the student's own AI. turns = earlier [{ r: 'u' | 'a', t }], text = this turn (date, sources, question).
 *  -> { text, stop: '' | 'length' | 'refused', via, model } */
export async function ask({ system, turns = [], text, onText, signal }) {
  const j = read(); if (!j || !j.m) throw new KeyError('key-bad');
  let out = ''; let stop = ''; const add = (s) => { if (s) { out += s; onText?.(out); } };
  if (j.p === 'gemini') {
    const body = JSON.stringify({ system_instruction: { parts: [{ text: system }] }, contents: [...turns.map((t) => ({ role: t.r === 'u' ? 'user' : 'model', parts: [{ text: t.t }] })), { role: 'user', parts: [{ text }] }], generationConfig: { maxOutputTokens: 8192 } });
    const r = await call(`${G}/models/${encodeURIComponent(j.m)}:streamGenerateContent?alt=sse`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': j.k }, body, signal });
    await sse(r, (o) => { const c = o.candidates?.[0]; for (const p of c?.content?.parts || []) if (typeof p.text === 'string' && !p.thought) add(p.text); if (c?.finishReason) stop = /MAX_TOKENS/.test(c.finishReason) ? 'length' : /SAFETY|BLOCK|PROHIBITED|RECITATION/.test(c.finishReason) ? 'refused' : stop; if (o.promptFeedback?.blockReason) stop = 'refused'; }, signal);
  } else if (j.p === 'openai') {
    const msgs = (role) => [{ role, content: system }, ...turns.map((t) => ({ role: t.r === 'u' ? 'user' : 'assistant', content: t.t })), { role: 'user', content: text }];
    const post = (role) => fetch(`${O}/chat/completions`, { method: 'POST', cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', headers: { 'content-type': 'application/json', authorization: `Bearer ${j.k}` }, body: JSON.stringify({ model: j.m, stream: true, messages: msgs(role) }), signal });
    let r;
    try {
      r = await post('developer');
      // older chat models know the instructions only under the name "system"
      if (r.status === 400) { const t = await r.text().catch(() => ''); if (/developer|role/i.test(t)) r = await post('system'); else throw fromStatus(400, t.slice(0, 600)); }
    } catch (e) { if (e.name === 'AbortError' || e instanceof KeyError) throw e; throw new KeyError(navigator.onLine === false ? 'offline' : 'key-fail'); }
    if (!r.ok) throw fromStatus(r.status, (await r.text().catch(() => '')).slice(0, 600));
    await sse(r, (o) => { const c = o.choices?.[0]; add(c?.delta?.content || ''); if (c?.delta?.refusal) stop = 'refused'; if (c?.finish_reason === 'length') stop = 'length'; if (c?.finish_reason === 'content_filter') stop = 'refused'; }, signal);
  } else {
    const { client, APIError } = await anthropic(j.k);
    try {
      // Thinking is left to the model (adaptive). If the model declines for a policy reason, Anthropic may answer
      // with its stand-in model instead ("fallbacks"); a model without that simply answers alone.
      const stream = client.beta.messages.stream({ model: j.m, max_tokens: 16000, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default', system, messages: [...turns.map((t) => ({ role: t.r === 'u' ? 'user' : 'assistant', content: t.t })), { role: 'user', content: text }] }, { signal });
      stream.on('text', (d) => add(d));
      const msg = await stream.finalMessage();
      if (msg.stop_reason === 'refusal') stop = 'refused'; else if (msg.stop_reason === 'max_tokens') stop = 'length';
    } catch (e) { throw claudeError(e, APIError); }
  }
  return { text: out, stop, via: j.p, model: j.m };
}
