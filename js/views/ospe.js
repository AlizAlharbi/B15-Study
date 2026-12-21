// OSPE anatomy: past stations by lab (study or timed exam mode) + the original past-paper pages.
import * as D from '../data.js';
import * as store from '../store.js';
import { html, rich, mount, icon, on, shuffle, pct, $, toast } from '../ui.js';
import { block } from './common.js';
import { openViewer } from './viewer.js';
import { runStations } from './ospesim.js';

export async function render(el) {
  const [b, labs, past, slides] = await Promise.all([block(), D.data('ospe_labs'), D.data('past'), D.need('ospe_slides')]);
  const bid = b.block.id; let tab = store.get('ospe:tab', 'batch'); let stop = null;
  const stations = labs.flatMap((l) => l.stations.map((s, k) => ({ ...s, lab: l.lab, labTitle: l.title, key: `${l.lab}:${k}` })));
  const marks = () => store.get(`ospe:${bid}`, {});
  // Batch tests: every station a past batch sat, in its station order, as one timed paper (2 min a station).
  const BATCHES = [['14 & 10', /14 & 10/], ['13 & 9', /13 & 9/], ['12 & 8', /12\/8|12 & 8/], ['11 & 7', /11 & 7/], ['10 & 6', /6 \(F\) & 10 \(M\)|10 & 6/], ['9 & 5', /9 & 5/], ['8 & 4', /8\/4|4 & 8|4\/8/], ['2 (F) & 6 (M)', /2 \(F\) & 6 \(M\)|2F \/ 6M/]];
  const stNo = (src) => { const m = /Station (\d+)/.exec(src); return m ? +m[1] : 99; };
  const batchSets = BATCHES.map(([name, re]) => ({ name, list: stations.filter((s) => re.test(s.src)).sort((a, c) => stNo(a.src) - stNo(c.src) || a.src.localeCompare(c.src)) })).filter((x) => x.list.length);
  const best = (name) => { const r = store.results(bid).filter((x) => String(x.title).startsWith(`OSPE batch ${name} ·`) && x.n); return r.length ? { best: Math.max(...r.map((x) => Math.round(x.right / x.n * 100))), last: Math.round(r[0].right / r[0].n * 100), n: r.length } : null; };

  function home() {
    stop?.(); stop = null;
    const m = marks();
    mount(el, html`<h1>OSPE anatomy</h1><p class="muted">Real stations from past batches (14 & 10, 13 & 9, 12 & 8, 11 & 7, 10 & 6, 9 & 5, 8 & 4, 2F & 6M): sit a whole batch as a test, or study them filed under the lab they belong to, with answers and short explanations. In the exam you get <b>2 minutes per station</b> (block book §3.3).</p>
      <div class="seg" role="group" aria-label="View" style="margin:12px 0"><button data-tab="batch" aria-pressed="${tab === 'batch'}">Batch tests</button><button data-tab="labs" aria-pressed="${tab === 'labs'}">By lab</button><button data-tab="exam" aria-pressed="${tab === 'exam'}">Simulator</button><button data-tab="past" aria-pressed="${tab === 'past'}">Original past papers</button></div>
      <div id="tb"></div>`);
    const tb = $('#tb', el);
    if (tab === 'batch') mount(tb, html`<p class="muted" style="max-width:72ch">Sit one past batch’s OSPE as a test: all the stations we have from that batch, in their station order, 2 minutes each, moving on by itself. Type your answers, then mark yourself against the key. The papers were recalled by students, so a batch has only the stations that were recalled.</p>
      <div class="grid wide">${batchSets.map((x) => { const qn = x.list.reduce((a, s) => a + s.qs.length, 0); const r = best(x.name); const labsIn = [...new Set(x.list.map((s) => s.lab))].sort((a, c) => a - c);
        return html`<article class="card obatch"><div class="spread"><h3 style="margin:0">Batch ${x.name}</h3>${r ? html`<span class="pqacc ${r.best >= 80 ? 'g' : r.best >= 60 ? 'a' : 'r'}">Best ${r.best}%</span>` : html`<span class="muted small">Not sat yet</span>`}</div>
          <p class="muted small" style="margin:6px 0 10px">${x.list.length} stations · ${qn} questions · ${x.list.length * 2} min · labs ${labsIn.join(', ')}</p>
          <div class="bar"><i style="width:${r ? r.best : 0}%"></i></div>
          <div class="row" style="margin-top:12px"><button class="btn primary sm" data-bt="${x.name}">${icon('clock')} Start the test</button><button class="btn sm" data-bt="${x.name}" data-untimed>Untimed</button></div></article>`; })}</div>
      <p class="small muted" style="margin-top:14px">Each result is saved to My progress. ${batchSets.length} batches, ${batchSets.reduce((a, x) => a + x.list.length, 0)} stations in all.</p>`);
    if (tab === 'labs') mount(tb, html`<div class="grid wide">${labs.map((l) => { const qn = l.stations.reduce((a, s) => a + s.qs.length, 0); const got = l.stations.flatMap((s, k) => s.qs.map((q, j) => m[`${l.lab}:${k}:${j}`])).filter((x) => x === 1).length; return html`<button class="card link" style="text-align:start;cursor:pointer;font:inherit;color:inherit" data-lab="${l.lab}"><span class="pill block">Lab ${l.lab}</span><h3 style="margin-top:8px">${l.title}</h3><p class="muted small">${l.stations.length} stations · ${qn} questions</p><div class="bar ok"><i style="width:${pct(got, qn)}%"></i></div><p class="small muted" style="margin:4px 0 0">${got}/${qn} marked correct</p></button>`; })}</div>`);
    if (tab === 'exam') mount(tb, html`<section class="card stack"><h2 style="margin:0">OSPE simulator</h2><p class="muted">Stations are drawn at random from the labs you pick. Each station gives you 2 minutes, then moves on — like the real exam. Type your answers, then mark yourself against the key at the end.</p>
      <div class="grid tight">${labs.map((l) => html`<label class="check small"><input type="checkbox" name="xl" value="${l.lab}" checked> Lab ${l.lab} · ${l.title}</label>`)}</div>
      <div class="row"><label class="field" style="max-width:160px">Stations<select id="xn">${[5, 10, 15, 20].map((n) => html`<option ${n === 10 ? 'selected' : ''}>${n}</option>`)}</select></label><label class="field" style="max-width:200px">Time per station<select id="xt"><option value="120" selected>2 min (exam)</option><option value="180">3 min</option><option value="0">Untimed</option></select></label></div>
      <label class="check small"><input type="checkbox" id="xmix"> Mix in computer slide stations (histology, pathology, physiology)</label>
      <div class="row end"><button class="btn primary" data-xstart>${icon('play')} Start</button></div></section>`);
    if (tab === 'past') {
      const pages = past.ospebank.pages;
      mount(tb, html`<p class="muted">The original student OSPE collection, page by page. Answers printed on the pages are covered where we could detect them; tap <b>Show answers</b> in the viewer to see the original page.</p>
        <div class="thumbs">${pages.map((p, k) => html`<button class="thumb" data-pp="${k}" aria-label="Page ${p.p}"><img data-img="${p.img}" alt="OSPE past paper page ${p.p}"><span>Page ${p.p}${p.ans ? ' · answers hidden' : ''}</span></button>`)}</div>`);
      D.hydrate(tb);
    }
  }

  function lab(n) {
    const l = labs.find((x) => x.lab === n);
    mount(el, html`<p><button class="btn ghost sm" data-home>${icon('left')} All labs</button></p><span class="pill block">Lab ${l.lab}</span><h1 style="margin-top:8px">${l.title}</h1><div id="m3dlab"></div>
      <div class="stack" style="margin-top:16px">${l.stations.map((s, k) => stationCard(l, s, k))}</div>`);
    D.hydrate(el);
    import('../lab3d/specfind.js').then(async (m) => { // this lab's specimens in 3D, and each station's structures on them
      const ms = await m.modelsOfLab(l.lab); const box = el.querySelector('#m3dlab');
      if (box && ms.length) mount(box, html`<div class="note info" style="margin-top:12px"><b>${icon('cube')} This lab’s models in 3D:</b> <span class="chips wrap" style="display:inline-flex;margin-top:6px">${ms.map((x) => html`<a class="chip" href="#/models/${x.id}">${x.code} · ${x.title}</a>`)}</span></div>`);
      for (const sp of el.querySelectorAll('[data-m3dst]')) { const [k] = sp.dataset.m3dst.split('|'); const st = l.stations[+k]; const L = await m.ospeLinks(l.lab, st.src); if (L.length && sp.isConnected) mount(sp, html`<span class="row" style="gap:6px;margin-top:8px"><span class="small muted">See it in 3D:</span>${L.slice(0, 3).map((x) => html`<a class="btn sm" href="${x.href}" title="${x.title}">${icon('cube')} ${x.code}</a>`)}</span>`); }
    }).catch(() => {});
  }
  function stationCard(l, s, k, exam) {
    const m = marks();
    return html`<article class="card" id="st-${l.lab}-${k}"><div class="spread"><h2 style="margin:0">${s.name}</h2><span class="muted small">${s.src}</span></div>
      ${s.note ? html`<p class="muted small">${s.note}</p>` : ''}${exam ? '' : html`<div data-m3dst="${k}|"></div>`}
      <div class="grid" style="margin:12px 0">${s.img.map((im, j) => html`<button class="thumb" style="aspect-ratio:auto;min-height:220px" data-zoom="${l.lab}:${k}:${j}" aria-label="Open photo ${j + 1} full screen"><img data-img="${im}" alt="Station photo ${j + 1}" style="height:auto;max-height:520px;object-fit:contain;background:#111"></button>`)}</div>
      ${s.qs.map((q, j) => { const mk = m[`${l.lab}:${k}:${j}`]; return html`<div style="padding:12px 0;border-top:1px solid var(--line)">
        <p style="margin:0 0 6px"><b>${q.id.includes('.') ? 'Q' + q.id : q.id + ':'}</b> ${q.q}</p>
        ${q.ch ? html`<div class="small">${q.ch.map(([a, t]) => html`<div><b>${a}.</b> ${t}</div>`)}</div>` : ''}
        <details data-ans><summary class="btn sm" style="display:inline-flex">${icon('eye')} Show answer</summary><div class="note ok" style="margin-top:8px"><b>${q.a}</b>${q.why ? html`<div class="small" style="margin-top:4px">${rich(q.why)}</div>` : ''}</div>
          <div class="row" style="margin-top:8px"><button class="btn sm ${mk === 1 ? 'primary' : ''}" data-mark="${l.lab}:${k}:${j}:1">${icon('check')} I got it</button><button class="btn sm ${mk === 0 ? 'danger' : ''}" data-mark="${l.lab}:${k}:${j}:0">${icon('x')} I missed it</button></div></details></div>`; })}
    </article>`;
  }

  home();
  on(el, 'click', '[data-tab]', (e, t) => { tab = t.dataset.tab; store.set('ospe:tab', tab); home(); });
  on(el, 'click', '[data-lab]', (e, t) => lab(+t.dataset.lab));
  on(el, 'click', '[data-bt]', (e, t) => {
    const x = batchSets.find((y) => y.name === t.dataset.bt); if (!x) return;
    const list = x.list.map((s) => ({ img: s.img, note: s.note, src: s.src, tag: `Lab ${s.lab} · ${s.name}`, qs: s.qs }));
    const box = document.createElement('div'); el.replaceChildren(box); window.scrollTo({ top: 0 });
    stop = runStations(box, list, { secs: t.hasAttribute('data-untimed') ? 0 : 120, bid, title: `OSPE batch ${x.name}`, onDone: () => { tab = 'batch'; home(); } });
  });
  on(el, 'click', '[data-home]', () => home());
  on(el, 'click', '[data-mark]', (e, t) => { const [a, k, j, v] = t.dataset.mark.split(':'); store.update(`ospe:${bid}`, {}, (m) => { m[`${a}:${k}:${j}`] = +v; }); t.parentElement.querySelectorAll('button').forEach((x) => x.classList.remove('primary', 'danger')); t.classList.add(+v ? 'primary' : 'danger'); });
  on(el, 'click', '[data-zoom]', (e, t) => { const [a, k, j] = t.dataset.zoom.split(':').map(Number); const s = labs.find((x) => x.lab === a).stations[k]; openViewer(s.img.map((im) => ({ src: () => D.imgURL(im), cap: `${s.name} · ${s.src}` })), { start: j, title: `Lab ${a} · ${s.name}` }); });
  on(el, 'click', '[data-pp]', (e, t) => { const pages = past.ospebank.pages; openViewer(pages.map((p) => ({ src: () => D.imgURL(p.img), alt2: p.ans ? () => D.imgURL(p.ans) : null, cap: `OSPE past papers · page ${p.p}` })), { start: +t.dataset.pp, title: 'OSPE past papers' }); });
  on(el, 'click', '[data-xstart]', () => {
    const sel = [...el.querySelectorAll('input[name=xl]:checked')].map((x) => +x.value);
    const pool = stations.filter((s) => sel.includes(s.lab));
    if (!pool.length) return toast('Pick at least one lab');
    const n = +$('#xn', el).value; const secs = +$('#xt', el).value;
    const anat = pool.map((s) => ({ img: s.img, note: s.note, src: s.src, tag: `Lab ${s.lab}`, qs: s.qs }));
    let list = shuffle(anat).slice(0, n);
    if ($('#xmix', el).checked) { const k = Math.floor(n / 3); const comp = shuffle(slides.stations).slice(0, k).map((s) => ({ img: s.img, note: s.stem, src: s.src, tag: 'Computer station · ' + s.src, qs: s.qs })); list = shuffle([...list.slice(0, n - comp.length), ...comp]); }
    const box = document.createElement('div'); el.replaceChildren(box); window.scrollTo({ top: 0 });
    stop = runStations(box, list, { secs, bid, title: 'OSPE anatomy', onDone: () => { tab = 'labs'; store.set('ospe:tab', tab); home(); } });
  });
  return () => stop?.();
}
