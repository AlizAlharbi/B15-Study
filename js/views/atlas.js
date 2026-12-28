// Lab model atlas: the labelled anatomy-lab model photos, grouped by region, with label covers for self-testing.
import * as D from '../data.js';
import { html, mount, icon, on, shuffle } from '../ui.js';
import { foldSections } from '../fold.js';
import { openViewer } from './viewer.js';

export async function render(el) {
  const atlas = await D.data('atlas');
  const regions = [...new Set(atlas.map((a) => a.region))];
  const name = (a) => a.title || `Model ${a.model}${a.part ? ` · part ${a.part}` : ''}`; // `title`: models photographed by us, with no lab file
  let reg = '';
  function draw() {
    const list = atlas.filter((a) => !reg || a.region === reg);
    const models = [...new Set(list.map((a) => a.model + ' ' + a.part))];
    mount(el, html`<header class="phead"><h1>Lab model atlas</h1><p class="muted">${atlas.length} labelled photos of the anatomy-lab models. Open any photo: pinch or double-tap to zoom and drag to move. <b>Hide labels</b> covers every label on its own: name the structure, then tap its box to check. Region names are a guide; the labels on each photo are the reference. The same models are in 3D, with every label pinned: <a href="#/models">Lab models in 3D</a>.</p></header><button class="btn primary" data-rand>${icon('shuffle')} Spot test (labels hidden)</button>
      <div class="chips" style="margin:12px 0"><button class="chip" data-reg="" aria-pressed="${!reg}">All regions</button>${regions.map((r) => html`<button class="chip" data-reg="${r}" aria-pressed="${reg === r}">${r}</button>`)}</div>
      ${models.map((m) => { const ph = list.filter((a) => a.model + ' ' + a.part === m); return html`<section class="section" data-fold="${m}"><div class="spread"><h2 style="margin:0">${name(ph[0])} <span class="pill">${ph[0].region.split(' — ').pop()} · ${ph.length} photo${ph.length === 1 ? '' : 's'}</span></h2><span data-m3dph="${ph.map((x) => atlas.indexOf(x)).join(',')}"></span></div><div class="thumbs">${ph.map((a) => html`<button class="thumb" data-i="${atlas.indexOf(a)}" aria-label="${a.model} ${a.view}"><img data-img="t_${a.img}" alt="${a.region}, ${a.view}"><span>${a.view}</span></button>`)}</div></section>`; })}`);
    el.classList.toggle('fold-all', !!reg); foldSections(el, { key: 'atlas' });
    D.hydrate(el);
    import('../lab3d/specfind.js').then(async (m) => { // each photo's model in 3D, opened on the same view
      const { specs } = await m.specIndex(); const at = new Map(); for (const sp of specs) sp.plates.forEach((pl) => { if (!at.has(pl.idx)) at.set(pl.idx, `#/models/${sp.id}/${pl.key}`); });
      for (const b of el.querySelectorAll('[data-m3dph]')) { const h = b.dataset.m3dph.split(',').map(Number).map((i) => at.get(i)).find(Boolean); if (h) mount(b, html`<a class="btn sm" href="${h}">${icon('cube')} In 3D</a>`); }
    }).catch(() => {});
  }
  const items = (arr) => arr.map((a) => ({ src: () => D.imgURL(a.img), key: a.img, cap: `${a.title || `Model ${a.model} (${a.part})`} · ${a.view} · ${a.region}`, alt: `${a.region}, ${a.view}` }));
  draw();
  on(el, 'click', '[data-reg]', (e, t) => { reg = t.dataset.reg; draw(); });
  on(el, 'click', '[data-i]', (e, t) => { const list = atlas.filter((a) => !reg || a.region === reg); openViewer(items(list), { start: list.indexOf(atlas[+t.dataset.i]), covers: true, title: 'Lab model atlas' }); });
  on(el, 'click', '[data-rand]', () => { const list = shuffle(atlas.filter((a) => !reg || a.region === reg)); return openViewer(items(list), { covers: true, hidden: true, title: 'Spot test' }); });
}
