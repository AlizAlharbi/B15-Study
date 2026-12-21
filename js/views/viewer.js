// Full-screen image viewer: pinch / double-tap / wheel zoom, one-finger move, swipe and arrow keys for the next picture,
// label covers on lab photos (one cover per label) and numbered pins on drawn plates.
import { html, mount, icon, esc } from '../ui.js';

/**
 * items: [{ src: Promise<string>|string|() => Promise<string> (a function is called only when the picture is shown), cap: string, alt: string,
 *           alt2?: the same kinds (second image e.g. answers),
 *           key?: the lab photo's file name (its labels can then be covered one by one),
 *           pins?: [{ x, y (0..1 of the picture), n: shown number, name, deep? }], lines?: [[x1, y1, x2, y2]] (0..1) }]
 * opts: { start, covers: bool (lab photos: Hide labels button), hidden: start with the labels hidden, names: false = pin names start hidden, title }
 */
export function openViewer(items, opts = {}) {
  let i = opts.start || 0; let showAlt = false;
  let hide = !!opts.hidden; // labels covered (lab photos) or pin names hidden (plates)
  if (items.some((it) => it.pins) && opts.names === false) hide = true;
  let boxesFor = null; let open = new Set(); let sel = -1; let coverW = 28;
  const v = document.createElement('div'); v.className = 'viewer'; v.setAttribute('role', 'dialog'); v.setAttribute('aria-modal', 'true'); v.setAttribute('aria-label', opts.title || 'Image viewer');
  document.body.append(v); document.body.style.overflow = 'hidden';
  const appRoot = document.getElementById('app'); if (appRoot) appRoot.inert = true;
  let closed = false;
  const prevFocus = document.activeElement;
  // Zoom changes the picture's real size inside a scrolling box, so moving a zoomed picture is the browser's own
  // scrolling (one finger, also on iPhone). The box around the picture has the picture's shape, so covers and pins
  // placed in % of it sit on the picture at every size.
  let cleanup = () => {};
  let s = 1; let st = null; let wrap = null; let img = null; let base = null;
  const clampS = (n) => Math.min(8, Math.max(1, n));
  function fitBase() {
    const r = st.getBoundingClientRect(); const nw = img?.naturalWidth; const nh = img?.naturalHeight;
    if (!nw || !nh) { base = { w: r.width, h: r.height }; return; }
    const k = Math.min(r.width / nw, r.height / nh); base = { w: nw * k, h: nh * k };
  }
  function layoutAt(n, cx, cy) { // the point under (cx, cy) on screen stays under it
    if (!st || !wrap) return; if (!base) fitBase(); const r = st.getBoundingClientRect(); if (cx == null) { cx = r.left + r.width / 2; cy = r.top + r.height / 2; }
    const ml = parseFloat(wrap.style.marginLeft) || 0; const mt = parseFloat(wrap.style.marginTop) || 0;
    const px = (st.scrollLeft + cx - r.left - ml) / s; const py = (st.scrollTop + cy - r.top - mt) / s;
    s = clampS(n); const w = base.w * s; const h = base.h * s; const nl = Math.max(0, (r.width - w) / 2); const nt = Math.max(0, (r.height - h) / 2);
    Object.assign(wrap.style, { width: `${w}px`, height: `${h}px`, marginLeft: `${nl}px`, marginTop: `${nt}px` });
    st.scrollLeft = px * s + nl - (cx - r.left); st.scrollTop = py * s + nt - (cy - r.top);
    st.classList.toggle('zoomed', s > 1); const z = v.querySelector('[data-z="0"]'); if (z) z.hidden = s <= 1;
    v.style.setProperty('--vz', String(s));
  }
  const relayout = () => { if (!st) return; const keep = s; fitBase(); s = 1; Object.assign(wrap.style, { width: `${base.w}px`, height: `${base.h}px` }); layoutAt(keep); };

  // ---- labels on lab photos: one cover per label; drawings pasted beside the specimen get one cover each
  const pad = (b, k) => [Math.max(0, b[0] - k), Math.max(0, b[1] - k * 0.8), Math.min(1, b[2] + k), Math.min(1, b[3] + k * 0.8)];
  function coversHTML(it) {
    const bx = it.key && boxesFor ? boxesFor(it.key) : null;
    if (!bx) { // no label map for this picture: plain strips over both sides
      return html`<div data-peek class="vstrip" style="left:0;width:${coverW}%">Tap to peek</div><div data-peek class="vstrip" style="right:0;width:${coverW}%">Tap to peek</div>`;
    }
    const pos = (b) => `left:${b[0] * 100}%;top:${b[1] * 100}%;width:${(b[2] - b[0]) * 100}%;height:${(b[3] - b[1]) * 100}%`;
    return html`${bx.labels.map((b, j) => html`<button class="lcov${open.has('l' + j) ? ' open' : ''}" data-lc="l${j}" style="${pos(pad(b, 0.004))}" aria-label="${open.has('l' + j) ? 'Hide this label again' : 'Show this label'}"></button>`)}${bx.refs.map((b, j) => html`<button class="lcov ref${open.has('r' + j) ? ' open' : ''}" data-lc="r${j}" style="${pos(b)}"><span>Atlas drawing<br><small>tap to show</small></span></button>`)}`;
  }
  const labelCount = (it) => (it.key && boxesFor ? boxesFor(it.key)?.labels.length || 0 : 0);
  function capHTML(it) {
    const help = html`<span class="vhelp">Pinch or double-tap to zoom, drag to move${items.length > 1 ? ', swipe for the next' : ''}</span>`;
    if (it.pins) {
      const p = it.pins[sel];
      return html`<div class="vpinbar">${p ? html`<button class="btn icon-btn" data-pn="-1" aria-label="Previous number">${icon('left')}</button><div class="vpinname"><b>${p.n}</b> ${hide && !open.has('p' + sel) ? html`<button class="btn sm" data-pshow>Show the name</button>` : html`<span>${p.name}</span>${p.deep ? html` <i class="small">deep</i>` : ''}`}</div><button class="btn icon-btn" data-pn="1" aria-label="Next number">${icon('right')}</button>` : html`<div class="vpinname muted">Tap a number to ${hide ? 'check it' : 'see its name'}, or <button class="btn sm" data-pn="1">start at 1</button></div>`}</div><div>${it.cap || ''} · ${help}</div>${navRow()}`;
    }
    const n = labelCount(it);
    const tools = opts.covers && hide ? (n ? html`<div class="vcovbar"><span>${[...open].filter((k) => k[0] === 'l').length} of ${n} labels checked · tap a box to check it</span><button class="btn sm" data-all="1">Show all</button><button class="btn sm" data-all="0">Cover all again</button></div>` : html`<label class="vcovbar">Cover width <input type="range" min="10" max="45" value="${coverW}" data-cw style="width:140px"></label>`) : '';
    return html`${tools}<div>${it.cap || ''} · ${help}</div>${navRow()}`;
  }
  const navRow = () => (items.length > 1 ? html`<div class="vnavrow"><button class="btn sm" data-n="-1">${icon('left')} Previous</button><span>${i + 1} of ${items.length}</span><button class="btn sm" data-n="1">Next ${icon('right')}</button></div>` : '');
  function drawOverlay() {
    const it = items[i]; const ov = v.querySelector('#vov'); const cap = v.querySelector('#vcap'); if (!ov) return;
    if (it.pins) {
      mount(ov, html`<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${(it.lines || []).map((l) => html`<line x1="${l[0] * 100}" y1="${l[1] * 100}" x2="${l[2] * 100}" y2="${l[3] * 100}"/>`)}</svg>${it.pins.map((p, j) => html`<button class="vpin${p.deep ? ' deep' : ''}${j === sel ? ' sel' : ''}" data-pin="${j}" style="left:${p.x * 100}%;top:${p.y * 100}%" aria-label="Number ${p.n}">${p.n}</button>`)}`);
    } else mount(ov, opts.covers && hide ? coversHTML(it) : '');
    mount(cap, capHTML(it));
  }
  function fitPins(it) { // a plate opens on its numbers, not on the white around the model
    const xs = it.pins.map((p) => p.x); const ys = it.pins.map((p) => p.y); const r = st.getBoundingClientRect();
    const x0 = Math.max(0, Math.min(...xs) - 0.05); const x1 = Math.min(1, Math.max(...xs) + 0.05); const y0 = Math.max(0, Math.min(...ys) - 0.05); const y1 = Math.min(1, Math.max(...ys) + 0.05);
    const n = clampS(Math.min(4, r.width / ((x1 - x0) * base.w), r.height / ((y1 - y0) * base.h))); if (n < 1.15) return;
    layoutAt(n); const ml = parseFloat(wrap.style.marginLeft) || 0; const mt = parseFloat(wrap.style.marginTop) || 0;
    st.scrollLeft = ml + ((x0 + x1) / 2) * base.w * s - r.width / 2; st.scrollTop = mt + ((y0 + y1) / 2) * base.h * s - r.height / 2;
  }
  function pickPin(j) {
    const it = items[i]; if (!it.pins?.length) return; sel = (j + it.pins.length) % it.pins.length; drawOverlay();
    const b = v.querySelector(`.vpin[data-pin="${sel}"]`); if (b && s > 1) { const r = b.getBoundingClientRect(); const R = st.getBoundingClientRect(); if (r.left < R.left || r.right > R.right || r.top < R.top || r.bottom > R.bottom) st.scrollBy({ left: r.left - R.left - R.width / 2, top: r.top - R.top - R.height / 2, behavior: 'smooth' }); }
  }

  async function draw() {
    const it = items[i]; s = 1; base = null; sel = -1; open = new Set();
    const hasCovers = opts.covers; const hasPins = !!it.pins;
    mount(v, html`<div class="vbar"><button class="btn icon-btn" data-x aria-label="Close">${icon('x')}</button><b style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${opts.title || ''} ${items.length > 1 ? `· ${i + 1}/${items.length}` : ''}</b>
      ${it.alt2 ? html`<button class="btn sm" data-alt aria-pressed="${showAlt}">${icon('eye')} ${showAlt ? 'Hide answers' : 'Show answers'}</button>` : ''}
      ${hasCovers ? html`<button class="btn sm" data-cover aria-pressed="${hide}">${icon('eye')} ${hide ? 'Show labels' : 'Hide labels'}</button>` : ''}
      ${hasPins ? html`<button class="btn sm" data-names aria-pressed="${hide}">${icon('eye')} ${hide ? 'Show names' : 'Hide names'}</button>` : ''}
      <button class="btn icon-btn" data-z="0" aria-label="Back to the whole picture" hidden>1:1</button><button class="btn icon-btn" data-z="1" aria-label="Zoom in">${icon('plus')}</button><button class="btn icon-btn" data-z="-1" aria-label="Zoom out"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14"/></svg></button></div>
      <div class="vbox"><div class="stage" id="vstage"><div class="vwrap"><img id="vimg" alt="${it.alt || ''}" draggable="false"><div class="vov${hasPins ? ' pins' : ''}" id="vov"></div></div></div>
        ${items.length > 1 ? html`<button class="btn icon-btn vnav" data-n="-1" aria-label="Previous" style="left:8px">${icon('left')}</button><button class="btn icon-btn vnav" data-n="1" aria-label="Next" style="right:8px">${icon('right')}</button>` : ''}</div>
      <div class="cap" id="vcap"></div>`);
    img = v.querySelector('#vimg'); st = v.querySelector('#vstage'); wrap = v.querySelector('.vwrap');
    v.querySelector('[data-x]').focus();
    if (hasCovers && !boxesFor) { try { ({ boxesFor } = await import('../lab3d/photoboxes.js')); } catch { /* strips instead */ } if (closed || items[i] !== it) return; }
    drawOverlay();
    const want = showAlt && it.alt2 ? it.alt2 : it.src; st.classList.add('loading'); wrap.classList.remove('ready');
    img.onload = () => { if (closed || items[i] !== it) return; fitBase(); s = 1; Object.assign(wrap.style, { width: `${base.w}px`, height: `${base.h}px` }); layoutAt(1); if (it.pins?.length) fitPins(it); wrap.classList.add('ready'); st.classList.remove('loading'); };
    try { const u = await (typeof want === 'function' ? want() : want); if (closed || items[i] !== it) return; img.src = u; } catch { img.alt = 'Could not load the image. Check your connection and try again.'; st.classList.remove('loading'); } // a picture is fetched only when it is shown
  }
  function close() { if (closed) return; closed = true; cleanup(); window.removeEventListener('hashchange', close); v.remove(); document.body.style.overflow = ''; if (appRoot) appRoot.inert = false; document.removeEventListener('keydown', key); prevFocus?.focus?.(); }
  const move = (d) => { i = (i + d + items.length) % items.length; showAlt = false; draw(); };
  const key = (e) => {
    if (e.key === 'Escape') close(); else if (e.target.matches?.('input')) return;
    else if (items[i].pins && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); pickPin(sel + (e.key === 'ArrowDown' ? 1 : -1)); }
    else if (e.key === 'ArrowRight') move(1); else if (e.key === 'ArrowLeft') move(-1);
  };
  document.addEventListener('keydown', key); window.addEventListener('hashchange', close);
  v.addEventListener('click', (e) => {
    const t = e.target.closest('button,[data-peek]'); if (!t) return;
    if (t.hasAttribute('data-x')) close();
    else if (t.dataset.n) move(+t.dataset.n);
    else if (t.hasAttribute('data-alt')) { showAlt = !showAlt; draw(); }
    else if (t.hasAttribute('data-cover') || t.hasAttribute('data-names')) { hide = !hide; open = new Set(); t.setAttribute('aria-pressed', String(hide)); t.lastChild.textContent = t.hasAttribute('data-cover') ? (hide ? ' Show labels' : ' Hide labels') : (hide ? ' Show names' : ' Hide names'); drawOverlay(); }
    else if (t.dataset.lc) { const k = t.dataset.lc; if (open.has(k)) open.delete(k); else open.add(k); t.classList.toggle('open', open.has(k)); t.setAttribute('aria-label', open.has(k) ? 'Hide this label again' : 'Show this label'); mount(v.querySelector('#vcap'), capHTML(items[i])); }
    else if (t.dataset.all) { const bx = boxesFor?.(items[i].key); open = new Set(t.dataset.all === '1' && bx ? [...bx.labels.map((_, j) => 'l' + j), ...bx.refs.map((_, j) => 'r' + j)] : []); drawOverlay(); }
    else if (t.dataset.pin) { const j = +t.dataset.pin; if (j === sel && hide) open.add('p' + j); pickPin(j); }
    else if (t.dataset.pn) pickPin(sel < 0 ? 0 : sel + +t.dataset.pn);
    else if (t.hasAttribute('data-pshow')) { open.add('p' + sel); drawOverlay(); }
    else if (t.hasAttribute('data-peek')) { t.style.transition = 'opacity .2s'; t.style.opacity = t.style.opacity === '0' ? '1' : '0'; }
    else if (t.dataset.z) layoutAt(t.dataset.z === '0' ? 1 : s * (t.dataset.z === '1' ? 1.6 : 1 / 1.6));
  });
  v.addEventListener('input', (e) => { if (e.target.matches('[data-cw]')) { coverW = +e.target.value; v.querySelectorAll('[data-peek]').forEach((p) => { p.style.width = coverW + '%'; }); } });
  // gestures: pinch (two fingers) and double tap set the size; one finger scrolls a zoomed picture natively, or swipes to the next one
  const onStage = (t) => !!t.closest?.('.vbox') && !t.closest('button');
  const onMark = (t) => !!t.closest?.('.lcov,.vpin,[data-peek]');
  const list = (tl) => Array.from(tl, (t) => ({ id: t.identifier, x: t.clientX, y: t.clientY }));
  let pinch = null; let one = null; let lastTap = 0;
  v.addEventListener('touchstart', (e) => {
    if (!e.target.closest?.('.vbox') || e.target.closest('.vnav')) return; const T = list(e.touches);
    if (T.length >= 2) { const [a, b] = T; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, s }; one = null; e.preventDefault(); }
    else if (T.length === 1) { one = { ...T[0], t: Date.now(), s, mark: onMark(e.target) }; pinch = null; }
  }, { passive: false });
  v.addEventListener('touchmove', (e) => {
    if (!pinch) return; const T = list(e.touches); if (T.length < 2) return; e.preventDefault();
    const [a, b] = T; layoutAt(pinch.s * (Math.hypot(a.x - b.x, a.y - b.y) / pinch.d), (a.x + b.x) / 2, (a.y + b.y) / 2);
  }, { passive: false });
  const tend = (e) => {
    if (pinch) { if (e.touches.length < 2) pinch = null; return; }
    const t = e.changedTouches && e.changedTouches[0]; if (!one || !t) return; const dx = t.clientX - one.x; const dy = t.clientY - one.y; const dt = Date.now() - one.t; const was = one; one = null;
    if (was.s === 1 && s === 1 && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) && dt < 900 && items.length > 1) { move(dx < 0 ? 1 : -1); return; }
    if (was.mark) { lastTap = 0; return; } // a tap on a cover or a pin is its own action, never half of a double tap
    if (Math.hypot(dx, dy) < 12 && dt < 300) { if (Date.now() - lastTap < 330) { lastTap = 0; e.preventDefault(); layoutAt(s > 1 ? 1 : 2.5, t.clientX, t.clientY); } else lastTap = Date.now(); }
  };
  v.addEventListener('touchend', tend, { passive: false }); v.addEventListener('touchcancel', () => { pinch = null; one = null; });
  for (const g of ['gesturestart', 'gesturechange', 'gestureend']) v.addEventListener(g, (e) => e.preventDefault()); // Safari's own page zoom
  // a mouse drags a zoomed picture; the wheel zooms where it points
  let drag = null;
  v.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse' || !onStage(e.target) || onMark(e.target) || s <= 1) return; drag = { x: e.clientX, y: e.clientY, l: st.scrollLeft, t: st.scrollTop }; e.preventDefault(); });
  const dmove = (e) => { if (!drag || closed) return; st.scrollLeft = drag.l - (e.clientX - drag.x); st.scrollTop = drag.t - (e.clientY - drag.y); };
  const dup = () => { drag = null; };
  window.addEventListener('pointermove', dmove); window.addEventListener('pointerup', dup);
  v.addEventListener('wheel', (e) => { if (!onStage(e.target)) return; e.preventDefault(); layoutAt(s * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX, e.clientY); }, { passive: false });
  v.addEventListener('dblclick', (e) => { if (!onStage(e.target) || onMark(e.target)) return; layoutAt(s > 1 ? 1 : 2.5, e.clientX, e.clientY); });
  window.addEventListener('resize', relayout);
  cleanup = () => { window.removeEventListener('pointermove', dmove); window.removeEventListener('pointerup', dup); window.removeEventListener('resize', relayout); };
  draw();
  return close;
}
export { esc };
