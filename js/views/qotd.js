// Question of the day: one past-paper question a day, the same for the whole batch, with a streak.
import * as store from '../store.js';
import { html, mount, icon, on, localISO, rich } from '../ui.js';
import { block, questions, flagPills, qFoot, reportMistake } from './common.js';

const hash = (s) => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
/** Today's question: picked from the date, so every student gets the same one. Most examined questions first. */
export async function todays(day = localISO()) {
  const qs = (await questions()).filter((q) => !q.short && q.lec !== 'APP' && q.ch?.length);
  const pool = [...qs].sort((a, b) => b.n - a.n || (a.id < b.id ? -1 : 1)).slice(0, Math.max(60, Math.round(qs.length * 0.6)));
  return pool[hash('qotd:' + day) % pool.length];
}
export function streak(bid) {
  const m = store.getMap('qotd', bid); let n = 0; const d = new Date();
  if (!m[localISO(d)]) d.setDate(d.getDate() - 1);
  while (m[localISO(d)]) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
/** The card on Home. */
export async function card(bid) {
  const q = await todays(); if (!q) return '';
  const done = store.getMap('qotd', bid)[localISO()]; const s = streak(bid);
  return html`<a class="card qotd-card" href="#/qotd"><span class="pill test">${icon('bolt')} Question of the day</span>${s ? html` <span class="pill ok">${s} day${s > 1 ? 's' : ''} in a row</span>` : ''}
    <p style="margin:8px 0 0">${String(q.stem).slice(0, 150)}${q.stem.length > 150 ? '…' : ''}</p><span class="small muted">${done ? (done.ok ? 'Answered right today ✓' : 'Answered today. Tap to see why.') : 'Tap to answer'}</span></a>`;
}
export async function render(el) {
  const b = await block(); const bid = b.block.id; const today = localISO();
  const q = await todays(); if (!q) { mount(el, html`<h1>Question of the day</h1><p class="muted">No questions yet.</p>`); return; }
  const key = q.key[0];
  const draw = () => {
    const done = store.getMap('qotd', bid)[today]; const s = streak(bid);
    mount(el, html`<div class="phead"><h1>Question of the day</h1><p class="muted">One past-paper question a day, the same one for the whole batch. Answer it every day to keep your streak.</p></div>
      <div class="grid stats section"><div class="card stat"><b>${s}</b><span>day${s === 1 ? '' : 's'} in a row</span></div><div class="card stat"><b>${Object.values(store.getMap('qotd', bid)).filter((x) => x.ok).length}</b><span>answered right so far</span></div></div>
      <article class="card section"><div class="meta"><span class="pill block">${q.lec}</span>${flagPills(q)}</div><p class="muted small" style="margin:0 0 6px">${q.lecture}</p>
        <div class="q">${q.stem}</div>
        <div class="opts">${q.ch.map(([l, t]) => html`<button class="opt ${done ? (l === key ? 'right' : done.a === l ? 'wrong' : '') : ''}" data-a="${l}" ${done ? 'disabled' : ''}><span class="l">${l}</span><span class="t">${t}</span></button>`)}</div>
        ${done ? html`<div class="why note ${done.ok ? 'ok' : 'bad'}"><b>${done.ok ? 'Correct.' : `Answer: ${key}.`}</b> ${rich(q.why || '')}<div class="muted small" style="margin-top:6px">${q.papers.join(' · ')}</div></div>${qFoot(q)}` : ''}
      </article>`);
  };
  draw();
  on(el, 'click', '[data-a]', (e, t) => {
    if (store.getMap('qotd', bid)[today]) return; const ok = t.dataset.a === key;
    store.setIn('qotd', bid, today, { a: t.dataset.a, ok, q: q.id }); import('../batch.js').then((m) => m.sendAnswer(bid, q.id, ok)).catch(() => {}); store.recordAnswer(bid, q.id, ok); store.logAnswer(bid, { q: q.id, ok, conf: null, neg: store.isNegative(q.stem), chg: false, secs: 0, lec: q.lec });
    draw();
  });
  on(el, 'click', '[data-report]', () => reportMistake(q));
}
