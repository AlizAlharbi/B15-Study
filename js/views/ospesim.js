// Station simulator shared by OSPE anatomy, OSPE slides, the OSPE mock day and CRE: one station at a time, a countdown
// per station that moves on by itself (like the real exam), typed answers, then self-marking against the key.
// A test left half way (closed tab, dead battery) is kept on this device and offered again: resumeCard().
import * as D from '../data.js';
import * as store from '../store.js';
import { html, rich, mount, icon, on, fmtTime, $, toast } from '../ui.js';
import { openViewer } from './viewer.js';
import { matchKey, keyLetter, vocabOf } from '../keymatch.js';
import { pinStage } from '../pinstage.js';
import { judge } from '../pinmatch.js';

const KEPT = 'simrun';
const ABOUT = /^Answers from the Batch/; // a note about where the photo comes from, not part of the station: shown last
const KEEP_MS = 3 * 864e5;
/** The unfinished test that started from `page` (ospe, slides, ospeday, cre), or null. */
export function keptRun(page) {
  const r = store.get(KEPT, null);
  return r && r.page === page && Array.isArray(r.stations) && r.stations.length && Date.now() - r.at < KEEP_MS ? r : null;
}
export function resumeCard(page) {
  const r = keptRun(page); if (!r) return '';
  const n = r.stations.length;
  return html`<section class="card simkept"><div><b>${r.marking ? 'You have a test to mark' : 'You have a test half way'}</b><p class="muted small" style="margin:4px 0 0">${r.title} · ${r.marking ? `${n} stations, all answered` : `station ${Math.min(r.i + 1, n)} of ${n}`}</p></div>
    <div class="row"><button class="btn primary" data-simgo>${r.marking ? 'Mark it' : 'Continue'} ${icon('right')}</button><button class="btn ghost" data-simdrop>Discard</button></div></section>`;
}
/** Wires a resumeCard: `go(run)` starts it, `redraw` is called after Discard. */
export function wireResume(el, page, go, redraw) {
  on(el, 'click', '[data-simgo]', () => { const r = keptRun(page); if (r) go(r); });
  on(el, 'click', '[data-simdrop]', () => { store.del(KEPT); redraw(); });
}

/** Answers marked wrong earlier, as stations that hold only those questions. `marks` = the page's marks map. */
export const missedOf = (stations, marks) => stations.map((s) => {
  const js = s.qs.map((q, j) => (marks[`${s.mk[1]}:${j}`] === 0 ? j : -1)).filter((j) => j >= 0);
  return js.length ? { ...s, js, qs: js.map((j) => s.qs[j]) } : null;
}).filter(Boolean);

/**
 * stations: [{ img: [names], note, src, tag, qs: [{ q, a, why, ch?, cap? }], mk?: [map, key], js?: [question numbers] }]
 * A station can hold `pin` instead of pictures: { img, w, h, alt, pts: [{ x, y, t }] } = a lab photo with lettered arrows (OSPE pin
 * drill); a question's `alt` lists every accepted name. `pins` = the same for each picture of a past station (null = plain picture).
 * mk names where each answer's mark goes: map `ospe`/`ospes`, entry `<key>:<question>`.
 */
