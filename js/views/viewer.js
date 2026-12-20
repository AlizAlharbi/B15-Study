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
  let s = 1, x = 0, y = 0; const pts = new Map(); let start = null;

  function apply(img) { img.style.transform = `translate(${x}px, ${y}px) scale(${s})`; }
  async function draw() {
    const it = items[i]; s = 1; x = 0; y = 0;
    mount(v, html`<div class="vbar"><button class="btn icon-btn" data-x aria-label="Close">${icon('x')}</button><b style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${opts.title || ''} ${items.length > 1 ? `· ${i + 1}/${items.length}` : ''}</b>
      ${it.alt2 ? html`<button class="btn sm" data-alt aria-pressed="${showAlt}">${icon('eye')} ${showAlt ? 'Hide answers' : 'Show answers'}</button>` : ''}
      ${cover >= 0 ? html`<button class="btn sm" data-cover aria-pressed="${cover === 1}">${cover ? 'Show labels' : 'Hide labels'}</button>` : ''}
      <button class="btn icon-btn" data-z="1" aria-label="Zoom in">${icon('plus')}</button><button class="btn icon-btn" data-z="-1" aria-label="Zoom out"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14"/></svg></button></div>
      <div class="stage" id="stage"><img id="vimg" alt="${it.alt || ''}" draggable="false">
        ${cover === 1 ? html`<div data-peek style="position:absolute;inset:0 auto 0 0;width:${coverW}%;background:rgba(245,247,248,.97);display:grid;place-items:center;color:#334;font-weight:650;cursor:pointer">Tap to peek</div><div data-peek style="position:absolute;inset:0 0 0 auto;width:${coverW}%;background:rgba(245,247,248,.97);display:grid;place-items:center;color:#334;font-weight:650;cursor:pointer">Tap to peek</div>` : ''}
        ${items.length > 1 ? html`<button class="btn icon-btn" data-n="-1" aria-label="Previous" style="position:absolute;left:8px;top:50%;background:rgba(0,0,0,.45);color:#fff;border:0">${icon('left')}</button><button class="btn icon-btn" data-n="1" aria-label="Next" style="position:absolute;right:8px;top:50%;background:rgba(0,0,0,.45);color:#fff;border:0">${icon('right')}</button>` : ''}</div>
      <div class="cap">${it.cap || ''}${cover === 1 ? html` <label style="display:inline-flex;gap:8px;align-items:center;margin-inline-start:12px">Cover width <input type="range" min="10" max="45" value="${coverW}" data-cw style="width:140px"></label>` : ''}</div>`);
    const img = v.querySelector('#vimg');
    v.querySelector('[data-x]').focus();
    const want = showAlt && it.alt2 ? it.alt2 : it.src; img.closest('.stage')?.classList.add('loading');
    try { const u = await (typeof want === 'function' ? want() : want); if (closed || items[i] !== it) return; img.src = u; } catch { img.alt = 'Could not load the image. Check your connection and try again.'; } // a picture is fetched only when it is shown
    img.closest('.stage')?.classList.remove('loading');
    apply(img);
  }
  function close() { if (closed) return; closed = true; window.removeEventListener('hashchange', close); v.remove(); document.body.style.overflow = ''; if (appRoot) appRoot.inert = false; document.removeEventListener('keydown', key); prevFocus?.focus?.(); }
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
    else if (t.dataset.z) { s = Math.min(8, Math.max(1, s * (t.dataset.z === '1' ? 1.5 : 1 / 1.5))); if (s === 1) { x = 0; y = 0; } apply(v.querySelector('#vimg')); }
  });
  v.addEventListener('input', (e) => { if (e.target.matches('[data-cw]')) { coverW = +e.target.value; v.querySelectorAll('[data-peek]').forEach((p) => { p.style.width = coverW + '%'; }); } });
  // gestures on the stage
  v.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('#stage') || e.target.closest('button,[data-peek]')) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); e.target.setPointerCapture?.(e.pointerId);
    start = { s, x, y, pts: new Map(pts), t: Date.now() };
  });
  v.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId) || !start) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); const img = v.querySelector('#vimg'); if (!img) return;
    const a = [...pts.values()], b = [...start.pts.values()];
    if (a.length >= 2 && b.length >= 2) {
      const d = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
      s = Math.min(8, Math.max(1, start.s * (d(a[0], a[1]) / d(b[0], b[1]))));
    } else if (s > 1) { x = start.x + (a[0].x - b[0].x); y = start.y + (a[0].y - b[0].y); }
    apply(img);
  });
  const up = (e) => {
    if (!pts.has(e.pointerId)) return;
    const p0 = start?.pts.get(e.pointerId); const p = pts.get(e.pointerId); pts.delete(e.pointerId);
    if (p0 && start && start.s === 1 && s === 1 && start.pts.size === 1) {
      const dx = p.x - p0.x; if (Math.abs(dx) > 60 && Date.now() - start.t < 600) move(dx < 0 ? 1 : -1);
    }
    if (!pts.size) start = null; else start = { s, x, y, pts: new Map(pts), t: Date.now() };
  };
  v.addEventListener('pointerup', up); v.addEventListener('pointercancel', up);
  v.addEventListener('wheel', (e) => { if (!e.target.closest('#stage')) return; e.preventDefault(); s = Math.min(8, Math.max(1, s * (e.deltaY < 0 ? 1.15 : 1 / 1.15))); if (s === 1) { x = 0; y = 0; } apply(v.querySelector('#vimg')); }, { passive: false });
  v.addEventListener('dblclick', (e) => { if (!e.target.closest('#stage')) return; s = s > 1 ? 1 : 2.5; x = 0; y = 0; apply(v.querySelector('#vimg')); });
  draw();
  return close;
}
export { esc };
