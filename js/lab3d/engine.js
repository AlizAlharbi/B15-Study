// A small 3D stage for anatomy models that are described as data (see scenes.js).
// Each model is a list of parts; each part is one or more simple shapes (a swept tube with a changing
// cross-section, an ellipsoid, a box, a lathe, a flat polygon). The stage turns, zooms, picks, dims,
// highlights and labels the parts. It knows nothing about anatomy.
import * as THREE from '../../vendor/three.module.min.js';

export const KINDS = {
  bone: ['Bones', '#E8DDBE'], muscle: ['Muscles', '#B8544C'], tendon: ['Tendons', '#D8D2BC'], lig: ['Ligaments', '#7FB2CF'],
  nerve: ['Nerves', '#F2C230'], artery: ['Arteries', '#E03A3A'], vein: ['Veins', '#3F74E0'], lymph: ['Lymph', '#37B26C'],
  disc: ['Discs', '#6FB7B0'], cart: ['Cartilage', '#9FD3E6'], space: ['Spaces', '#34D399'], other: ['Other', '#A8B3BD'],
};
export const colorOf = (p) => p.color || KINDS[p.kind]?.[1] || '#A8B3BD';

export function webglOK() { try { const c = document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'))); } catch { return false; } }

const V = (p) => new THREE.Vector3(p[0], p[1], p[2]);

// Real bone meshes (BodyParts3D, CC BY 4.0), one small pack per model, made by build/bones3d.py.
// Pack: 'B3D1', header length, header JSON, then per bone its points (16-bit, spread over its box) and triangles.
const PACKS = new Map();
export function loadBones(id, dir = 'bones') {
  const key = `${dir}/${id}`;
  if (!PACKS.has(key)) PACKS.set(key, (async () => {
    try {
      const r = await fetch(`vendor/${dir}/${id}.bin`); if (!r.ok) return null;
      const buf = await r.arrayBuffer(); const dv = new DataView(buf);
      if (String.fromCharCode(...new Uint8Array(buf, 0, 4)) !== 'B3D1') return null;
      const hl = dv.getUint32(4, true); const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, hl)));
      let off = 8 + hl; const out = new Map(); const pad = (n) => n + ((4 - (n % 4)) % 4);
      for (const b of head.parts) {
        const q = new Uint16Array(buf, off, b.nv * 3); off += pad(b.nv * 6);
        const ix = b.i32 ? new Uint32Array(buf, off, b.nf * 3) : new Uint16Array(buf, off, b.nf * 3); off += pad(b.nf * 3 * (b.i32 ? 4 : 2));
        const pos = new Float32Array(b.nv * 3); for (let i = 0; i < pos.length; i++) pos[i] = b.min[i % 3] + (q[i] / 65535) * b.size[i % 3];
        out.set(b.name, { pos, ix });
      }
      return out;
    } catch { return null; }
  })());
  return PACKS.get(key);
}
const boneGeo = (b) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(b.pos.slice(), 3)); g.setIndex(new THREE.BufferAttribute(b.ix.slice(), 1)); g.computeVertexNormals(); return g; };
// value of a number-or-list along 0..1 (lists are spread evenly and joined by straight lines)
const along = (a, t) => { if (typeof a === 'number') return a; const x = t * (a.length - 1); const i = Math.min(a.length - 2, Math.floor(x)); return a[i] + (a[i + 1] - a[i]) * (x - i); };

/** A tube along a smooth curve. r = half-thickness, w = half-width (defaults to r); both may change along the curve.
 *  flat = the direction in which the band is thin (keeps a flat band from twisting). */
function sweep({ pts, r = 0.2, w, flat, seg, sides = 16, closed = false, tension = 0.5 }) {
  const curve = new THREE.CatmullRomCurve3(pts.map(V), closed, 'catmullrom', tension);
  const n = seg || Math.max(16, pts.length * 12);
  const pos = []; const idx = [];
  const ref = flat ? V(flat).normalize() : null;
  let N = new THREE.Vector3(); const T = new THREE.Vector3(); const B = new THREE.Vector3(); const P = new THREE.Vector3();
  for (let i = 0; i <= n; i++) {
    const t = i / n; curve.getPoint(t, P); curve.getTangent(t, T).normalize();
    if (ref) N.copy(ref).addScaledVector(T, -ref.dot(T));
    else if (i === 0) { N.set(Math.abs(T.y) < 0.9 ? 0 : 1, Math.abs(T.y) < 0.9 ? 1 : 0, 0); N.addScaledVector(T, -N.dot(T)); }
    else N.addScaledVector(T, -N.dot(T));
    if (N.lengthSq() < 1e-8) N.set(1, 0, 0).addScaledVector(T, -T.x);
    N.normalize(); B.crossVectors(T, N).normalize();
    const ry = along(r, t); const rx = along(w ?? r, t);
    for (let j = 0; j < sides; j++) { const a = (j / sides) * Math.PI * 2; const c = Math.cos(a) * ry; const s = Math.sin(a) * rx; pos.push(P.x + N.x * c + B.x * s, P.y + N.y * c + B.y * s, P.z + N.z * c + B.z * s); }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < sides; j++) { const a = i * sides + j; const b = i * sides + ((j + 1) % sides); const c = a + sides; const d = b + sides; idx.push(a, c, b, b, c, d); }
  if (!closed) { // end caps
    for (const [ring, t, flip] of [[0, 0, true], [n, 1, false]]) { curve.getPoint(t, P); const ci = pos.length / 3; pos.push(P.x, P.y, P.z); for (let j = 0; j < sides; j++) { const a = ring * sides + j; const b = ring * sides + ((j + 1) % sides); if (flip) idx.push(ci, a, b); else idx.push(ci, b, a); } }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

function place(g, s) {
  if (s.rot) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(s.rot[0], s.rot[1], s.rot[2])));
  if (s.at) g.translate(s.at[0], s.at[1], s.at[2]);
  return g;
}

