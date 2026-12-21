// CRE (clinical reasoning exam): the past paper stations (batches 6–13) rebuilt as questions, practised one
// station at a time with explanations, or as a timed paper; plus the manned stations past batches were given.
import * as D from '../data.js';
import * as store from '../store.js';
import { html, mount, icon, on, shuffle, $, toast } from '../ui.js';
import { block } from './common.js';
import { runQuiz } from './quiz.js';
import { runStations, resumeCard, wireResume } from './ospesim.js';

export async function render(el) {
  const [b, cre] = await Promise.all([block(), D.need('cre_q')]);
  const bid = b.block.id; const S = cre.stations; let stop = null;
  const done = () => store.get(`cre:${bid}`, {});
  // The part after the colon names the diagnosis: keep it hidden until the station is done.
  const short = (s) => s.title.split(':')[0];

  const toQs = (s) => s.qs.map((q, j) => ({
    id: `cre:${s.id}:${j}`, lec: 'CRE', lecture: s.case || short(s), stem: q.stem, ch: q.ch || [], key: q.key, short: !!q.short,
    why: q.why || '', papers: s.batches.map((x) => 'CRE ' + x), n: s.batches.length, flags: q.flags || [], imgs: s.img,
  }));

  function home() {
    stop?.(); stop = null;
    const d = done(); const nq = S.reduce((a, s) => a + s.qs.length, 0);
    mount(el, html`<p class="eyebrow">Practicals · CRE / OSCE paper stations</p><h1>CRE past papers</h1>
      <p class="muted" style="max-width:62ch">Every unmanned station from the eight past MSK papers (batches 6 to 13), rewritten as questions with the answer and the reason. Same case across batches is merged, so you see how often it came. The block book: at least 3 manned and 3 unmanned paper stations, <b>5 minutes each</b>.</p>
      <div class="row" style="margin:16px 0 8px"><button class="btn primary" data-sim>${icon('play')} Timed paper (5 min per station)</button><button class="btn" data-all>${icon('book')} All ${nq} questions</button></div>
      ${resumeCard('cre')}
      <section class="section"><h2>Paper stations</h2><div class="grid wide">${S.map((s, k) => html`<button class="card link" style="text-align:start;cursor:pointer;font:inherit;color:inherit" data-s="${k}">
        ${s.img[0] ? html`<img data-img="${s.img[0]}" alt="" style="width:100%;aspect-ratio:16/9;object-fit:contain;background:#111;border-radius:10px;display:block;margin-bottom:12px">` : ''}
        <div class="row" style="gap:6px">${s.batches.length > 1 ? html`<span class="pill ${s.batches.length >= 4 ? 'bad' : s.batches.length === 3 ? 'warn' : 'info'}">×${s.batches.length}</span>` : ''}${d[s.id] ? html`<span class="pill ok">${icon('check')} Done</span>` : ''}</div>
        <h3 style="margin:8px 0 4px">${d[s.id] ? s.title : short(s)}</h3><p class="muted small" style="margin:0">${s.qs.length} questions · ${s.batches.join(', ')}</p></button>`)}</div></section>
      <section class="section"><h2>Manned stations asked before</h2><p class="muted">An examiner watches you examine or take a history. Practise these in the OSCE trainer.</p>
        <div class="stack">${cre.manned.map((m) => html`<div class="card spread"><div><b>${m.t}</b><div class="muted small">${m.b.join(' · ')}${m.tip ? ' — ' + m.tip : ''}</div></div>${m.osce ? html`<a class="btn sm" href="#/osce/${encodeURIComponent(m.osce)}">${icon('steth')} Practise ${m.osce}</a>` : ''}</div>`)}</div></section>`);
    D.hydrate(el);
  }

  function practise(qs, title, sid) {
    const box = document.createElement('div'); el.replaceChildren(box); window.scrollTo({ top: 0 });
    if (sid) store.update(`cre:${bid}`, {}, (m) => { m[sid] = 1; });
    stop = runQuiz(box, { bid, qs, mode: 'tutor', title, cont: false, onExit: () => home(), onRetry: (w) => practise(w, 'Retry missed CRE questions') });
  }

  function sim(list, from = null) {
    const box = document.createElement('div'); el.replaceChildren(box); window.scrollTo({ top: 0 });
    stop = runStations(box, list, { secs: 300, bid, title: 'CRE paper', page: 'cre', from, onDone: () => { home(); window.scrollTo({ top: 0 }); } });
  }

  home();
  on(el, 'click', '[data-s]', (e, t) => { const s = S[+t.dataset.s]; practise(toQs(s), 'CRE · ' + short(s), s.id); });
  on(el, 'click', '[data-all]', () => practise(S.flatMap(toQs), 'CRE · all stations'));
  on(el, 'click', '[data-sim]', () => {
    const list = shuffle(S).slice(0, 6).map((s) => ({ img: s.img, note: s.case, src: s.batches.join(', '), tag: 'Paper station',
      qs: s.qs.map((q) => ({ q: q.stem, ch: q.ch, a: q.short ? q.key : `${q.key}. ${(q.ch.find(([l]) => l === q.key) || [, ''])[1]}`, why: q.why })) }));
    if (!list.length) return toast('No stations');
    sim(list);
  });
  wireResume(el, 'cre', (r) => sim(r.stations, r), home);
  return () => stop?.();
}
