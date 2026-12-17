// A student's own AI key (optional). With it, B15 AI asks OpenRouter, Google Gemini, OpenAI (ChatGPT) or Anthropic
// (Claude) directly from this device, under the student's own account with that company, instead of the class's
// shared service. OpenRouter can also be connected with one button (its own sign-in page hands this device a key).
//
// The key is kept on this device only, outside the "b15:" keys: it is not synced to the account, not in a backup
// file, and it is sent to nobody but the company it belongs to. Logging out or wiping the device removes it.
// A ChatGPT Plus, Claude Pro or Gemini app subscription cannot be linked to a website: those companies only let
// their own apps use it. What works here is an API key, which each of them gives out on its developer page.

const SLOT = 'b15dev:aikey';
export const PROVIDERS = {
  openrouter: { name: 'OpenRouter (free models)', short: 'OpenRouter', page: 'openrouter.ai/keys', model: 'openrouter/free', connect: true, hint: 'Free with an OpenRouter account: its free models allow about 50 questions a day (1,000 a day once the account has bought 10 dollars of credit). Its paid models (GPT, Claude, Gemini and others) work too, paid by use.' },
  gemini: { name: 'Google Gemini', short: 'Gemini', page: 'aistudio.google.com/apikey', model: 'gemini-3.8-flash', hint: 'Free to make with a Google account. Flash models are free within Google’s daily limits; Pro models are more exact and may need billing.' },
  openai: { name: 'OpenAI (ChatGPT)', short: 'ChatGPT', page: 'platform.openai.com/api-keys', model: '', hint: 'Paid by use, apart from a ChatGPT Plus subscription. Set a monthly spending limit on your OpenAI account.' },
  claude: { name: 'Anthropic (Claude)', short: 'Claude', page: 'platform.claude.com/settings/keys', model: 'claude-opus-5-5', hint: 'Paid by use, apart from a Claude Pro subscription. Set a spending limit on your Anthropic account.' },
};

function read() { try { const j = JSON.parse(localStorage.getItem(SLOT) || 'null'); return j && PROVIDERS[j.p] && typeof j.k === 'string' && j.k ? j : null; } catch { return null; } }
/** What is saved, without the key itself: { p, m, on, tail } or null. */
export function saved() { const j = read(); return j ? { p: j.p, m: j.m || '', on: j.on !== false, tail: j.k.slice(-4) } : null; }
/** How much text (characters) one question may carry for the saved key: a small free model cannot read as much as a big one. */
export function room() { const j = read(); if (!j || j.p !== 'openrouter') return 120000; if (j.m === 'openrouter/free' || !(j.ctx > 0)) return 48000; return Math.max(8000, Math.min(120000, j.ctx * 3 - 24000)); }
export const active = () => { const j = read(); return !!j && j.on !== false && !!j.m; };
export function save({ p, k, m, ctx, list }) { const old = read(); const key = (k || '').trim() || (old && old.p === p ? old.k : ''); if (!PROVIDERS[p] || !key) throw new KeyError('key-bad'); const model = String(m || '').trim(); const same = old && old.p === p && old.m === model; const c = ctx > 0 ? ctx : same ? old.ctx : 0; const fb = p === 'openrouter' ? (Array.isArray(list) ? spares(list, model) : same ? old.fb || [] : []) : []; localStorage.setItem(SLOT, JSON.stringify({ p, k: key, m: model, on: true, ...(c > 0 ? { ctx: c } : {}), ...(fb.length ? { fb } : {}) })); window.dispatchEvent(new CustomEvent('b15:aikey')); }
export function setOn(on) { const j = read(); if (!j) return; j.on = !!on; localStorage.setItem(SLOT, JSON.stringify(j)); window.dispatchEvent(new CustomEvent('b15:aikey')); }
export function forget() { try { localStorage.removeItem(SLOT); } catch { /* nothing saved */ } window.dispatchEvent(new CustomEvent('b15:aikey')); }