export function runStations(el, stations, { secs = 120, bid, title = 'OSPE', page = 'ospe', onDone, from = null } = {}) {
  let i = from?.i || 0; let left = from?.left ?? secs; let timer = null; const typed = from?.typed || {}; const res = from?.res || {};
  let used = from?.used || 0; let closeView = null; let leave = false; let shut = false; let stages = [];
  const noStage = () => { stages.forEach((x) => x.destroy()); stages = []; };
  const putPin = (host, pin, small) => { const st = pinStage(host, pin, small ? { tools: false } : {}); st.arrows(pin.pts, { near: !small && !pin.whole, ring: !small }); stages.push(st); };
  const pinsOf = (s) => (s.pin ? [s.pin] : (s.pins || []).filter(Boolean)); const plain = (s) => s.img.map((im, j) => [im, j]).filter(([, j]) => !s.pins?.[j]); // the pictures that have no arrows of their own
  const vocab = vocabOf(stations.flatMap((s) => s.qs.map((q) => q.a)));
  const box = document.createElement('div'); el.replaceChildren(box);
  const keep = (marking = false) => store.set(KEPT, { page, title, secs, stations, i, left, typed, res, used, marking, at: Date.now() });
  const drop = () => store.del(KEPT);

  function show(fresh = true) {
    clearInterval(timer); closeView?.(); closeView = null; noStage();
    if (i >= stations.length) return review();
    const s = stations[i]; if (fresh) left = secs; keep();
    mount(box, html`<div class="simbar"><button class="btn ghost icon-btn" data-leave aria-label="Leave this test" title="Leave (it is kept)">${icon('x')}</button><b>Station ${i + 1} <span class="muted">of ${stations.length}</span></b>
        ${secs ? html`<div class="simclock" id="sc"><span class="timer" id="t" role="timer">${fmtTime(left)}</span><span class="trk"><i style="width:${(left / secs) * 100}%"></i></span></div>` : html`<span class="muted small simclock">Untimed</span>`}
        <span class="row simnav">${!secs && i ? html`<button class="btn sm" data-prev>${icon('left')} Back</button>` : ''}<button class="btn primary sm" data-next>${i === stations.length - 1 ? 'Finish' : 'Next'} ${icon('right')}</button></span></div>
      <article class="card sim fade-in">
        ${s.tag ? html`<span class="pill block">${s.tag}</span>` : ''}
        ${s.note && !ABOUT.test(s.note) ? html`<p style="margin:10px 0 0">${s.note}</p>` : ''}
        ${pinsOf(s).map(() => html`<div class="simpin"></div>`)}${plain(s).length ? html`<div class="simimgs">${plain(s).map(([im, j]) => html`<button class="qimg" data-z="${j}" aria-label="Enlarge picture ${j + 1}"><img data-img="${im}" alt="Station picture ${j + 1}"></button>`)}</div>` : ''}
        ${s.qs.map((q, j) => (q.ch?.length
          ? html`<fieldset class="simch"><legend>${q.q}</legend>${q.ch.map(([a, t]) => html`<button class="opt" data-pick="${j}" data-l="${a}" aria-pressed="${typed[i + ':' + j] === a}"><span class="l">${a}</span><span>${t}</span></button>`)}</fieldset>`
          : html`<label class="field" style="margin-top:14px">${q.q}<input data-ty="${j}" autocomplete="off" autocapitalize="sentences" autocorrect="off" spellcheck="false" enterkeyhint="${j < s.qs.length - 1 ? 'next' : 'done'}" value="${typed[i + ':' + j] || ''}"></label>`))}
        ${s.note && ABOUT.test(s.note) ? html`<p class="muted small" style="margin:16px 0 0">${s.note}</p>` : ''}
      </article>`);
    D.hydrate(box); box.querySelectorAll('.simpin').forEach((h, j) => putPin(h, pinsOf(s)[j]));
    if (matchMedia('(hover: hover)').matches) box.querySelector('input[data-ty]')?.focus({ preventScroll: true }); // no keyboard over the picture on touch screens
    if (fresh) window.scrollTo({ top: 0 });
    let last = Date.now();
    timer = setInterval(() => {
      const now = Date.now(); const d = Math.min(Math.round((now - last) / 1000), secs || 5); if (d < 1) return; last += d * 1000; if (now - last > 2000) last = now;
      used += d; if (!secs) { if (used % 10 < d) { save(); keep(); } return; }
      left -= d; const t = $('#t', box); const c = $('#sc', box);
      if (t) { t.textContent = fmtTime(Math.max(0, left)); c.classList.toggle('low', left <= 20); c.querySelector('i').style.width = Math.max(0, left / secs) * 100 + '%'; }
      if (left <= 0) { save(); toast('Time. Next station'); i++; show(); } else if (left % 5 === 0) { save(); keep(); }
    }, 1000);
  }
  function save() { box.querySelectorAll('input[data-ty]').forEach((inp) => { typed[i + ':' + inp.dataset.ty] = inp.value; }); }

  // what the typed answer looks like next to the key; full matches and blanks are marked, the rest is left to the student
  const look = (q, v) => { if (q.ch?.length) { const k = keyLetter(q.a); return !v ? 'empty' : k ? (v === k ? 'full' : 'wrong') : 'none'; } if (q.alt) return judge(v, q.alt); return matchKey(v, q.a, vocab, { cap: q.cap }); };
  const SAY = { full: ['ok', 'Matches the key'], part: ['warn', 'Partly matches: you decide'], none: ['', 'Different words: you decide'], empty: ['bad', 'No answer'], wrong: ['bad', 'Not the key'] };

  function review() {
    clearInterval(timer); noStage();
    const total = stations.reduce((a, s) => a + s.qs.length, 0);
    stations.forEach((s, si) => s.qs.forEach((q, j) => { const k = si + ':' + j; if (res[k] == null) { const r = look(q, (typed[k] || '').trim()); if (r === 'full') res[k] = 1; else if (r === 'empty' || r === 'wrong') res[k] = 0; } }));
    keep(true);
    const count = () => { const v = Object.values(res); return { right: v.filter((x) => x === 1).length, todo: total - v.length }; };
    const said = (q, v) => (!v ? '—' : q.ch?.length ? `${v}. ${(q.ch.find(([l]) => l === v) || [, ''])[1]}` : v);
    const c0 = count();
    mount(box, html`<h1>Mark yourself</h1><p class="muted" style="max-width:66ch">${c0.todo ? html`Answers that match the key and empty ones are already marked. <b>${c0.todo}</b> ${c0.todo === 1 ? 'needs' : 'need'} your decision.` : 'Every answer is already marked against the key.'} Change any mark you disagree with. Be strict: in the real exam a wrong name or side is wrong.</p>
      <div class="stack">${stations.map((s, si) => html`<article class="card"><div class="spread"><b>Station ${si + 1}${s.tag ? ` · ${s.tag}` : ''}</b><span class="muted small">${s.src || ''}</span></div>
        ${pinsOf(s).map((_, j) => html`<div class="simpin small" data-pn="${si}:${j}"></div>`)}${plain(s).length ? html`<div class="simimgs small">${plain(s).map(([im, j]) => html`<button class="qimg" data-rz="${si}:${j}" aria-label="Enlarge picture ${j + 1}"><img data-img="${im}" alt=""></button>`)}</div>` : ''}
        ${s.qs.map((q, j) => { const k = si + ':' + j; const v = (typed[k] || '').trim(); const [cls, say] = SAY[look(q, v)]; return html`<div class="simq" data-q="${k}"><p style="margin:0"><b>${q.q}</b></p><p style="margin:6px 0" class="small">You wrote: <b>${said(q, v)}</b> <span class="pill ${cls}">${say}</span></p><div class="note ok small"><b>${q.a}</b>${q.why ? html`<br>${rich(q.why)}` : ''}</div>
          <div class="row" style="margin-top:8px"><button class="btn sm mk-ok" data-sm="${k}:1" aria-pressed="${res[k] === 1}">${icon('check')} Right</button><button class="btn sm mk-no" data-sm="${k}:0" aria-pressed="${res[k] === 0}">${icon('x')} Wrong</button></div></div>`; })}</article>`)}</div>
      <div class="card section spread simscore"><div><b id="score"></b> <span class="muted small" id="todo"></span></div><div class="row"><button class="btn sm" data-nexttodo>Next to mark</button><button class="btn primary" data-save>${icon('check')} Save result</button></div></div>`);
    D.hydrate(box); box.querySelectorAll('[data-pn]').forEach((h) => { const [k, j] = h.dataset.pn.split(':'); putPin(h, pinsOf(stations[+k])[+j], true); }); window.scrollTo({ top: 0 });
    const paint = () => { const c = count(); $('#score', box).textContent = `${c.right} / ${total} right`; $('#todo', box).textContent = c.todo ? `${c.todo} still to mark` : 'All marked'; $('[data-nexttodo]', box).hidden = !c.todo; };
    paint();
    on(box, 'click', '[data-sm]', (e, t) => { const [si, j, v] = t.dataset.sm.split(':'); res[si + ':' + j] = +v; t.parentElement.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === t)); paint(); keep(true); });
    on(box, 'click', '[data-nexttodo]', () => { const n = [...box.querySelectorAll('.simq')].find((q) => res[q.dataset.q] == null); n?.scrollIntoView({ behavior: 'smooth', block: 'center' }); });
    on(box, 'click', '[data-rz]', (e, t) => { const [si, j] = t.dataset.rz.split(':').map(Number); const s = stations[si]; closeView = openViewer(s.img.map((im) => ({ src: () => D.imgURL(im), cap: s.tag || '' })), { start: j, title: 'Station ' + (si + 1) }); });
    on(box, 'click', '[data-save]', () => {
      const { right, todo } = count();
      const by = {}; stations.forEach((s, si) => { if (!s.mk) return; s.qs.forEach((q, j) => { const v = res[si + ':' + j]; if (v != null) (by[s.mk[0]] ||= {})[`${s.mk[1]}:${s.js ? s.js[j] : j}`] = v; }); });
      for (const [map, m] of Object.entries(by)) store.update(`${map}:${bid}`, {}, (x) => Object.assign(x, m)); // the lab pages and "missed" lists follow the test
      store.addResult(bid, { id: store.uid(), at: Date.now(), title: `${title} · ${stations.length} stations`, mode: 'ospe', n: total, right, secs: used, byLec: [] });
      drop(); shut = true; toast(todo ? `Saved: ${right} of ${total}. The ${todo} you did not mark count as wrong.` : `Saved: ${right} of ${total}`, 3600); onDone?.({ right, total });
    });
  }
  on(box, 'click', '[data-next]', () => { save(); i++; show(); });
  on(box, 'click', '[data-prev]', () => { save(); i--; show(); });
  on(box, 'click', '[data-leave]', () => { save(); keep(); leave = true; clearInterval(timer); toast('Kept. You can continue it from here.'); onDone?.(null); });
  on(box, 'click', '[data-pick]', (e, t) => { const k = i + ':' + t.dataset.pick; typed[k] = typed[k] === t.dataset.l ? '' : t.dataset.l; box.querySelectorAll(`[data-pick="${t.dataset.pick}"]`).forEach((x) => x.setAttribute('aria-pressed', x.dataset.l === typed[k])); keep(); });
  on(box, 'keydown', 'input[data-ty]', (e, t) => { if (e.key !== 'Enter' || e.isComposing) return; e.preventDefault(); const all = [...box.querySelectorAll('input[data-ty]')]; const n = all[all.indexOf(t) + 1]; if (n) n.focus(); else t.blur(); });
  on(box, 'click', '[data-z]', (e, t) => { const s = stations[i]; closeView = openViewer(s.img.map((im) => ({ src: () => D.imgURL(im), cap: s.tag || '' })), { start: +t.dataset.z, title: 'Station ' + (i + 1) }); });
  if (from?.marking) { i = stations.length; review(); } else show(!from);
  return () => { clearInterval(timer); closeView?.(); noStage(); if (!shut && !leave && i < stations.length && box.isConnected) { save(); keep(); } };
}
