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

export async function render(el, rest = []) {
  const b = await block(); const bid = b.block.id;
  if (rest[0] !== 'mine') return board(el, b);
  const titleOf = (c) => b.lectures.find((l) => l.code === c)?.title || c;
  let q = ''; let tag = '';
  function draw() {
    const ns = allNotes(bid).filter((n) => (!q || (n.text + titleOf(n.lec)).toLowerCase().includes(q)) && (!tag || n.tags?.includes(tag))).sort((a, b2) => b2.updated - a.updated);
    mount($('#nl', el), ns.length ? html`<div class="stack">${ns.map((n) => html`<article class="card"><div class="spread"><a href="#/lecture/${encodeURIComponent(n.lec)}"><b>${n.lec} · ${titleOf(n.lec)}</b></a><span class="muted small">${fmtDay(n.date)}</span></div>
      <div class="row" style="margin:6px 0">${(n.tags || []).map((t) => html`<span class="pill warn">${t}</span>`)}</div><p style="white-space:pre-wrap;margin:0">${n.text}</p>
      <div class="row end" style="margin-top:8px"><button class="btn ghost sm" data-share="${n.id}">${icon('share')} Share</button><a class="btn ghost sm" href="#/lecture/${encodeURIComponent(n.lec)}">Edit in lecture</a><button class="btn ghost sm danger" data-del="${n.id}" aria-label="Delete note">${icon('trash')}</button></div></article>`)}</div>`
      : html`<div class="empty"><h3>No notes yet</h3><p>Open any lecture and add what your doctor stressed. Notes stay on this device.</p><a class="btn primary" href="#/lectures">Go to lectures</a></div>`);
  }
  mount(el, html`${tabs('mine')}<div class="spread"><h1>My notes</h1><div class="row">
      <button class="btn" id="cp">${icon('copy')} Copy all</button><button class="btn" id="ex">${icon('dl')} Export</button>
      <label class="btn" tabindex="0">${icon('up')} Import from a classmate<input type="file" id="im" accept="application/json,.json" hidden></label></div></div>
    <p class="muted">Your private notes on what doctors emphasised. They stay with your account. To share one with the batch, post it on the <a href="#/my-notes">batch board</a>.</p>
    <div class="row" style="margin:12px 0"><input type="search" id="s" placeholder="Search notes…" style="max-width:360px" aria-label="Search notes">
      <select id="tg" style="max-width:280px" aria-label="Filter by tag"><option value="">All tags</option>${TAGS.map((t) => html`<option>${t}</option>`)}</select>
      </div>
    <div id="nl"></div>`);
  draw();
  on(el, 'click', '[data-del]', async (e, t) => { if (await confirmBox('Delete this note?', 'It will be removed from this device.', { ok: 'Delete', danger: true })) { store.update(key(bid), [], (a) => (Array.isArray(a) ? a.filter((n) => String(n?.id) !== t.dataset.del) : [])); draw(); } });
  on(el, 'click', '[data-share]', (e, t) => { const n = allNotes(bid).find((x) => x.id === t.dataset.share); if (n) copyText(asText(n, titleOf(n.lec)), 'Note copied — paste it in your group'); });
  on(el, 'keydown', 'label.btn', (e, t) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); t.querySelector('input').click(); } });
  $('#s', el).addEventListener('input', (e) => { q = e.target.value.toLowerCase(); draw(); });
  $('#tg', el).addEventListener('change', (e) => { tag = e.target.value; draw(); });
  const all = () => allNotes(bid).sort((a, b2) => a.lec.localeCompare(b2.lec)).map((n) => asText(n, titleOf(n.lec))).join('\n\n');
  $('#cp', el).onclick = () => copyText(all() || 'No notes yet');
  $('#ex', el).onclick = () => download(JSON.stringify({ app: 'b15-study', v: 1, at: new Date().toISOString(), data: { [key(bid)]: JSON.stringify(allNotes(bid)) } }), `B15-${b.block.short}-doctor-notes.json`, 'application/json');
  $('#im', el).onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { const n = store.importAll(await f.text(), { merge: true, only: 'notes:' }); toast(n ? 'Notes merged' : 'Nothing to import'); draw(); }
    catch (ex) { toast(ex.message); }
  };
}

const tabs = (cur) => html`<div class="seg" role="group" style="margin:8px 0 4px"><a class="btn sm ${cur === 'board' ? 'primary' : 'ghost'}" href="#/my-notes">${icon('users')} Batch board</a><a class="btn sm ${cur === 'mine' ? 'primary' : 'ghost'}" href="#/my-notes/mine">${icon('note')} My notes</a></div>`;

/** The batch board: anyone in the batch adds what a doctor stressed; everyone sees it within seconds. Notes are
 *  locked with the site's content key before they leave the device, so only students can read them. */