const WHY = {
  'key-bad': 'That key was refused. Check that you copied all of it, and that it is a key for this company.',
  'key-limit': 'Your own AI account has hit its limit or has no credit left. Check the usage page of that account, or switch your key off to use the class service.',
  'key-model': 'That model name was refused for your key. Pick another model from the list.',
  'key-big': 'That was too much text for this model. Pick one lecture, or ask a shorter question.',
  'key-fail': 'Your AI service did not answer. Try again in a moment.',
  'key-refused': 'The AI service declined to answer this one. Try wording it differently.',
  'or-limit': 'OpenRouter’s free limit is used up for now (20 questions a minute, about 50 a day on its free models). Try again later, or choose another free model.',
  'or-credit': 'This model needs credit on your OpenRouter account. Choose a free model (its name ends in “:free”), or add credit at openrouter.ai.',
  'or-policy': 'OpenRouter has no model for this request that your account’s privacy settings allow. On openrouter.ai open Settings, then Privacy, allow the free models there (the model training setting), and try again. Or choose another model.',
  'or-down': 'That OpenRouter model is busy or down right now. Try again, or choose another model.',
  'or-connect': 'OpenRouter could not be connected. Try the button again, or make a key at openrouter.ai/keys and paste it here.',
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

/** OpenRouter's refusals, by its status code and message (the same shape over HTTP and inside a stream). */
const orError = (s, body = '') => new KeyError(s === 401 ? 'key-bad' : s === 402 ? 'or-credit' : s === 429 ? 'or-limit' : /data policy|privacy|no endpoints/i.test(body) ? 'or-policy' : s === 404 || (s === 400 && /model/i.test(body)) ? 'key-model' : s === 413 || (s === 400 && /too (long|large)|context|token/i.test(body)) ? 'key-big' : s === 403 ? 'key-refused' : s === 502 || s === 503 ? 'or-down' : 'key-fail', String(s));
async function orCall(path, init) {
  let r;
  try { r = await fetch(R + path, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', ...init }); }
  catch (e) { if (e.name === 'AbortError') throw e; throw new KeyError(navigator.onLine === false ? 'offline' : 'key-fail'); }
  if (!r.ok) { const t = await r.text().catch(() => ''); throw orError(r.status, t.slice(0, 600)); }
  return r;
}
const R = 'https://openrouter.ai/api/v1';
const G = 'https://generativelanguage.googleapis.com/v1beta';
const O = 'https://api.openai.com/v1';
let sdk = null; // the official Anthropic SDK (vendor/anthropic.min.js), loaded only when a Claude key is used
async function anthropic(k) { sdk ||= await import('../vendor/anthropic.min.js'); return { client: new sdk.default({ apiKey: k, dangerouslyAllowBrowser: true, maxRetries: 1 }), APIError: sdk.APIError }; }
const claudeError = (e, APIError) => { if (e?.name === 'AbortError' || /abort/i.test(e?.name || '')) { const a = new Error('stopped'); a.name = 'AbortError'; return a; } if (e instanceof APIError && e.status) return fromStatus(e.status, String(e.message || '')); return new KeyError(navigator.onLine === false ? 'offline' : 'key-fail'); };

/** The models a key may use, best guess first. Asking for this list is also how a key is checked: it costs nothing. */
export async function models(p, k) {
  k = (k || '').trim() || (read()?.p === p ? read().k : ''); if (!k) throw new KeyError('key-bad');
  if (p === 'openrouter') {
    // the key itself is checked first (the list of models is public and would not notice a wrong key)
    const me = (await (await orCall('/key', { headers: { authorization: `Bearer ${k}` } })).json()).data || {};
    const list = await openRouterModels();
    const f = me.free_model_daily_requests;
    if (f && f.limit > 0) list.note = `Free models: ${Math.max(0, f.remaining ?? f.limit - (f.used || 0))} of ${f.limit} questions left today.`;
    return list;
  }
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

/** OpenRouter's text models: the free ones first (best guess of the strongest first), then the paid ones, newest first. */
// (the list on 17 Dec 2026: the big reasoning models first; models that only call tools, or tiny ones, last)
const FREE_FIRST = [/nemotron-3-ultra/, /glm/, /nemotron-[\d.]+-super/, /gemma-4-31b/, /gemma/, /gpt-oss-120b/, /deepseek/, /qwen/, /llama-3\.3-70b/, /mistral/];
const FREE_LAST = /toolcall|lfm|nano|lightning|flint|coder|-\d(\.\d)?b\b/;
async function openRouterModels() {
  const j = await (await orCall('/models', {})).json();
  const txt = (m) => { const a = m.architecture || {}; const o = a.output_modalities || String(a.modality || 'text->text').split('->')[1]?.split('+') || ['text']; const i = a.input_modalities || ['text']; return o.includes('text') && o.length === 1 && i.includes('text'); };
  const isFree = (m) => /:free$/.test(m.id) || m.id === 'openrouter/free';
  const rank = (m) => { if (m.id === 'openrouter/free') return 40; if ((m.context_length || 0) < 60000 || FREE_LAST.test(m.id)) return 60; const i = FREE_FIRST.findIndex((re) => re.test(m.id)); return i < 0 ? 20 : i; };
  const all = (j.data || []).filter((m) => m && typeof m.id === 'string' && txt(m));
  const free = all.filter(isFree).sort((a, b) => rank(a) - rank(b) || (b.context_length || 0) - (a.context_length || 0) || (b.created || 0) - (a.created || 0));
  const paid = all.filter((m) => !isFree(m)).sort((a, b) => (b.created || 0) - (a.created || 0));
  const k = (n) => (n >= 1000 ? `${Math.round(n / 1000)}k` : String(n || '?'));
  return [...free, ...paid].map((m) => ({ id: m.id, name: `${String(m.name || '').replace(/\s*\(free\)\s*$/i, '')}${isFree(m) ? ' · free' : ''} · reads ${k(m.context_length)} tokens`, ctx: m.context_length || 0, free: isFree(m), good: isFree(m) && rank(m) < 40 }));
}
/** Up to two other good free models, for OpenRouter to fall back on when the chosen free one is busy (never a paid one). */
const spares = (list, id) => (list.find((x) => x.id === id)?.free ? list.filter((x) => x.good && x.id !== id).slice(0, 2).map((x) => x.id) : []);

// ---- "Connect OpenRouter": OpenRouter's own sign-in page hands this device a key (OAuth with PKCE), so nothing is copied or pasted
const PKCE = 'b15dev:orpkce';
const b64u = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
/** Leaves the site for OpenRouter's sign-in page. It comes back to the site's own address with a one-time code. */
export async function connectOpenRouter() {
  const v = b64u(crypto.getRandomValues(new Uint8Array(48))); const st = b64u(crypto.getRandomValues(new Uint8Array(16)));
  const ch = b64u(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v))));
  localStorage.setItem(PKCE, JSON.stringify({ v, s: st, t: Date.now() }));
  const back = location.origin + location.pathname;
  location.assign(`https://openrouter.ai/auth?callback_url=${encodeURIComponent(back)}&code_challenge=${ch}&code_challenge_method=S256&state=${st}`);
}
/** Is this page load the way back from OpenRouter's sign-in page? */
export const returning = () => new URLSearchParams(location.search).has('code');
/** The way back: swaps the one-time code for a key and saves it. The code is taken out of the address at once.
 *  `allow` false only tidies the address (the free code and the lock screen have no AI). -> null | { ok } | { ok: false, why } */
export async function finishConnect({ allow = true } = {}) {
  const q = new URLSearchParams(location.search); const code = q.get('code'); if (!code) return null;
  const state = q.get('state');
  q.delete('code'); q.delete('state'); history.replaceState(null, '', location.pathname + (q.toString() ? `?${q}` : '') + location.hash);
  let st = null; try { st = JSON.parse(localStorage.getItem(PKCE) || 'null'); } catch { /* nothing waiting */ }
  try { localStorage.removeItem(PKCE); } catch { /* nothing waiting */ }
  if (!allow || !st || typeof st.v !== 'string') return null; // not a sign-in this device started
  if (Date.now() - st.t > 15 * 60000 || (state && state !== st.s)) return { ok: false, why: WHY['or-connect'] };
  try {
    const j = await (await orCall('/auth/keys', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, code_verifier: st.v, code_challenge_method: 'S256' }) })).json();
    if (!j || typeof j.key !== 'string' || !j.key) throw new KeyError('or-connect');
    let m = { id: PROVIDERS.openrouter.model, ctx: 0 }; let list = null;
    try { list = await openRouterModels(); m = list.find((x) => x.good) || m; } catch { /* the list is a nicety: the free router works without it */ }
    save({ p: 'openrouter', k: j.key, m: m.id, ctx: m.ctx, list });
    return { ok: true, model: m.id };
  } catch (e) { return { ok: false, why: e instanceof KeyError && e.code !== 'key-fail' && e.code !== 'key-bad' ? e.message : WHY['or-connect'] }; }
}

