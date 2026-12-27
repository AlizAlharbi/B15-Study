// Clinical skills slides: the CDS (examination) and CS (communication skills) session decks, slide by slide.
// Kept apart from the OSPE slides gallery: these belong to the OSCE, not to the computer OSPE.
import * as D from '../data.js';
import { html, mount, icon, on } from '../ui.js';
import { emptyState } from './common.js';
import { openViewer } from './viewer.js';

// A readable name for each deck; the file's own name is shown under it.
const NAMES = [
  [/knee/i, 'Examination of the knee'], [/introduction/i, 'Introduction to the musculoskeletal examination'], [/hip/i, 'Examination of the hip'],
  [/low back/i, 'Examination of the low back'], [/elbow/i, 'Examination of the elbow and forearm'], [/hand/i, 'Examination of the hand and wrist'],
  [/occupational/i, 'Occupational history'], [/social/i, 'Social and musculoskeletal history in an older patient'], [/history of msk/i, 'History of musculoskeletal disorders'],
  [/cervical/i, 'Examination of the cervical spine'], [/shoulder/i, 'Examination of the shoulder'], [/ankle|foot/i, 'Examination of the foot and ankle'],
  [/functional impairment/i, 'Functional impairment in arthritis (OA and RA)'],
];
const nameOf = (d) => (NAMES.find(([re]) => re.test(d.title)) || [, d.title])[1];
const isCS = (d) => /^(cs\b|communication|functional impairment)/i.test(d.title.trim());
export const isClinical = (d) => /clinical skills/i.test(d.group || '');
// which CDS deck goes with an OSCE checklist (used by the OSCE trainer)
export const deckFor = (decks, exam) => { const k = { 'Hip': /hip/i, 'Knee': /knee/i, 'Elbow': /elbow/i, 'Hand & Wrist': /hand/i, 'Lower Back': /low back/i, 'Cervical': /cervical/i, 'Shoulder': /shoulder/i, 'Ankle': /ankle|foot/i }[exam]; return k ? decks.find((d) => isClinical(d) && !isCS(d) && k.test(d.title)) : null; };

export async function render(el, params) {
  const past = await D.data('past').catch(() => null);
  const decks = (past?.slides || []).filter(isClinical);
  if (!decks.length) { mount(el, html`<h1>Clinical skills slides</h1>${emptyState('No slides yet', 'The CDS and CS session slides for this block are not added yet.')}`); return; }
  const cur = params[0] ? decks.find((d) => d.title === params[0]) : null;

  if (cur) {
    const k = decks.indexOf(cur);
    mount(el, html`<p><a href="#/cds">${icon('left')} All clinical skills slides</a></p>
      <span class="pill block">${isCS(cur) ? 'CS · communication skills' : 'CDS · clinical examination'}</span>
      <h1 style="margin-top:8px">${nameOf(cur)}</h1><p class="muted">${cur.pages.length} slides · tap one to open it full screen and swipe through. <span class="small">File: ${cur.title}</span></p>
      <div class="thumbs section">${cur.pages.map((p, j) => html`<button class="thumb" data-p="${j}" aria-label="Slide ${p.p}"><img data-img="${p.img}" alt="${nameOf(cur)}, slide ${p.p}"><span>${p.p}</span></button>`)}</div>
      <div class="spread section">${k > 0 ? html`<a class="btn" href="#/cds/${encodeURIComponent(decks[k - 1].title)}">${icon('left')} ${nameOf(decks[k - 1])}</a>` : html`<span></span>`}${k < decks.length - 1 ? html`<a class="btn" href="#/cds/${encodeURIComponent(decks[k + 1].title)}">${nameOf(decks[k + 1])} ${icon('right')}</a>` : ''}</div>`);
    D.hydrate(el);
    on(el, 'click', '[data-p]', (e, t) => openViewer(cur.pages.map((p) => ({ src: () => D.imgURL(p.img), cap: `${nameOf(cur)} · slide ${p.p}` })), { start: +t.dataset.p, title: nameOf(cur) }));
    return;
  }

  const card = (d) => html`<a class="card link deck" href="#/cds/${encodeURIComponent(d.title)}"><img data-img="${d.pages[0].img}" alt=""><span class="deckt"><b>${nameOf(d)}</b><span class="muted small">${d.pages.length} slides</span></span></a>`;
  const groups = [['CDS · clinical examination', 'What the examiner expects at the manned OSCE stations.', decks.filter((d) => !isCS(d))], ['CS · communication skills', 'History taking and functional impairment sessions.', decks.filter(isCS)]];
  mount(el, html`<header class="phead"><p class="eyebrow">Practicals · OSCE</p><h1>Clinical skills slides</h1>
    <p class="muted" style="max-width:66ch">The CDS and CS session slides, slide by slide. To practise the steps, use the <a href="#/osce">OSCE trainer</a>. The histology and pathology photos for the computer OSPE are in the <a href="#/slides">OSPE slides gallery</a>.</p></header>
    ${groups.filter((g) => g[2].length).map(([t, sub, ds]) => html`<section class="section"><h2>${t} <span class="count-pill">${ds.length}</span></h2><p class="muted small" style="margin-top:0">${sub}</p><div class="grid">${ds.map(card)}</div></section>`)}`);
  D.hydrate(el);
}
