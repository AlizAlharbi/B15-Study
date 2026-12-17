// Doctor's notes: what the doctor stressed in class, saved per lecture on this device.
// Lines written as "question :: answer" also become personal flashcards.
import * as store from '../store.js';
import { html, mount, icon, on, toast, copyText, download, confirmBox, fmtDay, localISO, $, esc } from '../ui.js';
import { block } from './common.js';

const TAGS = ['Doctor said it’s important', 'Will come in the exam', 'Not on the slides', 'Correction to slides', 'Mnemonic'];
const key = (bid) => `notes:${bid}`;
const DAY = /^\d{4}-\d\d-\d\d$/;
/** Saved notes, with anything malformed (e.g. from a damaged backup file) left out. */
export function allNotes(bid) {
  const a = store.get(key(bid), []);
  if (!Array.isArray(a)) return [];
  return a.filter((n) => n && typeof n.text === 'string' && typeof n.lec === 'string' && n.id != null)
    .map((n) => ({ ...n, id: String(n.id), date: DAY.test(n.date) ? n.date : localISO(), updated: Number(n.updated) || 0, tags: Array.isArray(n.tags) ? n.tags.filter((t) => typeof t === 'string') : [] }));
}
export function cardsFromNotes(bid, lec) {
  const out = [];
  for (const n of allNotes(bid)) {
    if (lec && n.lec !== lec) continue;
    for (const line of n.text.split('\n')) {
      const i = line.indexOf('::');
      if (i > 0 && line.slice(i + 2).trim()) out.push({ id: `n:${n.id}:${line.slice(0, i).trim().slice(0, 40)}`, front: line.slice(0, i).trim(), back: line.slice(i + 2).trim(), lec: n.lec, src: 'My doctor’s notes' });
    }
  }
  return out;
}
const asText = (n, title) => `📝 ${title || n.lec} (${n.lec})${n.tags?.length ? '\n[' + n.tags.join(', ') + ']' : ''}\n${n.text}\n— ${fmtDay(n.date)}`;

/** Inline editor + list for one lecture. */
export function noteEditor(el, bid, lec, title) {
  function draw() {
    const mine = allNotes(bid).filter((n) => n.lec === lec).sort((a, b) => b.updated - a.updated);
    mount(el, html`<form class="card stack" id="nf">
      <label class="field" for="nt">New note<small>Tip: write <b>question :: answer</b> on a line to make a flashcard.</small><textarea id="nt" maxlength="6000" placeholder="e.g. Dr. said the carpal tunnel contents will come — 4 FDS + 4 FDP + FPL + median nerve&#10;Roof of carpal tunnel? :: Flexor retinaculum"></textarea></label>
      <div class="chips" role="group" aria-label="Tags">${TAGS.map((t) => html`<button type="button" class="chip" data-tag="${t}" aria-pressed="false">${t}</button>`)}</div>
      <div class="row end"><button class="btn primary">${icon('plus')} Save note</button></div></form>
      <div class="stack" style="margin-top:14px">${mine.map((n) => html`<article class="card"><div class="spread"><div class="row">${(n.tags || []).map((t) => html`<span class="pill warn">${t}</span>`)}<span class="muted small">${fmtDay(n.date)}</span></div>
        <div class="row"><button class="btn ghost sm" data-share="${n.id}" aria-label="Share note">${icon('share')}</button><button class="btn ghost sm" data-edit="${n.id}" aria-label="Edit note">Edit</button><button class="btn ghost sm danger" data-del="${n.id}" aria-label="Delete note">${icon('trash')}</button></div></div>
        <p style="white-space:pre-wrap;margin:8px 0 0">${n.text}</p></article>`)}</div>`);
  }
  draw();
  on(el, 'click', '[data-tag]', (e, t) => t.setAttribute('aria-pressed', t.getAttribute('aria-pressed') !== 'true'));
  el.addEventListener('submit', (e) => {
    if (e.target.id !== 'nf') return; e.preventDefault();
    const text = $('#nt', el).value.trim(); if (!text) return;
    const tags = [...el.querySelectorAll('[data-tag][aria-pressed=true]')].map((b) => b.dataset.tag);
    store.update(key(bid), [], (a) => { if (!Array.isArray(a)) a = []; a.push({ id: store.uid(), lec, title, text, tags, date: localISO(), updated: Date.now() }); return a; });
    toast('Note saved on this device'); draw();
  });
  on(el, 'click', '[data-del]', async (e, t) => { if (await confirmBox('Delete this note?', 'It will be removed from this device.', { ok: 'Delete', danger: true })) { store.update(key(bid), [], (a) => (Array.isArray(a) ? a.filter((n) => String(n?.id) !== t.dataset.del) : [])); draw(); } });
  on(el, 'click', '[data-share]', (e, t) => { const n = allNotes(bid).find((x) => x.id === t.dataset.share); if (n) copyText(asText(n, title), 'Note copied — paste it in your group'); });
  on(el, 'click', '[data-edit]', (e, t) => {
    const n = allNotes(bid).find((x) => x.id === t.dataset.edit); const card = t.closest('article');
    mount(card, html`<textarea maxlength="6000">${n.text}</textarea><div class="row end" style="margin-top:8px"><button class="btn sm" data-cancel>Cancel</button><button class="btn primary sm" data-save>Save</button></div>`);
    card.querySelector('[data-cancel]').onclick = draw;
    card.querySelector('[data-save]').onclick = () => { const v = card.querySelector('textarea').value.trim(); if (!v) return toast('The note is empty. Use the bin to delete it.'); store.update(key(bid), [], (a) => { const x = a.find((y) => String(y?.id) === n.id); if (x) { x.text = v; x.updated = Date.now(); } }); draw(); };
  });
}

