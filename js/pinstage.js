// A lab photo with arrows on it (OSPE pin drill, mock OSPE). The arrow is thin and touches the exact spot with its tip; it
// comes in from the white background by the shortest way, so it covers as little of the specimen as possible, and it keeps
// its size on the screen at every zoom. One finger moves a zoomed photo (native scrolling), two fingers, the wheel, a
// double tap or the buttons zoom, exactly as in the photo viewer.
import * as D from './data.js';
import { icon, mount, html } from './ui.js';

const NS = 'http://www.w3.org/2000/svg';
const LINE = { q: '#0B57FF', x: '#C2410C', n: '#0B57FF' }; // q = asked, x = what the student said, n = name shown

// Which part of a photo is the specimen: a small map (1 = specimen), read from the photo once.
const maps = new Map();
function bodyMap(img, key) {
  if (maps.has(key)) return maps.get(key);
  let m = null;
  try {
    const k = 220 / Math.max(img.naturalWidth, img.naturalHeight); const w = Math.max(8, Math.round(img.naturalWidth * k)); const h = Math.max(8, Math.round(img.naturalHeight * k));
    const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h).data; const a = new Uint8Array(w * h);
    for (let i = 0; i < a.length; i++) a[i] = Math.min(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) < 236 ? 1 : 0;
    m = { w, h, a };
  } catch { m = null; } // the arrow then takes a fixed length
  maps.set(key, m); return m;
}
/** How far (in map cells) the specimen goes on from (x, y) in a direction; a gap thinner than 7 cells is still specimen. */
function outTo(m, x, y, dx, dy) {
  let gap = 0; const max = m.w + m.h;
  for (let t = 1; t < max; t++) {
    const X = Math.round(x + dx * t); const Y = Math.round(y + dy * t);
    if (X < 0 || Y < 0 || X >= m.w || Y >= m.h) return t - gap;
    if (m.a[Y * m.w + X]) gap = 0; else if (++gap >= 7) return t - gap;
  }
  return max;
}

/**
 * host: an empty element. photo: { img: name in the content, w, h, alt }.
 * opts: { others: [{x, y}] pins the arrow should not run over, tools: false = no buttons, word: what the hide button calls the marks, onDot(i), onArrow(on) }
 */
