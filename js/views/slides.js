// OSPE slides (computer stations): the photos themselves, grouped by BCS topic, the real past computer
// stations with their answers, and a timed simulator built from both.
import * as D from '../data.js';
import * as store from '../store.js';
import { html, rich, mount, icon, on, shuffle, $, toast } from '../ui.js';
import { block } from './common.js';
import { openViewer } from './viewer.js';
import { runStations, resumeCard, wireResume, missedOf } from './ospesim.js';

const TABS = [['gallery', 'Photo gallery'], ['past', 'Past stations'], ['sim', 'Simulator'], ['decks', 'Full decks']];

export async function render(el) {
  const [b, g, past] = await Promise.all([block(), D.need('ospe_slides'), D.data('past')]);
  const bid = b.block.id; const topics = g.gallery; const stations = g.stations;
  const batches = [...new Set(stations.map((s) => s.src))];
  // the clinical skills (CDS / CS) decks have their own page, #/cds
  const bcsDecks = (past.slides || []).filter((d) => !/clinical skills/i.test(d.group || ''));
  let tab = store.get('slides:tab', 'gallery'); let topic = store.get('slides:topic', topics[0].id);
  let hide = store.get('slides:hide', false); let bsel = 'all'; let deck = null; let stop = null;
  const marks = () => store.get(`ospes:${bid}`, {});
  const pastRun = stations.map((s) => ({ img: s.img, note: s.stem, src: s.src, tag: 'Past station · ' + s.src, qs: s.qs, mk: ['ospes', s.id] }));
  const galRun = topics.flatMap((t) => t.items.map((it) => ({ top: t.id, img: [it.img], src: t.title, tag: t.title, qs: [{ q: 'Identify what is shown (structure, tissue, lesion or finding).', a: it.cap, cap: 1 }], mk: ['ospes', 'g/' + it.img] })));
  const missed = () => missedOf([...pastRun, ...galRun], marks());
  function run(list, o) { const box = document.createElement('div'); el.replaceChildren(box); window.scrollTo({ top: 0 }); stop = runStations(box, list, { bid, page: 'slides', title: 'OSPE slides', onDone: () => { tab = 'sim'; home(); window.scrollTo({ top: 0 }); }, ...o }); }

  function home() {
    stop?.(); stop = null; const ms = missed();
    mount(el, html`<p class="eyebrow">Practicals · computer OSPE</p><h1>OSPE slides</h1>
      <p class="muted" style="max-width:62ch">The pictures the computer stations are built from: histology, bone, joint and skin pathology, healing, nerve and the physiology lab. The OSPE has two parts this block, these computer slides and the dissection part, and together they are 15% of the grade, at <b>2 minutes per station</b> (block book).</p>
      ${resumeCard('slides')}${ms.length ? html`<section class="card simkept miss"><div><b>${ms.reduce((a, s) => a + s.qs.length, 0)} answers you missed</b><p class="muted small" style="margin:4px 0 0">From past stations and photos. Answer them again until none is left.</p></div><button class="btn" data-missed>${icon('refresh')} Try them again</button></section>` : ''}
      <div class="seg" role="group" aria-label="View" style="margin:18px 0 8px">${TABS.map(([k, t]) => html`<button data-tab="${k}" aria-pressed="${tab === k}">${t}</button>`)}</div>
      <div id="tb"></div>`);
    const tb = $('#tb', el);
    if (tab === 'gallery') gallery(tb); else if (tab === 'past') pastView(tb); else if (tab === 'sim') simSetup(tb); else decks(tb);
  }

  function gallery(tb) {
    const t = topics.find((x) => x.id === topic) || topics[0];
    mount(tb, html`<div class="chips" role="group" aria-label="Topic" style="margin-top:14px">${topics.map((x) => html`<button class="chip" data-topic="${x.id}" aria-pressed="${x.id === t.id}">${x.title} <span class="muted small">${x.items.length}</span></button>`)}</div>
      <div class="gtools"><p class="muted small" style="margin:0">${t.items.length} photos · tap one to open it full screen and swipe through.</p>
        <label class="check small"><input type="checkbox" id="hidecap" ${hide ? 'checked' : ''}> Hide the names (test yourself)</label></div>
      <div class="gal">${t.items.map((it, k) => html`<button class="gitem" data-gi="${k}" aria-label="${hide ? 'Photo ' + (k + 1) : it.cap}"><span class="gimg"><img data-img="${it.img}" alt="${hide ? '' : it.cap}"></span><span class="gcap ${hide ? 'hid' : ''}"><span>${it.cap}</span></span></button>`)}</div>`);
    D.hydrate(tb);
  }

  function pastView(tb) {
    const m = marks(); const list = stations.filter((s) => bsel === 'all' || s.src === bsel);
    mount(tb, html`<div class="chips" role="group" aria-label="Batch" style="margin-top:14px"><button class="chip" data-bs="all" aria-pressed="${bsel === 'all'}">All batches</button>${batches.map((x) => html`<button class="chip" data-bs="${x}" aria-pressed="${bsel === x}">${x}</button>`)}</div>
      <p class="muted small" style="margin:12px 0 18px">${list.length} real computer stations from past batches, with the answers checked against the BCS slides.</p>
      <div class="stack">${list.map((s) => html`<article class="card stcard"><div class="spread"><span class="pill block">${s.src}</span><span class="muted small">Station ${s.id.split('-').pop()}</span></div>
        ${s.stem ? html`<p style="margin:12px 0 0">${s.stem}</p>` : ''}
        ${s.img.length ? html`<div class="simimgs">${s.img.map((im, j) => html`<button class="qimg" data-sz="${s.id}:${j}" aria-label="Enlarge picture ${j + 1}"><img data-img="${im}" alt="Station picture ${j + 1}"></button>`)}</div>` : ''}
        ${s.qs.map((q, j) => { const mk = m[`${s.id}:${j}`]; return html`<div class="qrow"><p style="margin:0 0 8px"><b>${q.q}</b></p>
          <details><summary class="btn sm" style="display:inline-flex">${icon('eye')} Show answer</summary><div class="note ok" style="margin-top:8px"><b>${q.a}</b>${q.why ? html`<div class="small" style="margin-top:4px">${rich(q.why)}</div>` : ''}</div>
            <div class="row" style="margin-top:8px"><button class="btn sm ${mk === 1 ? 'primary' : ''}" data-mk="${s.id}:${j}:1">${icon('check')} I got it</button><button class="btn sm ${mk === 0 ? 'danger' : ''}" data-mk="${s.id}:${j}:0">${icon('x')} I missed it</button></div></details></div>`; })}
      </article>`)}</div>`);
    D.hydrate(tb);
  }

  function simSetup(tb) {
    mount(tb, html`<section class="card stack" style="margin-top:14px"><h2 style="margin:0">Computer OSPE simulator</h2>
      <p class="muted" style="margin:0">One station at a time with a 2-minute clock that moves on by itself, like the real exam. Type your answers, then mark yourself against the key at the end.</p>
      <div class="row"><label class="field" style="max-width:240px">Stations from<select id="ssrc"><option value="both" selected>Past stations + gallery photos</option><option value="past">Past stations only</option><option value="gal">Gallery photos only (identify)</option></select></label>
        <label class="field" style="max-width:140px">Stations<select id="sn">${[5, 10, 15, 20].map((n) => html`<option ${n === 10 ? 'selected' : ''}>${n}</option>`)}</select></label>
        <label class="field" style="max-width:190px">Time per station<select id="st"><option value="120" selected>2 min (exam)</option><option value="180">3 min</option><option value="0">Untimed</option></select></label></div>
      <div class="grid tight">${topics.map((x) => html`<label class="check small"><input type="checkbox" name="stp" value="${x.id}" checked> ${x.title}</label>`)}</div>
      <p class="muted small" style="margin:0">Topics apply to gallery photos. Past stations are drawn from all batches.</p>
      <div class="row end"><button class="btn primary" data-sstart>${icon('play')} Start</button></div></section>`);
  }

  function decks(tb) {
    const ds = bcsDecks;
    if (deck != null && ds[deck]) {
      const d = ds[deck];
      mount(tb, html`<p style="margin-top:14px"><button class="btn ghost sm" data-back>${icon('left')} All decks</button></p><h2>${d.title}</h2><p class="muted">${d.pages.length} slides · tap one to view full screen.</p>
        <div class="thumbs">${d.pages.map((p, k) => html`<button class="thumb" data-p="${k}" aria-label="Slide ${p.p}"><img data-img="${p.img}" alt="${d.title}, slide ${p.p}"><span>${p.p}</span></button>`)}</div>`);
    } else {
      mount(tb, html`<p class="muted" style="margin-top:14px">The whole BCS decks, slide by slide, for when you want the context around a photo. The CDS and CS slides are on their own page: <a href="#/cds">Clinical skills slides</a>.</p>
        <div class="grid">${ds.map((d, k) => html`<button class="card link" style="text-align:start;cursor:pointer;font:inherit;color:inherit;padding:0;overflow:hidden" data-d="${k}"><img data-img="${d.pages[0].img}" alt="" style="width:100%;aspect-ratio:16/9;object-fit:cover;display:block;background:var(--soft)"><div style="padding:12px 14px"><b>${d.title}</b><div class="muted small">${d.pages.length} slides</div></div></button>`)}</div>`);
    }
    D.hydrate(tb);
  }

  function startSim() {
    const src = $('#ssrc', el).value; const n = +$('#sn', el).value; const secs = +$('#st', el).value;
    const tsel = [...el.querySelectorAll('input[name=stp]:checked')].map((x) => x.value);
    const fromPast = pastRun; const fromGal = galRun.filter((s) => tsel.includes(s.top));
    let pool = src === 'past' ? fromPast : src === 'gal' ? fromGal : null;
    let list;
    if (pool) list = shuffle(pool).slice(0, n);
    else { const half = Math.ceil(n / 2); list = shuffle([...shuffle(fromPast).slice(0, half), ...shuffle(fromGal).slice(0, n - half)]); }
    if (!list.length) return toast('Pick at least one topic');
    run(list, { secs });
  }

  home();
  on(el, 'click', '[data-tab]', (e, t) => { tab = t.dataset.tab; store.set('slides:tab', tab); home(); });
  on(el, 'click', '[data-topic]', (e, t) => { topic = t.dataset.topic; store.set('slides:topic', topic); gallery($('#tb', el)); });
  on(el, 'change', '#hidecap', (e, t) => { hide = t.checked; store.set('slides:hide', hide); gallery($('#tb', el)); });
  on(el, 'click', '[data-gi]', (e, t) => { const tp = topics.find((x) => x.id === topic) || topics[0]; openViewer(tp.items.map((it) => ({ src: () => D.imgURL(it.img), cap: it.cap })), { start: +t.dataset.gi, title: tp.title }); });
  on(el, 'click', '[data-bs]', (e, t) => { bsel = t.dataset.bs; pastView($('#tb', el)); });
  on(el, 'click', '[data-sz]', (e, t) => { const [id, j] = t.dataset.sz.split(':'); const s = stations.find((x) => x.id === id); openViewer(s.img.map((im) => ({ src: () => D.imgURL(im), cap: s.src })), { start: +j, title: s.src }); });
  on(el, 'click', '[data-mk]', (e, t) => { const [id, j, v] = t.dataset.mk.split(':'); store.update(`ospes:${bid}`, {}, (m) => { m[`${id}:${j}`] = +v; }); t.parentElement.querySelectorAll('button').forEach((x) => x.classList.remove('primary', 'danger')); t.classList.add(+v ? 'primary' : 'danger'); });
  on(el, 'click', '[data-sstart]', startSim);
  wireResume(el, 'slides', (r) => run(r.stations, { secs: r.secs, title: r.title, from: r }), home);
  on(el, 'click', '[data-missed]', () => { const l = missed(); if (l.length) run(shuffle(l).slice(0, 30), { secs: 0, title: 'OSPE slides, missed answers' }); });
  on(el, 'click', '[data-d]', (e, t) => { deck = +t.dataset.d; decks($('#tb', el)); window.scrollTo({ top: 0 }); });
  on(el, 'click', '[data-back]', () => { deck = null; decks($('#tb', el)); });
  on(el, 'click', '[data-p]', (e, t) => { const d = bcsDecks[deck]; openViewer(d.pages.map((p) => ({ src: () => D.imgURL(p.img), cap: `${d.title} · slide ${p.p}` })), { start: +t.dataset.p, title: d.title }); });
  return () => stop?.();
}