export async function render(el) {
  const b = await block(); const bid = b.block.id;
  const titleOf = (c) => b.lectures.find((l) => l.code === c)?.title || c;
  let q = ''; let tag = '';
  function draw() {
    const ns = allNotes(bid).filter((n) => (!q || (n.text + titleOf(n.lec)).toLowerCase().includes(q)) && (!tag || n.tags?.includes(tag))).sort((a, b2) => b2.updated - a.updated);
    mount($('#nl', el), ns.length ? html`<div class="stack">${ns.map((n) => html`<article class="card"><div class="spread"><a href="#/lecture/${encodeURIComponent(n.lec)}"><b>${n.lec} · ${titleOf(n.lec)}</b></a><span class="muted small">${fmtDay(n.date)}</span></div>
      <div class="row" style="margin:6px 0">${(n.tags || []).map((t) => html`<span class="pill warn">${t}</span>`)}</div><p style="white-space:pre-wrap;margin:0">${n.text}</p>
      <div class="row end" style="margin-top:8px"><button class="btn ghost sm" data-share="${n.id}">${icon('share')} Share</button><a class="btn ghost sm" href="#/lecture/${encodeURIComponent(n.lec)}">Edit in lecture</a><button class="btn ghost sm danger" data-del="${n.id}" aria-label="Delete note">${icon('trash')}</button></div></article>`)}</div>`
      : html`<div class="empty"><h3>No notes yet</h3><p>Open any lecture and add what your doctor stressed. Notes stay on this device.</p><a class="btn primary" href="#/lectures">Go to lectures</a></div>`);
  }
  mount(el, html`<div class="spread"><h1>Doctor’s notes</h1><div class="row">
      <button class="btn" id="cp">${icon('copy')} Copy all</button><button class="btn" id="ex">${icon('dl')} Export</button>
      <label class="btn" tabindex="0">${icon('up')} Import from a classmate<input type="file" id="im" accept="application/json,.json" hidden></label></div></div>
    <p class="muted">Your notes on what doctors emphasised. They never leave this device unless you copy or export them. To get notes published for the whole batch, tap <b>Send to the site owner</b> and paste the text to them.</p>
    <div class="row" style="margin:12px 0"><input type="search" id="s" placeholder="Search notes…" style="max-width:360px" aria-label="Search notes">
      <select id="tg" style="max-width:280px" aria-label="Filter by tag"><option value="">All tags</option>${TAGS.map((t) => html`<option>${t}</option>`)}</select>
      <button class="btn" id="toowner">${icon('share')} Send to the site owner for publishing</button></div>
    <div id="nl"></div>`);
  draw();
  on(el, 'click', '[data-del]', async (e, t) => { if (await confirmBox('Delete this note?', 'It will be removed from this device.', { ok: 'Delete', danger: true })) { store.update(key(bid), [], (a) => (Array.isArray(a) ? a.filter((n) => String(n?.id) !== t.dataset.del) : [])); draw(); } });
  on(el, 'click', '[data-share]', (e, t) => { const n = allNotes(bid).find((x) => x.id === t.dataset.share); if (n) copyText(asText(n, titleOf(n.lec)), 'Note copied — paste it in your group'); });
  on(el, 'keydown', 'label.btn', (e, t) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); t.querySelector('input').click(); } });
  $('#s', el).addEventListener('input', (e) => { q = e.target.value.toLowerCase(); draw(); });
  $('#tg', el).addEventListener('change', (e) => { tag = e.target.value; draw(); });
  const all = () => allNotes(bid).sort((a, b2) => a.lec.localeCompare(b2.lec)).map((n) => asText(n, titleOf(n.lec))).join('\n\n');
  $('#cp', el).onclick = () => copyText(all() || 'No notes yet');
  $("#toowner", el).onclick = () => copyText(`For B15 Study — doctor’s notes to publish (${b.block.short}):\n\n` + all(), 'Copied. Paste it to the site owner');
  $('#ex', el).onclick = () => download(JSON.stringify({ app: 'b15-study', v: 1, at: new Date().toISOString(), data: { [key(bid)]: JSON.stringify(allNotes(bid)) } }), `B15-${b.block.short}-doctor-notes.json`, 'application/json');
  $('#im', el).onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { const n = store.importAll(await f.text(), { merge: true, only: 'notes:' }); toast(n ? 'Notes merged' : 'Nothing to import'); draw(); }
    catch (ex) { toast(ex.message); }
  };
}
export { esc };
