// The stage for the lab specimens (#/models). Every part is a real mesh from the specimen's pack. The camera is
// described the way the lab photos are: yaw and pitch round a target (yaw 0 = from the front, 90 = from the body's
// right, 180 = from behind; pitch > 0 = from above). Numbered pins stay on their structure while the model turns.
// A left specimen is the right-side geometry mirrored. It knows nothing about anatomy.
import * as THREE from '../../vendor/three.module.min.js';
import { loadBones, KINDS } from './engine.js';

const EXTRA = { organ: '#C9A093', fascia: '#DCD7C8' };
export const KNAME = { bone: 'Bones', muscle: 'Muscles', nerve: 'Nerves', artery: 'Arteries', vein: 'Veins', lig: 'Ligaments and fascia', organ: 'Organs', cart: 'Cartilage' };
export const colourOf = (p) => p.col || KINDS[p.k]?.[1] || EXTRA[p.k] || '#A8B3BD';
const FOV = 24; const TAN = Math.tan((FOV * Math.PI) / 360); const SIN = Math.sin((FOV * Math.PI) / 360);
const THIN = new Set(['nerve', 'artery', 'vein', 'lig']);
const GLOW = new THREE.Color('#7CF2D6');
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export async function createSpecStage(stage, spec, { onPick, onPin, onMove } = {}) {
  const pack = await loadBones(spec.pack, 'spec'); if (!pack) return null;
  const mx = spec.side === 'L' ? -1 : 1; // a left specimen: mirror the geometry, every point and every yaw
  const P = (a) => new THREE.Vector3(a[0] * mx, a[1], a[2]);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  const cv = renderer.domElement; stage.prepend(cv);
  const scene = new THREE.Scene(); const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 400); scene.add(camera);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x56606a, 1.15));
  const key = new THREE.DirectionalLight(0xffffff, 1.9); key.position.set(-0.6, 0.7, 1); camera.add(key); camera.add(key.target); key.target.position.set(0, 0, -1); // the light travels with the camera, so every side is lit like the atlas plates
  const fill = new THREE.DirectionalLight(0xbfd4ff, 0.5); fill.position.set(0.9, -0.2, 1); camera.add(fill); camera.add(fill.target);
  const root = new THREE.Group(); root.scale.x = mx; scene.add(root);
  const twin = spec.both ? new THREE.Group() : null; if (twin) { twin.scale.x = -mx; scene.add(twin); }

  const parts = new Map(); const pickables = []; const all = new THREE.Box3();
  for (const [id, p] of Object.entries(spec.parts)) {
    const b = pack.get(id); if (!b) continue;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(b.pos, 3)); g.setIndex(new THREE.BufferAttribute(b.ix, 1)); g.computeVertexNormals(); g.computeBoundingSphere(); g.computeBoundingBox();
    const col = colourOf(p); const base = p.o ?? 1;
    const mat = new THREE.MeshStandardMaterial({ color: col, roughness: p.k === 'bone' ? 0.8 : 0.55, metalness: 0.02, side: THREE.DoubleSide, transparent: base < 1, opacity: base, emissive: GLOW, emissiveIntensity: 0 });
    const m = new THREE.Mesh(g, mat); m.userData.id = id; root.add(m); pickables.push(m); const meshes = [m];
    if (twin && !p.mid) { const t = new THREE.Mesh(g, mat); t.userData.id = id; twin.add(t); pickables.push(t); meshes.push(t); }
    const c = g.boundingSphere.center.clone(); c.x *= mx; const bb = g.boundingBox.clone(); if (mx < 0) { const a = -bb.max.x; bb.max.x = -bb.min.x; bb.min.x = a; } all.union(bb);
    if (meshes.length > 1) { const b2 = bb.clone(); const a = -b2.max.x; b2.max.x = -b2.min.x; b2.min.x = a; all.union(b2); }
    parts.set(id, { id, p, mat, meshes, base, c, r: g.boundingSphere.radius, state: 1, on: true });
  }
  const centre = all.getCenter(new THREE.Vector3()); const R = all.getSize(new THREE.Vector3()).length() / 2;

  // ---- camera
  const cam = { yaw: 0, pitch: 0, dist: R / SIN, t: centre.clone() };
  let W = 1; let H = 1; let dirty = true; let raf = 0; let tween = null; let dead = false;
  const dirOf = (yaw, pitch) => { const y = (yaw * Math.PI) / 180; const p = (pitch * Math.PI) / 180; return new THREE.Vector3(Math.sin(y) * Math.cos(p), -Math.sin(p), -Math.cos(y) * Math.cos(p)); };
  const fitDist = (half) => half / (TAN * Math.min(1, W / H));
  function place() {
    cam.pitch = clamp(cam.pitch, -89.5, 89.5); cam.dist = clamp(cam.dist, R * 0.05, R * 9);
    const d = dirOf(cam.yaw, cam.pitch); camera.position.copy(cam.t).addScaledVector(d, -cam.dist); camera.up.set(0, 1, 0); camera.lookAt(cam.t);
    camera.near = Math.max(0.02, cam.dist / 60); camera.far = cam.dist + R * 4 + 10; camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
  }
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'reduce';
  function go(to, animate = true) {
    const end = { yaw: to.yaw ?? cam.yaw, pitch: to.pitch ?? cam.pitch, dist: to.dist ?? cam.dist, t: (to.t || cam.t).clone() };
    if (!animate || still) { Object.assign(cam, end); tween = null; dirty = true; settle(); return; }
    let dy = ((end.yaw - cam.yaw) % 360 + 540) % 360 - 180; // the short way round
    tween = { t0: performance.now(), from: { yaw: cam.yaw, pitch: cam.pitch, dist: cam.dist, t: cam.t.clone() }, end, dy }; dirty = true;
  }
  function frame(now) {
    raf = requestAnimationFrame(frame); if (dead) return;
    if (tween) {
      const k = clamp((now - tween.t0) / 520, 0, 1); const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2; const f = tween.from; const t = tween.end;
      cam.yaw = f.yaw + tween.dy * e; cam.pitch = f.pitch + (t.pitch - f.pitch) * e; cam.dist = f.dist * (t.dist / f.dist) ** e; cam.t.lerpVectors(f.t, t.t, e); dirty = true;
      if (k >= 1) { cam.yaw = t.yaw; tween = null; settle(); }
    }
    if (!dirty) return; dirty = false; place(); renderer.render(scene, camera); drawPins();
  }
  function resize() { const w = stage.clientWidth; const h = stage.clientHeight; if (!w || !h) return; W = w; H = h; renderer.setSize(w, h, false); camera.aspect = w / h; dirty = true; }
  const ro = new ResizeObserver(resize); ro.observe(stage); resize();

  // ---- pins: numbered buttons laid over the canvas
  const layer = document.createElement('div'); layer.className = 'spins'; stage.append(layer);
  let pins = []; let settleT = 0;
  function setPins(list) {
    layer.textContent = ''; pins = (list || []).map((q, i) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'spin' + (q.cls ? ' ' + q.cls : ''); b.textContent = q.n; b.dataset.i = i; if (q.title) b.setAttribute('aria-label', q.title);
      layer.append(b); return { ...q, v: P(q.at), b, far: false };
    }); dirty = true; settle();
  }
  const v3 = new THREE.Vector3();
  function drawPins() {
    for (const q of pins) { v3.copy(q.v).project(camera); const out = v3.z > 1 || v3.z < -1; q.b.style.display = out ? 'none' : ''; if (!out) q.b.style.transform = `translate(${((v3.x * 0.5 + 0.5) * W).toFixed(1)}px, ${((-v3.y * 0.5 + 0.5) * H).toFixed(1)}px) translate(-50%, -50%)`; }
  }
  const ray = new THREE.Raycaster();
  const solid = () => pickables.filter((m) => { const s = parts.get(m.userData.id); return s.on && s.state !== 0; });
  // after the model stops moving: a pin whose structure is now behind something else fades
  function settle() {
    clearTimeout(settleT); if (!pins.length) return;
    settleT = setTimeout(() => {
      if (dead) return; if (tween) return; // still flying to a view: the check runs when it lands
      place(); const list = solid(); const o = camera.position;
      for (const q of pins) {
        v3.copy(q.v).sub(o); const len = v3.length(); ray.set(o, v3.normalize()); ray.far = len; ray.near = camera.near;
        const h = ray.intersectObjects(list, false)[0]; q.far = !!h && h.distance < len - 0.3 && !(q.pids || []).includes(h.object.userData.id);
        q.b.classList.toggle('far', q.far);
      }
    }, 140);
  }

  // ---- pointer: one finger turns, two fingers zoom and move, a tap picks
  const ptr = new Map(); let moved = 0; let last = null;
  const pan = (dx, dy) => { const s = (2 * TAN * cam.dist) / H; const d = dirOf(cam.yaw, cam.pitch); const right = new THREE.Vector3().crossVectors(d, new THREE.Vector3(0, 1, 0)).normalize(); const up = new THREE.Vector3().crossVectors(right, d).normalize(); cam.t.addScaledVector(right, -dx * s).addScaledVector(up, dy * s); };
  const pair = () => { const [a, b] = [...ptr.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture?.(e.pointerId); ptr.set(e.pointerId, { x: e.clientX, y: e.clientY, b: e.button, sh: e.shiftKey }); moved = ptr.size > 1 ? 99 : 0; last = ptr.size === 2 ? pair() : null; tween = null; });
  cv.addEventListener('pointermove', (e) => {
    const p = ptr.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x; const dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
    if (ptr.size === 1) { if (p.b === 2 || p.sh) pan(dx, dy); else { cam.yaw += dx * 0.45; cam.pitch += dy * 0.45; } } else if (ptr.size === 2 && last) { const n = pair(); cam.dist *= last.d / Math.max(1, n.d); pan(n.x - last.x, n.y - last.y); last = n; }
    dirty = true; onMove?.();
  });
  const up = (e) => {
    const p = ptr.get(e.pointerId); if (!p) return; ptr.delete(e.pointerId); last = null;
    if (e.type === 'pointerup' && moved < 6 && ptr.size === 0) { const id = pickAt(e.clientX, e.clientY); onPick?.(id); }
    settle();
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', (e) => { e.preventDefault(); tween = null; cam.dist *= Math.exp(clamp(e.deltaY, -120, 120) * 0.0016); dirty = true; settle(); onMove?.(); }, { passive: false });
  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  layer.addEventListener('click', (e) => { const b = e.target.closest('.spin'); if (b) onPin?.(+b.dataset.i); });
  // a thin nerve or vessel is hard to hit with a finger: look a few pixels round the tap and prefer a thin part that lies in front
  function pickAt(cx, cy) {
    const r = cv.getBoundingClientRect(); place(); const list = solid(); let first = null; let thin = null;
    for (const [ox, oy] of [[0, 0], [7, 0], [-7, 0], [0, 7], [0, -7], [5, 5], [-5, 5], [5, -5], [-5, -5]]) {
      ray.setFromCamera(new THREE.Vector2(((cx + ox - r.left) / r.width) * 2 - 1, -((cy + oy - r.top) / r.height) * 2 + 1), camera); ray.near = 0; ray.far = Infinity;
      const h = ray.intersectObjects(list, false)[0]; if (!h) continue; const id = h.object.userData.id;
      if (!ox && !oy) first = { id, d: h.distance }; if (THIN.has(spec.parts[id].k) && (!thin || h.distance < thin.d)) thin = { id, d: h.distance };
    }
    if (first && THIN.has(spec.parts[first.id].k)) return first.id;
    if (thin && (!first || thin.d <= first.d + 0.25)) return thin.id;
    return first?.id ?? null;
  }

  function refresh() {
    for (const s of parts.values()) {
      for (const m of s.meshes) { m.visible = s.on; m.renderOrder = s.state === 0 ? 3 : s.base < 1 ? 2 : 1; }
      const ghost = s.state === 0; s.mat.transparent = ghost || s.base < 1; s.mat.opacity = ghost ? 0.1 : s.base; s.mat.depthWrite = !ghost; s.mat.emissiveIntensity = s.state === 2 ? 0.5 : 0; s.mat.needsUpdate = true;
    }
    dirty = true; settle();
  }
  const boxOf = (ids) => { const b = new THREE.Box3(); for (const id of ids) { const s = parts.get(id); if (s) b.expandByPoint(s.c.clone().addScalar(s.r * 0.6)).expandByPoint(s.c.clone().addScalar(-s.r * 0.6)); } return b; };

  // ---- what a camera would see: the side from which a structure is in plain view (not behind other parts, not its own far side)
  const SEE = 0.12; // how close (in model units) the first thing a ray hits must be to the point for the point to count as seen
  const camFrom = (yaw, pitch, t) => t.clone().addScaledVector(dirOf(yaw, pitch), -R * 2.4);
  function sees(o, pt, ids, list) {
    const d = pt.clone().sub(o); const len = d.length(); ray.set(o, d.normalize()); ray.near = 0; ray.far = len + SEE;
    const h = ray.intersectObjects(list, false)[0]; return !h || (h.distance > len - SEE && (!ids.length || ids.includes(h.object.userData.id) || h.distance > len - SEE / 3));
  }
  function samples(ids, n = 14) {
    const out = [];
    for (const id of ids) { const s = parts.get(id); if (!s) continue; const pos = s.meshes[0].geometry.attributes.position; const k = Math.max(1, Math.floor(pos.count / n));
      for (let i = Math.floor(k / 2); i < pos.count && out.length < n * ids.length; i += k) out.push(new THREE.Vector3(pos.getX(i) * mx, pos.getY(i), pos.getZ(i))); }
    if (out.length > 40) { const step = out.length / 40; return Array.from({ length: 40 }, (_, i) => out[Math.floor(i * step)]); }
    return out;
  }
  const angGap = (a, b) => Math.abs((((a - b) % 360) + 540) % 360 - 180);
  /** the view (world yaw, pitch) that shows a point, or the most of some parts; tried first: `first`; ties go to the view nearest `prefer` */
  function bestView(ids, at, { prefer = cam.yaw, first = null } = {}) {
    place(); const list = solid(); ids = (ids || []).filter((id) => parts.has(id));
    const pts = at ? [P(at)] : samples(ids); if (!pts.length) return null;
    const t = at ? P(at) : boxOf(ids).getCenter(new THREE.Vector3());
    const score = (yaw, pitch) => { const o = camFrom(yaw, pitch, t); let n = 0; for (const p of pts) if (sees(o, p, ids, list)) n++; return n / pts.length; };
    if (first) { const f = score(first.yaw, first.pitch); if (f >= (at ? 1 : 0.5)) return { ...first, frac: f }; }
    let best = null; const tried = [];
    const out = new THREE.Vector3(t.x - centre.x, 0, t.z - centre.z); if (out.length() > R * 0.03) out.normalize(); else out.set(0, 0, 0); // ties go to the side the structure lies on (the back for a posterior one)
    const tryAt = (pitch) => { for (let k = 0; k < 8; k++) { const yaw = Math.round(prefer / 45) * 45 + k * 45; const f = score(yaw, pitch); const sc = f + 0.12 * Math.max(0, -dirOf(yaw, pitch).dot(out)) - angGap(yaw, prefer) / 2000 - Math.abs(pitch) / 1500; tried.push([yaw, pitch, +f.toFixed(2)]); if (!best || sc > best.sc) best = { yaw, pitch, frac: f, sc, tried }; } };
    tryAt(0); if (best.frac < 0.6) { tryAt(35); tryAt(-35); } if (best.frac < 0.3) tryAt(75);
    return best.frac > 0 ? best : null;
  }

  raf = requestAnimationFrame(frame);
  return {
    R, has: (id) => parts.has(id),
    /** which parts are there: fn(id, part) -> true / false */
    show(fn) { for (const s of parts.values()) s.on = !!fn(s.id, s.p); refresh(); },
    /** how each part is drawn: fn(id, part) -> 0 see-through, 1 normal, 2 lit */
    paint(fn) { for (const s of parts.values()) s.state = fn(s.id, s.p); refresh(); },
    /** the camera of a lab view */
    plate(pl, animate = true) { go({ yaw: pl.yaw * mx, pitch: pl.pitch, dist: fitDist(pl.half), t: P(pl.ctr) }, animate); },
    /** the whole specimen, as big as the stage allows (its height and its widest turn both fit) */
    fit(animate = true, yaw = 0, pitch = 0) { const sz = all.getSize(new THREE.Vector3()); const vy = sz.y / 2; const vx = Math.hypot(sz.x, sz.z) / 2; go({ yaw: yaw * mx, pitch, dist: Math.max(vy / TAN, vx / (TAN * (W / H))) * 1.08 + vx * 0.4, t: centre.clone() }, animate); },
    zoom(f) { tween = null; cam.dist *= f; dirty = true; settle(); onMove?.(); },
    turn(yaw, pitch = 0) { go({ yaw: yaw * mx, pitch }); },
    /** bring some parts (or a point) to the middle, turned to the side from which they can be seen best */
    focus(ids, at, { keepView = false, zoom = 1, prefer } = {}) {
      const b = boxOf(ids); const t = at ? P(at) : b.isEmpty() ? centre.clone() : b.getCenter(new THREE.Vector3());
      const half = (at ? R * 0.32 : Math.max(R * 0.3, b.isEmpty() ? R * 0.3 : b.getSize(new THREE.Vector3()).length() * 0.9)) * zoom; const to = { t, dist: fitDist(half) }; // some of what is round it stays in view
      if (!keepView) { const v = bestView(ids, at, { prefer }); if (v) { to.yaw = v.yaw; to.pitch = v.pitch; } }
      go(to); return to;
    },
    bestView, sees: (at, ids, yaw, pitch) => { place(); return sees(camFrom(yaw, pitch, P(at)), P(at), ids || [], solid()); },
    /** is a point in plain view from the camera of a lab view? */
    seenOnPlate(at, ids, pl) { place(); const o = P(pl.ctr).addScaledVector(dirOf(pl.yaw * mx, pl.pitch), -fitDist(pl.half)); return sees(o, P(at), ids || [], solid()); },
    /** look at a point from a given (world) yaw and pitch, as close as a lab view of size `half` */
    look(at, yaw, pitch, half, animate = true) { go({ yaw, pitch, dist: fitDist(half), t: P(at) }, animate); },
    setPins, pinClass(i, cls, on) { pins[i]?.b.classList.toggle(cls, on); }, pinText(i, t) { if (pins[i]) pins[i].b.textContent = t; },
    view: () => ({ yaw: cam.yaw * mx, pitch: cam.pitch }), worldYaw: () => cam.yaw, mx,
    render() { place(); renderer.render(scene, camera); drawPins(); }, canvas: cv,
    destroy() { dead = true; cancelAnimationFrame(raf); clearTimeout(settleT); ro.disconnect(); layer.remove(); scene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); }); renderer.dispose(); cv.remove(); },
  };
}
