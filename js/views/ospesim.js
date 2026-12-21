// Station simulator shared by OSPE anatomy and OSPE slides: one station at a time, a countdown per
// station that moves on by itself (like the real exam), typed answers, then self-marking against the key.
import * as D from '../data.js';
import * as store from '../store.js';
import { html, rich, mount, icon, on, fmtTime, $, toast } from '../ui.js';
import { openViewer } from './viewer.js';

/** stations: [{ img: [names], note, src, tag, qs: [{ q, a, why, ch? }] }] */
export function runStations(el, stations, { secs = 120, bid, title = 'OSPE', onDone } = {}) {
  let i = 0; let left = secs; let timer = null; const typed = {}; const t0 = Date.now(); let took = 0; let closeView = null;
  const box = document.createElement('div'); el.replaceChildren(box);
  function show() {
    clearInterval(timer); closeView?.(); closeView = null;
    if (i >= stations.length) { took = Math.round((Date.now() - t0) / 1000); return review(); }
    const s = stations[i]; left = secs;
    mount(box, html`<div class="simbar"><b>Station ${i + 1} <span class="muted">of ${stations.length}</span></b>
        ${secs ? html`<div class="simclock" id="sc"><span class="timer" id="t">${fmtTime(left)}</span><span class="trk"><i style="width:100%"></i></span></div>` : html`<span class="muted small">Untimed</span>`}
        <button class="btn primary sm" data-next>${i === stations.length - 1 ? 'Finish' : 'Next station'} ${icon('right')}</button></div>
      <article class="card sim fade-in">
        ${s.tag ? html`<span class="pill block">${s.tag}</span>` : ''}
        ${s.note ? html`<p style="margin:10px 0 0">${s.note}</p>` : ''}
        ${s.img.length ? html`<div class="simimgs">${s.img.map((im, j) => html`<button class="qimg" data-z="${j}" aria-label="Enlarge picture ${j + 1}"><img data-img="${im}" alt="Station picture ${j + 1}"></button>`)}</div>` : ''}
        ${s.qs.map((q, j) => html`<label class="field" style="margin-top:14px">${q.q}${q.ch ? html`<small>${q.ch.map(([a, t]) => `${a}. ${t}`).join('   ')}</small>` : ''}<input data-ty="${j}" autocomplete="off" autocapitalize="sentences" value="${typed[i + ':' + j] || ''}"></label>`)}
      </article>`);
    D.hydrate(box);
    box.querySelector('input[data-ty]')?.focus({ preventScroll: true });
    if (secs) timer = setInterval(() => {
      left--; const t = $('#t', box); const c = $('#sc', box);
      if (t) { t.textContent = fmtTime(left); c.classList.toggle('low', left <= 20); c.querySelector('i').style.width = (left / secs) * 100 + '%'; }
      if (left <= 0) { save(); toast('Time — next station'); i++; show(); }
    }, 1000);
  }
  function save() { box.querySelectorAll('input[data-ty]').forEach((inp) => { typed[i + ':' + inp.dataset.ty] = inp.value; }); }
  function review() {
    clearInterval(timer);
    const total = stations.reduce((a, s) => a + s.qs.length, 0); const res = {};
    mount(box, html`<h1>Mark yourself</h1><p class="muted">Compare with the key. Be strict: in the real exam a wrong structure name or side is wrong.</p>
      <div class="stack">${stations.map((s, si) => html`<article class="card"><div class="spread"><b>Station ${si + 1}${s.tag ? ` · ${s.tag}` : ''}</b><span class="muted small">${s.src || ''}</span></div>
        ${s.img.length ? html`<div class="simimgs small">${s.img.map((im) => html`<img data-img="${im}" alt="">`)}</div>` : ''}
        ${s.qs.map((q, j) => html`<div style="padding:12px 0;border-top:1px solid var(--line)"><p style="margin:0">${q.q}</p><p style="margin:4px 0" class="small">You wrote: <b>${typed[si + ':' + j] || '—'}</b></p><div class="note ok small"><b>${q.a}</b>${q.why ? html`<br>${rich(q.why)}` : ''}</div>
          <div class="row" style="margin-top:8px"><button class="btn sm" data-sm="${si}:${j}:1">${icon('check')} Right</button><button class="btn sm" data-sm="${si}:${j}:0">${icon('x')} Wrong</button></div></div>`)}</article>`)}</div>
      <div class="card section spread" style="position:sticky;bottom:calc(76px + env(safe-area-inset-bottom));z-index:5"><b id="score">0 / ${total}</b><div class="row"><button class="btn primary" data-save>Save result</button><button class="btn" data-quit>Back</button></div></div>`);
    D.hydrate(box);
    on(box, 'click', '[data-sm]', (e, t) => { const [si, j, v] = t.dataset.sm.split(':'); res[si + ':' + j] = +v; t.parentElement.querySelectorAll('button').forEach((x) => x.classList.toggle('primary', x === t)); $('#score', box).textContent = `${Object.values(res).filter((x) => x === 1).length} / ${total}`; });
    on(box, 'click', '[data-save]', () => { const r = Object.values(res).filter((x) => x === 1).length; store.addResult(bid, { id: store.uid(), at: Date.now(), title: `${title} · ${stations.length} stations`, mode: 'ospe', n: total, right: r, secs: took, byLec: [] }); toast('Saved to My progress'); onDone?.(); });
    on(box, 'click', '[data-quit]', () => onDone?.());
  }
  on(box, 'click', '[data-next]', () => { save(); i++; show(); });
  on(box, 'click', '[data-z]', (e, t) => { const s = stations[i]; closeView = openViewer(s.img.map((im) => ({ src: () => D.imgURL(im), cap: s.tag || '' })), { start: +t.dataset.z, title: 'Station ' + (i + 1) }); });
  show();
  return () => { clearInterval(timer); closeView?.(); };
}
