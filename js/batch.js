// "How the batch did": every student's FIRST answer to a question is counted, anonymously, in the database, so each
// question can show what share of the batch got it right. Nothing about the student is sent: only "one more answer
// to question X, right or wrong". Counts live in 16 documents bs/<0-f>, by the first hex digit of the question's key.
// The question's key is a hash of its number (kxxxxxxxxxxxx), so field names are always simple.
import * as store from './store.js';
import * as X from './access.js';
import { dbConf } from './sync.js';
import { html } from './ui.js';

const CACHE = 30 * 60000; const MIN = 5; // a share is shown once at least 5 students answered
const keyOf = async (qid) => 'k' + (await X.sha256Hex('bs:' + qid)).slice(0, 12);
const db = () => { const c = dbConf(); return c ? X.database(c) : null; };

/** Count this device's first answer to a question (once per question). Silent when offline or refused. */
export async function sendAnswer(bid, qid, ok) {
  const d = db(); if (!d || store.settings().batchShare === false) return;
  const sent = store.getMap('bsent', bid); if (sent[qid]) return;
  const k = await keyOf(qid);
  const { member } = await import('./net.js'); const m = await member(); if (!m) return;
  try { await d.commit([{ path: `bs/${k[1]}`, set: { m, q: k }, only: ['m', 'q'], inc: { [`${k}.t`]: 1, [`${k}.r`]: ok ? 1 : 0 } }]); store.setIn('bsent', bid, qid, 1); mem = null; } catch { /* offline or not allowed yet: try again next time */ }
}
let mem = null;
/** qid -> { t: answers, r: right }, for the questions of this block. Cached for half an hour. */
export async function batchStats(bid, qids) {
  const d = db(); if (!d) return {};
  let raw = mem || store.get('ui:bstats', null);
  if (!raw || Date.now() - raw.at > CACHE) {
    const docs = await Promise.all([...'0123456789abcdef'].map((h) => d.get(`bs/${h}`).catch(() => null)));
    raw = { at: Date.now(), m: Object.assign({}, ...docs.map((x) => X.fromDoc(x))) }; store.rawPut('ui:bstats', JSON.stringify(raw));
  }
  mem = raw;
  if (!qids) { const { allQuestions } = await import('./views/common.js'); qids = (await allQuestions()).map((q) => q.id); }
  const out = {}; for (const id of qids) { const v = raw.m[await keyOf(id)]; if (v && v.t) out[id] = v; } return out;
}
/** Fills every <span data-bstat="qid"> under root with the batch's share right. */
export async function fillBatch(root, bid) {
  const els = [...root.querySelectorAll('[data-bstat]:not([data-done])')]; if (!els.length) return;
  let st = {}; try { st = await batchStats(bid, els.map((e) => e.dataset.bstat)); } catch { return; }
  for (const e of els) {
    e.dataset.done = '1'; const s = st[e.dataset.bstat];
    e.innerHTML = s && s.t >= MIN ? html`<span class="pill ${s.r / s.t >= 0.7 ? 'ok' : s.r / s.t >= 0.4 ? 'warn' : 'bad'}" title="Share of the batch who got it right at their first try">Batch: ${Math.round((s.r / s.t) * 100)}% right · ${s.t} answers</span>`.s
      : html`<span class="muted small" title="Shown once 5 students have answered it">Batch: not enough answers yet</span>`.s;
  }
}