/** Reads a stream of "data: {json}" lines; `take` turns one object into the text it adds. */
async function sse(r, take, signal) {
  const rd = r.body.getReader(); const dec = new TextDecoder(); let buf = '';
  const line = (ln) => { if (!ln.startsWith('data:')) return; const d = ln.slice(5).trim(); if (!d || d === '[DONE]') return; let o; try { o = JSON.parse(d); } catch { return; /* a line that is not ours */ } take(o); };
  for (;;) {
    if (signal?.aborted) { rd.cancel().catch(() => {}); break; }
    const { done, value } = await rd.read(); if (done) break;
    buf += dec.decode(value, { stream: true });
    let i; while ((i = buf.indexOf('\n')) >= 0) { line(buf.slice(0, i).replace(/\r$/, '')); buf = buf.slice(i + 1); }
  }
  line(buf);
}

/** Some models write their source marks as 【3】 or 【3†L1-L4】: turned into the [3] the site understands. */
export const marks = (s) => (s.includes('【') ? s.replace(/【([^】\n]{1,40})】/g, (m, x) => { const n = x.match(/^\s*(\d{1,3}(?:\s*[,;–-]\s*\d{1,3})*)/); return n ? `[${n[1]}]` : m; }) : s);
/** Asks the student's own AI. turns = earlier [{ r: 'u' | 'a', t }], text = this turn (date, sources, question).
 *  -> { text, stop: '' | 'length' | 'refused', via, model } */
export async function ask({ system, turns = [], text, onText, signal }) {
  const j = read(); if (!j || !j.m) throw new KeyError('key-bad');
  let out = ''; let stop = ''; const add = (s) => { if (s) { out = marks(out + s); onText?.(out); } };
  let model = j.m;
  if (j.p === 'openrouter') {
    const r = await orCall('/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${j.k}` }, body: JSON.stringify({ model: j.m, ...(j.fb?.length ? { models: j.fb } : {}), stream: true, messages: [{ role: 'system', content: system }, ...turns.map((t) => ({ role: t.r === 'u' ? 'user' : 'assistant', content: t.t })), { role: 'user', content: text }] }), signal });
    // a failure after the answer has started arrives inside the stream, as a line with "error"
    await sse(r, (o) => { if (o.error) throw orError(+o.error.code || 0, String(o.error.message || '')); if (typeof o.model === 'string' && o.model) model = o.model; const c = o.choices?.[0]; add(c?.delta?.content || ''); if (c?.finish_reason === 'length') stop = 'length'; if (c?.finish_reason === 'content_filter') stop = 'refused'; }, signal);
  } else if (j.p === 'gemini') {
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
  return { text: out, stop, via: j.p, model };
}