export function pinStage(host, photo, opts = {}) {
  const word = opts.word || 'arrow'; host.classList.add('pst');
  mount(host, html`<div class="pst-box" tabindex="0" role="group" aria-label="${photo.alt || 'Lab photo'}. Pinch, scroll or double-tap to zoom."><div class="pst-wrap"><img alt="${photo.alt || 'Lab photo'}" draggable="false"></div></div>
    ${opts.tools === false ? '' : html`<div class="pst-tools"><button type="button" class="btn sm" data-ps="arrow" aria-pressed="true" title="Show or hide the ${word} (A)">${icon('eye')} <span>Hide ${word}</span></button><button type="button" class="btn sm" data-ps="whole" title="Whole photo or closer (W)">${icon('zoom')} <span>Closer</span></button><span class="pst-z"><button type="button" class="btn sm icon-btn" data-ps="out" aria-label="Zoom out"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M5 12h14"/></svg></button><button type="button" class="btn sm icon-btn" data-ps="in" aria-label="Zoom in">${icon('plus')}</button></span></div>`}`);
  const box = host.querySelector('.pst-box'); const wrap = host.querySelector('.pst-wrap'); const img = host.querySelector('img');
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('class', 'pst-ov'); svg.setAttribute('aria-hidden', 'true'); wrap.append(svg);
  let s = 1; let base = null; let arrows = []; let dots = []; let show = true; let pulse = false; let focus = null; let whole = true; let dead = false; let map = null; let ready = false; let raf = 0;
  const MAX = 9;

  function fit() { const r = box.getBoundingClientRect(); const k = Math.min(r.width / photo.w, r.height / photo.h) || 1; base = { w: photo.w * k, h: photo.h * k, bw: r.width, bh: r.height }; }
  function at(n, cx, cy) { // the point under (cx, cy) on the screen stays where it is
    if (!base) fit(); const r = box.getBoundingClientRect(); if (cx == null) { cx = r.left + r.width / 2; cy = r.top + r.height / 2; }
    const ml = parseFloat(wrap.style.marginLeft) || 0; const mt = parseFloat(wrap.style.marginTop) || 0;
    const px = (box.scrollLeft + cx - r.left - ml) / s; const py = (box.scrollTop + cy - r.top - mt) / s;
    size(n); box.scrollLeft = px * s + parseFloat(wrap.style.marginLeft) - (cx - r.left); box.scrollTop = py * s + parseFloat(wrap.style.marginTop) - (cy - r.top); paint();
  }
  function size(n) {
    s = Math.min(MAX, Math.max(1, n)); const w = base.w * s; const h = base.h * s;
    Object.assign(wrap.style, { width: `${w}px`, height: `${h}px`, marginLeft: `${Math.max(0, (base.bw - w) / 2)}px`, marginTop: `${Math.max(0, (base.bh - h) / 2)}px` });
    box.classList.toggle('zoomed', w > base.bw + 1 || h > base.bh + 1);
  }
  /** Close enough to see the spot, far enough to know where on the limb it is. */
  function closer(p, k0) {
    fit(); const wide = Math.max(base.bw * 0.94 / base.w, 1.5); size(k0 || Math.min(3.4, Math.max(1.5, wide)));
    box.scrollLeft = p.x * base.w * s - base.bw / 2; box.scrollTop = p.y * base.h * s - base.bh / 2; whole = false; label(); paint();
  }
  function all() { fit(); size(1); box.scrollLeft = 0; box.scrollTop = 0; whole = true; label(); paint(); }
  function label() { const b = host.querySelector('[data-ps="whole"] span'); if (b) b.textContent = whole ? 'Closer' : 'Whole photo'; }

  // ---- arrows
  const el = (n, a) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); return e; };
  function aim(p, W, H) { // the direction the arrow comes from, and its length on the screen
    const ml = parseFloat(wrap.style.marginLeft) || 0; const mt = parseFloat(wrap.style.marginTop) || 0;
    const vx0 = box.scrollLeft - ml + 6; const vy0 = box.scrollTop - mt + 6; const vx1 = vx0 + base.bw - 12; const vy1 = vy0 + base.bh - 12; // what is on the screen
    const x = p.x * W; const y = p.y * H; const inView = x > vx0 && x < vx1 && y > vy0 && y < vy1;
    const near = [...(opts.others || []), ...arrows.filter((a) => a !== p)].map((o) => [o.x * W, o.y * H]).filter(([a, b]) => Math.hypot(a - x, b - y) > 7);
    let best = null;
    const own = p.a == null ? null : p.a * Math.PI / 180; // a photo with a full background: the side was chosen by hand
    for (let i = 0; i < 32; i++) {
      const t = (i / 32) * Math.PI * 2; const dx = Math.cos(t); const dy = Math.sin(t);
      const out = map ? outTo(map, p.x * map.w, p.y * map.h, dx, dy) * (W / map.w) : 60;
      const len = own != null ? Math.max(62, Math.min(96, base.w * 0.16)) : out < 120 ? Math.max(58, out + 34) : 84; const ex = x + dx * len; const ey = y + dy * len;
      let cost = own != null ? Math.abs(Math.atan2(Math.sin(t - own), Math.cos(t - own))) * 40 : Math.min(out, 130) + Math.abs(Math.sin(t) + 0.5) * 3;
      if (inView && (ex < vx0 || ex > vx1 || ey < vy0 || ey > vy1)) cost += 160;
      for (const [a, b] of near) { const k = Math.max(0, Math.min(len, (a - x) * dx + (b - y) * dy)); const d = Math.hypot(a - x - dx * k, b - y - dy * k); if (d < 11) cost += (11 - d) * 4; }
      if (!best || cost < best.cost) best = { cost, dx, dy, len };
    }
    return best;
  }
  function arrow(p, W, H) {
    const c = LINE[p.c || 'q']; const { dx, dy, len } = aim(p, W, H); const x = p.x * W; const y = p.y * H; const g = el('g', { class: 'pst-a' });
    const head = 12; const hw = 4.6; const bx = x + dx * head; const by = y + dy * head; const tx = x + dx * len; const ty = y + dy * len;
    const tri = `M${x} ${y}L${bx - dy * hw} ${by + dx * hw}L${bx + dy * hw} ${by - dx * hw}Z`; const l = { x1: bx, y1: by, x2: tx, y2: ty };
    g.append(el('line', { ...l, stroke: '#fff', 'stroke-width': 5.4, 'stroke-linecap': 'round', opacity: 0.92 }), el('path', { d: tri, fill: '#fff', stroke: '#fff', 'stroke-width': 3.4, 'stroke-linejoin': 'round', opacity: 0.92 }),
      el('line', { ...l, stroke: c, 'stroke-width': 2.6, 'stroke-linecap': 'round' }), el('path', { d: tri, fill: c }));
    if (p.t) { // a letter in a circle, or a name, at the far end: never on the spot itself
      const one = p.t.length === 1;
      if (one) { g.append(el('circle', { cx: tx + dx * 11, cy: ty + dy * 11, r: 12, fill: c, stroke: '#fff', 'stroke-width': 2 })); const t = el('text', { x: tx + dx * 11, y: ty + dy * 11 + 5, 'text-anchor': 'middle', class: 'pst-l' }); t.textContent = p.t; g.append(t); }
      else {
        const wide = p.t.length * 7.2 + 14; const ml = parseFloat(wrap.style.marginLeft) || 0; const lo = box.scrollLeft - ml + 4; const hi = lo + base.bw - 8;
        let lx = dx > 0.35 ? tx + 4 : dx < -0.35 ? tx - wide - 4 : tx - wide / 2; if (wide < hi - lo) lx = Math.min(hi - wide, Math.max(lo, lx)); const lt = box.scrollTop - (parseFloat(wrap.style.marginTop) || 0); const ly = Math.min(lt + base.bh - 16, Math.max(lt + 16, ty + dy * 13));
        g.append(el('rect', { x: lx, y: ly - 11, width: wide, height: 22, rx: 6, fill: c, stroke: '#fff', 'stroke-width': 1.5 })); const t = el('text', { x: lx + wide / 2, y: ly + 4.5, 'text-anchor': 'middle', class: 'pst-n' }); t.textContent = p.t; g.append(t);
      }
    }
    return g;
  }
  function paint() {
    if (!base || dead) return; const W = base.w * s; const H = base.h * s; svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.replaceChildren();
    if (!ready) return;
    if (show) dots.forEach((d) => { svg.append(el('circle', { cx: d.x * W, cy: d.y * H, r: d.on ? 6.5 : 5.5, class: `pst-d ${d.c || ''}${d.on ? ' on' : ''}` })); if (d.n) { const a = d.side || (d.side = aimDot(d, W, H)); const t = el('text', { x: d.x * W + a[0] * 14, y: d.y * H + a[1] * 14 + 4, 'text-anchor': 'middle', class: 'pst-k' }); t.textContent = d.n; svg.append(t); } });
    if (show) for (const a of arrows) svg.append(arrow(a, W, H));
    if (show && pulse) for (const a of arrows) if ((a.c || 'q') !== 'x') svg.append(el('circle', { cx: a.x * W, cy: a.y * H, r: 16, class: 'pst-p' }));
  }
  function aimDot(d, W, H) { // the side of a dot with the most room, for its number
    let best = [1, 0]; let far = -1;
    for (let i = 0; i < 8; i++) { const t = (i / 8) * Math.PI * 2; const v = [Math.cos(t), Math.sin(t)]; const x = d.x * W + v[0] * 14; const y = d.y * H + v[1] * 14; let m = 99; for (const o of dots) if (o !== d) m = Math.min(m, Math.hypot(o.x * W - x, o.y * H - y)); if (m > far + 0.5) { far = m; best = v; } }
    return best;
  }
  const soon = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(paint); };
  function toggle(on = !show) { show = on; const b = host.querySelector('[data-ps="arrow"]'); if (b) { b.setAttribute('aria-pressed', String(show)); b.querySelector('span').textContent = show ? `Hide ${word}` : `Show ${word}`; } paint(); opts.onArrow?.(show); }
  function flip() { if (whole) closer(focus || { x: 0.5, y: 0.5 }); else all(); }

  // ---- moving and zooming
  host.addEventListener('click', (e) => {
    const b = e.target.closest('[data-ps]'); if (!b) return; const k = b.dataset.ps;
    if (k === 'arrow') toggle(); else if (k === 'whole') flip(); else { const z = k === 'in' ? 1.5 : 1 / 1.5; const c = k === 'in' && focus && s < 1.6 ? focus : null; if (c) closer(c, s * z); else at(s * z); whole = s <= 1.01; label(); }
  });
  box.addEventListener('wheel', (e) => { if (!e.ctrlKey && (opts.tools === false || (e.deltaY > 0 && s <= 1))) return; e.preventDefault(); at(s * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0022)), e.clientX, e.clientY); whole = s <= 1.01; label(); }, { passive: false });
  let pinch = null; const span = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY); const mid = (t) => [(t[0].clientX + t[1].clientX) / 2, (t[0].clientY + t[1].clientY) / 2];
  box.addEventListener('touchstart', (e) => { if (e.touches.length === 2) { e.preventDefault(); pinch = { d: span(e.touches), s, m: mid(e.touches) }; } }, { passive: false });
  box.addEventListener('touchmove', (e) => { if (pinch && e.touches.length === 2) { e.preventDefault(); const m = mid(e.touches); box.scrollLeft -= m[0] - pinch.m[0]; box.scrollTop -= m[1] - pinch.m[1]; pinch.m = m; at(pinch.s * span(e.touches) / pinch.d, m[0], m[1]); whole = s <= 1.01; label(); } }, { passive: false });
  box.addEventListener('touchend', (e) => { if (e.touches.length < 2) pinch = null; });
  let drag = null; let moved = false; let last = 0; let lastAt = null;
  box.addEventListener('pointerdown', (e) => { moved = false; if (e.pointerType === 'mouse' && e.button === 0) { drag = { x: e.clientX, y: e.clientY, l: box.scrollLeft, t: box.scrollTop }; box.setPointerCapture(e.pointerId); } });
  box.addEventListener('pointermove', (e) => { if (!drag) return; const dx = e.clientX - drag.x; const dy = e.clientY - drag.y; if (Math.hypot(dx, dy) > 4) moved = true; if (moved) { box.scrollLeft = drag.l - dx; box.scrollTop = drag.t - dy; } });
  const drop = () => { drag = null; }; box.addEventListener('pointerup', drop); box.addEventListener('pointercancel', drop);
  box.addEventListener('click', (e) => {
    if (moved) return; const r = wrap.getBoundingClientRect(); const x = e.clientX - r.left; const y = e.clientY - r.top;
    if (dots.length && opts.onDot) { let hit = -1; let near = 26; dots.forEach((d, i) => { const g = Math.hypot(d.x * r.width - x, d.y * r.height - y); if (g < near) { near = g; hit = i; } }); if (hit >= 0) { last = 0; return opts.onDot(hit); } }
    const now = Date.now(); if (now - last < 340 && lastAt && Math.hypot(e.clientX - lastAt[0], e.clientY - lastAt[1]) < 30) { last = 0; if (s > 1.9) all(); else { at(s * 2.2, e.clientX, e.clientY); whole = false; label(); } } else { last = now; lastAt = [e.clientX, e.clientY]; }
  });
  let first = true; const ro = new ResizeObserver(() => { if (first) { first = false; return; } if (whole || !focus) all(); else closer(focus, s); }); ro.observe(box);

  fit(); size(1);
  const loaded = D.imgURL(photo.img).then((u) => new Promise((ok) => { img.onload = () => ok(true); img.onerror = () => ok(false); img.src = u; })).catch(() => false).then((good) => {
    if (dead) return; ready = true; host.classList.add('ready');
    if (!good) { host.classList.add('off'); const n = document.createElement('p'); n.className = 'pst-off'; n.textContent = 'The photo could not be loaded. Check your connection.'; box.append(n); }
    else map = bodyMap(img, photo.img); paint();
  });

  return {
    el: host, loaded, toggle, whole: flip, arrowOn: () => show,
    /** arrows: [{ x, y, c: 'q'|'x'|'n', t: a letter or a name }]; close: go near the first one */
    arrows(list, { near = false, ring = false } = {}) { arrows = list; pulse = ring; focus = list[0] || focus; 
      if (near && list.length === 1) closer(list[0]);
      else if (near && list.length > 1) { // near both of them
        fit(); const [a, b] = list; const k = Math.min(base.bw * 0.56 / Math.max(1, Math.abs(a.x - b.x) * base.w), base.bh * 0.5 / Math.max(1, Math.abs(a.y - b.y) * base.h), Math.max(base.bw * 0.94 / base.w, 1.5), 3);
        focus = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; if (k > 1.1) closer(focus, k); else all();
      } else paint();
    },
    dots(list) { dots = list; paint(); }, repaint: soon, all, go(p, z) { focus = p; closer(p, z); },
    destroy() { dead = true; ro.disconnect(); cancelAnimationFrame(raf); host.replaceChildren(); },
  };
}
