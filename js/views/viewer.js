// Full-screen image viewer: pinch / wheel zoom, drag to pan, swipe and arrow keys to move, optional label covers.
import { html, mount, icon, esc } from '../ui.js';

/**
 * items: [{ src: Promise<string>|string|() => Promise<string> (a function is called only when the picture is shown), cap: string, alt: string, alt2?: the same kinds (second image e.g. answers) }]
 * opts: { start, covers: bool, title }
 */
export function openViewer(items, opts = {}) {
  let i = opts.start || 0; let showAlt = false; let cover = opts.covers ? 0 : -1; let coverW = 28;
  const v = document.createElement('div'); v.className = 'viewer'; v.setAttribute('role', 'dialog'); v.setAttribute('aria-modal', 'true'); v.setAttribute('aria-label', opts.title || 'Image viewer');
  document.body.append(v); document.body.style.overflow = 'hidden';
  const appRoot = document.getElementById('app'); if (appRoot) appRoot.inert = true;
  let closed = false;
  const prevFocus = document.activeElement;
  // Zoom changes the picture's real size inside a scrolling box, so moving a zoomed picture is the browser's own
  // scrolling (it always works with one finger, also on iPhone); pinch, double tap, the wheel and the +/− buttons set the size.
  let cleanup = () => {};
  let s = 1; let st = null; let wrap = null;
  const clampS = (n) => Math.min(8, Math.max(1, n));
  function layoutAt(n, cx, cy) { // the point under (cx, cy) on screen stays under it
    if (!st || !wrap) return; const r = st.getBoundingClientRect(); if (cx == null) { cx = r.left + r.width / 2; cy = r.top + r.height / 2; }
    const px = (st.scrollLeft + cx - r.left) / s; const py = (st.scrollTop + cy - r.top) / s;
    s = clampS(n); wrap.style.width = `${r.width * s}px`; wrap.style.height = `${r.height * s}px`;
    st.scrollLeft = px * s - (cx - r.left); st.scrollTop = py * s - (cy - r.top);
    st.classList.toggle('zoomed', s > 1); const z = v.querySelector('[data-z="0"]'); if (z) z.hidden = s <= 1;
  }
  async function draw() {
    const it = items[i]; s = 1;
    mount(v, html`<div class="vbar"><button class="btn icon-btn" data-x aria-label="Close">${icon('x')}</button><b style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${opts.title || ''} ${items.length > 1 ? `· ${i + 1}/${items.length}` : ''}</b>
      ${it.alt2 ? html`<button class="btn sm" data-alt aria-pressed="${showAlt}">${icon('eye')} ${showAlt ? 'Hide answers' : 'Show answers'}</button>` : ''}
      ${cover >= 0 ? html`<button class="btn sm" data-cover aria-pressed="${cover === 1}">${cover ? 'Show labels' : 'Hide labels'}</button>` : ''}
      <button class="btn icon-btn" data-z="0" aria-label="Back to the whole picture" hidden>1:1</button><button class="btn icon-btn" data-z="1" aria-label="Zoom in">${icon('plus')}</button><button class="btn icon-btn" data-z="-1" aria-label="Zoom out"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14"/></svg></button></div>
      <div class="vbox"><div class="stage" id="vstage"><div class="vwrap"><img id="vimg" alt="${it.alt || ''}" draggable="false"></div></div>
        ${cover === 1 ? html`<div data-peek style="position:absolute;inset:0 auto 0 0;width:${coverW}%;background:rgba(245,247,248,.97);display:grid;place-items:center;color:#334;font-weight:650;cursor:pointer">Tap to peek</div><div data-peek style="position:absolute;inset:0 0 0 auto;width:${coverW}%;background:rgba(245,247,248,.97);display:grid;place-items:center;color:#334;font-weight:650;cursor:pointer">Tap to peek</div>` : ''}
        ${items.length > 1 ? html`<button class="btn icon-btn vnav" data-n="-1" aria-label="Previous" style="left:8px">${icon('left')}</button><button class="btn icon-btn vnav" data-n="1" aria-label="Next" style="right:8px">${icon('right')}</button>` : ''}</div>
      <div class="cap">${it.cap || ''}${cover === 1 ? html` <label style="display:inline-flex;gap:8px;align-items:center;margin-inline-start:12px">Cover width <input type="range" min="10" max="45" value="${coverW}" data-cw style="width:140px"></label>` : ''}<span class="vhelp"> · Pinch or double-tap to zoom, drag to move${items.length > 1 ? ', swipe for the next' : ''}</span></div>`);
    const img = v.querySelector('#vimg'); st = v.querySelector('#vstage'); wrap = v.querySelector('.vwrap');
    v.querySelector('[data-x]').focus();
    const want = showAlt && it.alt2 ? it.alt2 : it.src; st.classList.add('loading');
    try { const u = await (typeof want === 'function' ? want() : want); if (closed || items[i] !== it) return; img.src = u; } catch { img.alt = 'Could not load the image. Check your connection and try again.'; } // a picture is fetched only when it is shown
    st.classList.remove('loading');
  }
  function close() { if (closed) return; closed = true; cleanup(); window.removeEventListener('hashchange', close); v.remove(); document.body.style.overflow = ''; if (appRoot) appRoot.inert = false; document.removeEventListener('keydown', key); prevFocus?.focus?.(); }
  const move = (d) => { i = (i + d + items.length) % items.length; showAlt = false; draw(); };
  const key = (e) => { if (e.key === 'Escape') close(); else if (e.target.matches?.('input')) return; else if (e.key === 'ArrowRight') move(1); else if (e.key === 'ArrowLeft') move(-1); };
  document.addEventListener('keydown', key); window.addEventListener('hashchange', close);
  v.addEventListener('click', (e) => {
    const t = e.target.closest('button,[data-peek]'); if (!t) return;
    if (t.hasAttribute('data-x')) close();
    else if (t.dataset.n) move(+t.dataset.n);
    else if (t.hasAttribute('data-alt')) { showAlt = !showAlt; draw(); }
    else if (t.hasAttribute('data-cover')) { cover = cover === 1 ? 0 : 1; draw(); }
    else if (t.hasAttribute('data-peek')) { t.style.transition = 'opacity .2s'; t.style.opacity = t.style.opacity === '0' ? '1' : '0'; }
    else if (t.dataset.z) layoutAt(t.dataset.z === '0' ? 1 : s * (t.dataset.z === '1' ? 1.6 : 1 / 1.6));
  });
  v.addEventListener('input', (e) => { if (e.target.matches('[data-cw]')) { coverW = +e.target.value; v.querySelectorAll('[data-peek]').forEach((p) => { p.style.width = coverW + '%'; }); } });
  // gestures: pinch (two fingers) and double tap set the size; one finger scrolls a zoomed picture natively, or swipes to the next one
  const onStage = (t) => !!t.closest?.('.vbox') && !t.closest('button');
  const list = (tl) => Array.from(tl, (t) => ({ id: t.identifier, x: t.clientX, y: t.clientY }));
  let pinch = null; let one = null; let lastTap = 0;
  v.addEventListener('touchstart', (e) => {
    if (!onStage(e.target)) return; const T = list(e.touches);
    if (T.length >= 2) { const [a, b] = T; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, s }; one = null; e.preventDefault(); }
    else if (T.length === 1) { one = { ...T[0], t: Date.now(), s }; pinch = null; }
  }, { passive: false });
  v.addEventListener('touchmove', (e) => {
    if (!pinch) return; const T = list(e.touches); if (T.length < 2) return; e.preventDefault();
    const [a, b] = T; layoutAt(pinch.s * (Math.hypot(a.x - b.x, a.y - b.y) / pinch.d), (a.x + b.x) / 2, (a.y + b.y) / 2);
  }, { passive: false });
  const tend = (e) => {
    if (pinch) { if (e.touches.length < 2) pinch = null; return; }
    const t = e.changedTouches && e.changedTouches[0]; if (!one || !t) return; const dx = t.clientX - one.x; const dy = t.clientY - one.y; const dt = Date.now() - one.t; const was = one; one = null;
    if (was.s === 1 && s === 1 && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) && dt < 900 && items.length > 1) { move(dx < 0 ? 1 : -1); return; }
    if (Math.hypot(dx, dy) < 12 && dt < 300) { if (Date.now() - lastTap < 330) { lastTap = 0; e.preventDefault(); layoutAt(s > 1 ? 1 : 2.5, t.clientX, t.clientY); } else lastTap = Date.now(); }
  };
  v.addEventListener('touchend', tend, { passive: false }); v.addEventListener('touchcancel', () => { pinch = null; one = null; });
  for (const g of ['gesturestart', 'gesturechange', 'gestureend']) v.addEventListener(g, (e) => e.preventDefault()); // Safari's own page zoom
  // a mouse drags a zoomed picture; the wheel zooms where it points
  let drag = null;
  v.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse' || !onStage(e.target) || e.target.closest('[data-peek]') || s <= 1) return; drag = { x: e.clientX, y: e.clientY, l: st.scrollLeft, t: st.scrollTop }; e.preventDefault(); });
  const dmove = (e) => { if (!drag || closed) return; st.scrollLeft = drag.l - (e.clientX - drag.x); st.scrollTop = drag.t - (e.clientY - drag.y); };
  const dup = () => { drag = null; };
  window.addEventListener('pointermove', dmove); window.addEventListener('pointerup', dup);
  v.addEventListener('wheel', (e) => { if (!onStage(e.target)) return; e.preventDefault(); layoutAt(s * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX, e.clientY); }, { passive: false });
  v.addEventListener('dblclick', (e) => { if (!onStage(e.target)) return; layoutAt(s > 1 ? 1 : 2.5, e.clientX, e.clientY); });
  const onResize = () => { if (s > 1) layoutAt(s); };
  window.addEventListener('resize', onResize);
  cleanup = () => { window.removeEventListener('pointermove', dmove); window.removeEventListener('pointerup', dup); window.removeEventListener('resize', onResize); };
  draw();
  return close;
}
export { esc };