async function board(el, b) {
  const N = await import('../net.js');
  const titleOf = (c) => b.lectures.find((l) => l.code === c)?.title || c;
  const lecs = b.lectures.filter((l) => /^\d/.test(l.code));
  let list = null; let lec = ''; let q = ''; let tags = new Set(); let sig = '';
  const draw = () => {
    const rows = (list || []).filter((n) => (!lec || n.lec === lec) && (!q || `${n.x} ${n.n} ${titleOf(n.lec)}`.toLowerCase().includes(q)));
    mount($('#bl', el), list == null ? html`<div class="note warn">The board needs the internet and your account. Check the connection.</div>`
      : rows.length ? html`<div class="stack">${rows.map((n) => html`<article class="card dncard"><div class="spread"><a href="#/lecture/${encodeURIComponent(n.lec)}"><b>${n.lec} · ${titleOf(n.lec)}</b></a><span class="muted small">${n.n || 'A student'} · ${ago(n.t)}</span></div>
          ${n.tags?.length ? html`<div class="row" style="margin:6px 0">${n.tags.map((t) => html`<span class="pill warn">${t}</span>`)}</div>` : ''}<p style="white-space:pre-wrap;margin:6px 0 0">${n.x}</p>
          <div class="row end" style="margin-top:8px"><button class="btn ghost sm" data-keep="${n.id}">${icon('plus')} Add to my notes</button>${N.boardMine(n.id) ? html`<button class="btn ghost sm danger" data-rm="${n.id}">${icon('trash')} Remove</button>` : ''}</div></article>`)}</div>`
      : html`<div class="empty"><h3>Nothing here yet</h3><p>Be the first: add what the doctor stressed in class.</p></div>`);
  };
  const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : fmtDay(new Date(t).toISOString().slice(0, 10)); };
  mount(el, html`${tabs('board')}<div class="phead"><h1>Doctor’s notes</h1><p class="muted">The batch's shared board: what each doctor stressed, what will come, corrections to the slides. Anyone in the batch can add a note, and new notes appear for everyone within seconds. Only students can read them.</p></div>
    <form class="card stack" id="bf"><div class="grid2"><label class="field">Lecture<select id="bfl" required><option value="">Choose…</option>${lecs.map((l) => html`<option value="${l.code}">${l.code} ${l.title}</option>`)}</select></label><label class="field">Your name (shown)<input id="bfn" maxlength="30" value="${store.settings().name || ''}"></label></div>
      <label class="field">What the doctor said<textarea id="bfx" rows="3" maxlength="4000" required placeholder="e.g. Dr. said the carpal tunnel contents will come in the exam"></textarea></label>
      <div class="chips" role="group" aria-label="Tags">${TAGS.map((t) => html`<button type="button" class="chip" data-btag="${t}" aria-pressed="false">${t}</button>`)}</div>
      <div class="row end"><span class="small muted" id="bfm"></span><button class="btn primary">${icon('send')} Post to the batch</button></div></form>
    <div class="row section" style="margin-bottom:10px"><select id="bll" style="max-width:340px" aria-label="Lecture"><option value="">All lectures</option>${lecs.map((l) => html`<option value="${l.code}">${l.code} ${l.title}</option>`)}</select><input type="search" id="bls" placeholder="Search the board…" style="max-width:300px"><span class="pill ok" title="Updates by itself">● Live</span></div>
    <div id="bl"><p class="muted">Loading the board…</p></div>`);
  const refresh = async (full) => { const l = await N.boardList(full).catch(() => null); if (l == null && list) return; const sg = (l || []).map((n) => n.id).join(); if (sg === sig && list) return; sig = sg; list = l; draw(); };
  await refresh(); const poll = setInterval(() => { if (!document.hidden) refresh(); }, 15000);
  on(el, 'click', '[data-btag]', (e, t) => { const v = t.dataset.btag; if (tags.has(v)) tags.delete(v); else tags.add(v); t.setAttribute('aria-pressed', String(tags.has(v))); });
  $('#bf', el).addEventListener('submit', async (e) => {
    e.preventDefault(); const lc = $('#bfl', el).value; const x = $('#bfx', el).value.trim(); if (!lc || !x) return toast('Choose the lecture and write the note.');
    const bt = e.submitter || $('#bf button.primary', el); bt.disabled = true; $('#bfm', el).textContent = 'Posting…';
    try { const n = $('#bfn', el).value.trim(); if (n) store.saveSettings({ name: n }); await N.boardAdd({ n, lec: lc, x, tags: [...tags] }); $('#bfx', el).value = ''; tags = new Set(); el.querySelectorAll('[data-btag]').forEach((c) => c.setAttribute('aria-pressed', 'false')); $('#bfm', el).textContent = 'Posted.'; sig = ''; await refresh(true); }
    catch (ex) { $('#bfm', el).textContent = ex.code === 'denied' ? 'The board is not switched on yet.' : 'Could not post. Check the connection.'; }
    bt.disabled = false;
  });
  $('#bll', el).addEventListener('change', (e) => { lec = e.target.value; draw(); });
  $('#bls', el).addEventListener('input', (e) => { q = e.target.value.toLowerCase(); draw(); });
  on(el, 'click', '[data-rm]', async (e, t) => { if (!(await confirmBox('Remove your note from the board?', 'Nobody will see it any more.', { ok: 'Remove', danger: true }))) return; try { await N.boardRemove(t.dataset.rm); sig = ''; await refresh(true); } catch { toast('Could not remove it.'); } });
  on(el, 'click', '[data-keep]', (e, t) => { const n = list.find((x) => x.id === t.dataset.keep); if (!n) return; store.update(key(b.block.id), [], (a) => [...(Array.isArray(a) ? a : []), { id: store.uid(), lec: n.lec, text: n.x, tags: n.tags || [], date: localISO(), updated: Date.now() }]); toast('Added to your notes'); });
  return () => clearInterval(poll);
}
export { esc };