export function geometry(s) {
  if (s.pts && !s.poly) return sweep(s);
  if (s.ell) { const g = new THREE.SphereGeometry(1, 28, 20); g.scale(s.ell[0], s.ell[1], s.ell[2]); return place(g, s); }
  if (s.box) { const g = new THREE.BoxGeometry(s.box[0], s.box[1], s.box[2], 2, 2, 2); return place(g, s); }
  if (s.lathe) { const g = new THREE.LatheGeometry(s.lathe.map(([x, y]) => new THREE.Vector2(x, y)), s.sides || 32); if (s.squash) g.scale(s.squash[0], 1, s.squash[1]); g.computeVertexNormals(); return place(g, s); }
  if (s.poly) { // a flat (or gently bent) sheet through the given corner points
    const c = s.poly.reduce((a, p) => [a[0] + p[0] / s.poly.length, a[1] + p[1] / s.poly.length, a[2] + p[2] / s.poly.length], [0, 0, 0]);
    const pos = [...c]; const idx = []; s.poly.forEach((p) => pos.push(...p)); s.poly.forEach((p, i) => idx.push(0, i + 1, ((i + 1) % s.poly.length) + 1));
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
  }
  throw new Error('unknown shape');
}

/** Mounts a model into `stage`. Returns the controls the page needs. */
export function createStage(stage, model, { onPick, bones } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  stage.prepend(renderer.domElement);
  const scene = new THREE.Scene(); const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 400);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x26323c, 1.5));
  const key = new THREE.DirectionalLight(0xffffff, 1.7); key.position.set(5, 9, 14); scene.add(key);
  const rim = new THREE.DirectionalLight(0x9fc4ff, 0.6); rim.position.set(-8, 4, -10); scene.add(rim);
  const root = new THREE.Group(); const inner = new THREE.Group(); root.add(inner); scene.add(root);

  const parts = new Map(); const labels = []; const pickables = [];
  for (const p of model.parts) {
    const col = colorOf(p); const base = p.opacity ?? 1;
    const mat = new THREE.MeshStandardMaterial({ color: col, roughness: p.kind === 'bone' ? 0.75 : 0.5, metalness: 0.03, transparent: true, opacity: base, emissive: new THREE.Color(col), emissiveIntensity: p.em ?? 0.06, side: p.kind === 'space' || p.sheet ? THREE.DoubleSide : THREE.FrontSide, depthWrite: base > 0.6 });
    const g = new THREE.Group(); const box = new THREE.Box3();
    // a real bone takes the place of the drawn one when its pack is there
    const real = [].concat(p.mesh || []).filter((n) => bones?.has(n));
    if (real.length) mat.side = THREE.DoubleSide;
    for (const s of real.length ? [...real.map((n) => ({ bone: bones.get(n) })), ...p.shapes.filter((x) => x.keep)] : p.shapes) {
      const geo = s.bone ? boneGeo(s.bone) : geometry(s); const m = new THREE.Mesh(geo, mat); m.userData.id = p.id; g.add(m); geo.computeBoundingBox(); box.union(geo.boundingBox);
      if (p.pick !== false) {
        // thin tubes get a fatter invisible twin, so a finger can hit them
        const thin = s.pts && !s.poly && Math.max(...[].concat(s.r ?? 0.2)) < 0.3 && Math.max(...[].concat(s.w ?? s.r ?? 0.2)) < 0.3;
        if (thin) { const pm = new THREE.Mesh(sweep({ ...s, r: 0.36, w: 0.36, sides: 8 }), new THREE.MeshBasicMaterial({ visible: false })); pm.userData.id = p.id; g.add(pm); pickables.push(pm); } else pickables.push(m);
      }
    }
    g.renderOrder = base < 1 ? 2 : 1; inner.add(g);
    parts.set(p.id, { p, g, mat, base, col, box });
    if (p.label !== false && g.children.length) { const d = document.createElement('div'); d.className = 'lbl'; d.textContent = p.short || p.name; stage.append(d); labels.push({ d, id: p.id, at: p.label ? V(p.label) : box.getCenter(new THREE.Vector3()) }); }
  }
  // centre the model and choose a distance that fits it
  if (model.turn) inner.rotation.set(model.turn[0], model.turn[1], model.turn[2]); // lay the model the way it reads best on a tall screen
  inner.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(inner); const ctr = bb.getCenter(new THREE.Vector3()); inner.position.copy(ctr).multiplyScalar(-1);
  const radius = bb.getSize(new THREE.Vector3()).length() / 2;
  // distance at which a sphere of this radius just fills a square view (the frame loop widens it for tall, narrow stages)
  const fit = (radius * (model.view?.fit ?? 0.9)) / Math.sin((36 * Math.PI) / 360);
  const home = { x: model.view?.x ?? -0.15, y: model.view?.y ?? 0.3, dist: fit };
  const rot = { x: home.x, y: home.y }; let dist = home.dist; let showLabels = true; let dirty = true; let raf = 0; let spin = 0;
  const minD = radius * (model.view?.near ?? 1.1); const maxD = radius * 7;
  const pan = new THREE.Vector3(); const centres = new Map();

  const v = new THREE.Vector3();
  function frame() {
    raf = requestAnimationFrame(frame);
    const w = stage.clientWidth; const h = stage.clientHeight; if (!w || !h) return;
    if (renderer.domElement.width !== Math.round(w * renderer.getPixelRatio()) || renderer.domElement.height !== Math.round(h * renderer.getPixelRatio())) { renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); dirty = true; }
    if (!dirty) return; dirty = false;
    root.rotation.set(rot.x, rot.y, 0); inner.position.copy(ctr).multiplyScalar(-1).sub(pan);
    camera.position.set(0, 0, dist / Math.min(1, (w / h) * (model.view?.wide ?? 1))); camera.lookAt(0, 0, 0);
    renderer.render(scene, camera); root.updateMatrixWorld();
    // labels: glowing parts first, then in the model's own order; a label that would cover another one waits
    const placed = [];
    for (const L of [...labels].sort((a, b) => (parts.get(b.id).glow ? 1 : 0) - (parts.get(a.id).glow ? 1 : 0))) {
      const pr = parts.get(L.id); const on = showLabels && pr.g.visible && pr.mat.opacity > 0.3 && !pr.hideLabel;
      if (!on) { L.d.style.display = 'none'; continue; }
      v.copy(L.at).applyMatrix4(inner.matrixWorld).project(camera);
      const x = ((v.x + 1) / 2) * w; const y = ((1 - v.y) / 2) * h; L.w ||= L.d.offsetWidth || L.d.textContent.length * 7; const hw = L.w / 2 + 4;
      const box = [x - hw, y - 30, x + hw, y - 8];
      const clash = v.z >= 1 || x < 4 || x > w - 4 || y < 14 || y > h || placed.some((q) => box[0] < q[2] && box[2] > q[0] && box[1] < q[3] && box[3] > q[1]);
      if (clash) { L.d.style.display = 'none'; continue; }
      placed.push(box); L.d.style.display = ''; L.d.style.left = `${x}px`; L.d.style.top = `${y}px`;
    }
  }
  const redraw = () => { dirty = true; };
  frame();

  // drag to turn, pinch or wheel to zoom, tap to pick
  const cv = renderer.domElement; const pts = new Map(); let moved = 0; let pinch0 = 0; let dist0 = dist;
  const ray = new THREE.Raycaster(); const ndc = new THREE.Vector2();
  const stopSpin = () => { if (spin) cancelAnimationFrame(spin); spin = 0; };
  cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; stopSpin(); if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch0 = Math.hypot(a[0] - b[0], a[1] - b[1]); dist0 = dist; } });
  cv.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return; const [px, py] = pts.get(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]);
    const dx = e.clientX - px; const dy = e.clientY - py;
    if (pts.size === 1 && (e.shiftKey || e.buttons === 2)) { moved += Math.abs(dx) + Math.abs(dy); slide(dx, dy); }
    else if (pts.size === 1) { moved += Math.abs(dx) + Math.abs(dy); rot.y += dx * 0.008; rot.x = Math.max(-1.5, Math.min(1.5, rot.x + dy * 0.008)); redraw(); }
    else if (pts.size === 2) { const [a, b] = [...pts.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]); dist = Math.max(minD, Math.min(maxD, dist0 * (pinch0 / Math.max(1, d)))); slide(dx / 2, dy / 2); moved = 99; redraw(); }
  });
  cv.addEventListener('pointerup', (e) => { if (pts.size === 1 && moved < 8) pick(e); pts.delete(e.pointerId); });
  cv.addEventListener('pointercancel', (e) => pts.delete(e.pointerId));
  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  // move the model sideways or up and down on the screen (the turning point moves with it)
  const q = new THREE.Quaternion(); const mv = new THREE.Vector3();
  function slide(dx, dy) {
    const k = (2 * dist * Math.tan((18 * Math.PI) / 180)) / Math.max(1, stage.clientHeight);
    q.setFromEuler(new THREE.Euler(rot.x, rot.y, 0)).invert(); mv.set(-dx * k, dy * k, 0).applyQuaternion(q); pan.add(mv);
    const lim = radius * 1.1; pan.clampLength(0, lim); redraw();
  }
  cv.addEventListener('wheel', (e) => { e.preventDefault(); dist = Math.max(minD, Math.min(maxD, dist * (1 + e.deltaY * 0.0012))); redraw(); }, { passive: false });
  window.addEventListener('resize', redraw);
  function pick(e) {
    const r = cv.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera);
    const hits = ray.intersectObjects(pickables.filter((m) => { const pr = parts.get(m.userData.id); return pr.g.visible && pr.mat.opacity > 0.3; }), false);
    // a see-through sheet in front should not block the part behind it
    const hit = hits.find((h) => parts.get(h.object.userData.id).base >= 0.6) || hits[0];
    if (hit) onPick?.(hit.object.userData.id);
  }

  return {
    ok: true,
    /** state per part: 0 faded, 1 normal, 2 glowing, 3 red (damaged), 4 ghost (see-through but still there) */
    paint(fn) {
      for (const pr of parts.values()) {
        const s = fn(pr.p); const hi = s === 2 && model.glow;
        pr.mat.opacity = s === 0 ? 0.07 : s === 4 ? 0.34 : s === 2 ? Math.max(pr.base, 0.9) : pr.base;
        pr.mat.emissiveIntensity = s === 2 ? (hi ? 0.55 : 0.7) : s === 3 ? 0.6 : pr.p.em ?? 0.06;
        pr.mat.color.set(s === 3 ? '#EF4444' : hi ? model.glow : pr.col); pr.mat.emissive.set(s === 3 ? '#EF4444' : hi ? model.glow : pr.col);
        pr.mat.depthWrite = s !== 0 && s !== 4 && (pr.base > 0.6 || s === 2); pr.glow = s === 2 || s === 3; pr.g.renderOrder = s === 0 || s === 4 ? 3 : pr.base < 1 ? 2 : 1;
      }
      redraw();
    },
    show(fn) { for (const pr of parts.values()) pr.g.visible = !!fn(pr.p); redraw(); },
    labelsFor(fn) { for (const pr of parts.values()) pr.hideLabel = !fn(pr.p); redraw(); },
    setLabels(on) { showLabels = on; redraw(); },
    view(x = home.x, y = home.y, d = home.dist) { const a = { ...rot, d: dist }; const t0 = performance.now(); stopSpin(); const step = (t) => { const k = Math.min(1, (t - t0) / 500); const e = 1 - (1 - k) ** 3; rot.x = a.x + (x - a.x) * e; rot.y = a.y + (y - a.y) * e; dist = a.d + (d - a.d) * e; redraw(); if (k < 1) spin = requestAnimationFrame(step); }; spin = requestAnimationFrame(step); },
    jump(x = home.x, y = home.y, d = home.dist) { stopSpin(); rot.x = x; rot.y = y; dist = d; redraw(); },
    /** glide so that a part (or, with no id, the whole model) sits in the middle; zoom = share of the home distance */
    focus(id, zoom) {
      const pr = id && parts.get(id); const to = new THREE.Vector3(); let d = home.dist;
      if (pr && !pr.box.isEmpty()) { pr.box.getCenter(to).applyEuler(inner.rotation).sub(ctr); const r = pr.box.getSize(new THREE.Vector3()).length() / 2; d = Math.max(minD, Math.min(home.dist, zoom ? home.dist * zoom : (r * 2.6) / Math.sin((36 * Math.PI) / 360))); }
      const a = pan.clone(); const d0 = dist; const t0 = performance.now(); stopSpin();
      const step = (t) => { const k = Math.min(1, (t - t0) / 450); const e = 1 - (1 - k) ** 3; pan.lerpVectors(a, to, e); dist = d0 + (d - d0) * e; redraw(); if (k < 1) spin = requestAnimationFrame(step); }; spin = requestAnimationFrame(step);
    },
    home,
    destroy() { cancelAnimationFrame(raf); stopSpin(); window.removeEventListener('resize', redraw); for (const L of labels) L.d.remove(); scene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); }); renderer.dispose(); cv.remove(); },
  };
}
