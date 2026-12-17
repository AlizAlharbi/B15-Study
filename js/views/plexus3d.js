// 3D brachial plexus: turn it, tap a nerve, build it level by level, see injuries, quiz yourself.
// Anatomy (schematic, not to scale) from Moore's Clinically Oriented Anatomy and Gray's Anatomy (block references).
// Axes: x = medial (neck) → lateral (axilla/arm), y = superior → inferior, z = anterior (+) / posterior (−).
import * as THREE from '../../vendor/three.module.min.js';
import { html, mount, icon, on, $, $$, shuffle, toast } from '../ui.js';

const C = { root: '#F5C542', trunk: '#F59E0B', ant: '#38BDF8', post: '#A78BFA', lat: '#22C55E', med: '#3B82F6', pos: '#8B5CF6', br: '#E2E8F0' };

// Every nerve segment: points, level, colour and what students need to know.
const N = [
  // roots (ventral rami)
  ...['C5', 'C6', 'C7', 'C8', 'T1'].map((r, i) => ({ id: r, name: `${r} root (ventral ramus)`, lv: 'root', col: C.root, pts: [[-9, 4 - i * 2, -0.4], [-5.2, 4 - i * 2 - (i === 1 ? 0.2 : i === 3 ? -0.2 : 0), 0]],
    info: { from: `Ventral ramus of spinal nerve ${r}`, note: 'Roots pass between anterior and middle scalene muscles, with the subclavian artery.', } })),
  { id: 'UT', name: 'Upper trunk', lv: 'trunk', col: C.trunk, pts: [[-5.2, 4, 0], [-5.2, 2, 0], [-3.5, 3, 0], [-1.4, 3, 0]], info: { from: 'C5 + C6 join at Erb’s point', injury: 'erb' } },
  { id: 'MT', name: 'Middle trunk', lv: 'trunk', col: C.trunk, pts: [[-5.2, 0, 0], [-3, 0, 0], [-1.4, 0, 0]], info: { from: 'C7 continues alone' } },
  { id: 'LT', name: 'Lower trunk', lv: 'trunk', col: C.trunk, pts: [[-5.2, -2, 0], [-5.2, -4, 0], [-3.5, -3, 0], [-1.4, -3, 0]], info: { from: 'C8 + T1 join (lies on the 1st rib, behind the subclavian artery)', injury: 'klumpke' } },
  { id: 'UA', name: 'Upper trunk · anterior division', lv: 'div', col: C.ant, pts: [[-1.4, 3, 0], [0, 2.8, 0.9], [1.4, 2, 0.6]], info: { from: 'Upper trunk', note: 'Anterior divisions supply flexor (front) compartments.' } },
  { id: 'MA', name: 'Middle trunk · anterior division', lv: 'div', col: C.ant, pts: [[-1.4, 0, 0], [0, 0.9, 0.9], [1.4, 2, 0.6]], info: { from: 'Middle trunk', note: 'Joins the upper trunk’s anterior division to make the lateral cord.' } },
  { id: 'LA', name: 'Lower trunk · anterior division', lv: 'div', col: C.ant, pts: [[-1.4, -3, 0], [0, -2.4, 0.9], [1.4, -1.4, 0.6]], info: { from: 'Lower trunk', note: 'Continues alone as the medial cord.' } },
  { id: 'UP', name: 'Upper trunk · posterior division', lv: 'div', col: C.post, pts: [[-1.4, 3, 0], [0, 2.2, -1.2], [1.4, 0.4, -1.6]], info: { from: 'Upper trunk', note: 'Posterior divisions supply extensor (back) compartments.' } },
  { id: 'MP', name: 'Middle trunk · posterior division', lv: 'div', col: C.post, pts: [[-1.4, 0, 0], [0, 0.2, -1.2], [1.4, 0.4, -1.6]], info: { from: 'Middle trunk' } },
  { id: 'LP', name: 'Lower trunk · posterior division', lv: 'div', col: C.post, pts: [[-1.4, -3, 0], [0, -1.6, -1.2], [1.4, 0.4, -1.6]], info: { from: 'Lower trunk', note: 'All three posterior divisions join: posterior cord.' } },
  { id: 'LC', name: 'Lateral cord', lv: 'cord', col: C.lat, pts: [[1.4, 2, 0.6], [4, 2, 0.6]], info: { from: 'Anterior divisions of upper + middle trunks', roots: 'C5–C7', note: 'Lateral to the 2nd part of the axillary artery (cords are named by this relation).' } },
  { id: 'PC', name: 'Posterior cord', lv: 'cord', col: C.pos, pts: [[1.4, 0.4, -1.6], [4, 0.4, -1.6]], info: { from: 'Posterior divisions of all three trunks', roots: 'C5–T1', note: 'Behind the 2nd part of the axillary artery.' } },
  { id: 'MC', name: 'Medial cord', lv: 'cord', col: C.med, pts: [[1.4, -1.4, 0.6], [4, -1.4, 0.6]], info: { from: 'Anterior division of the lower trunk', roots: 'C8–T1', note: 'Medial to the 2nd part of the axillary artery.' } },
  // terminal branches (MARMU)
  { id: 'MCN', name: 'Musculocutaneous nerve', lv: 'term', col: C.lat, pts: [[4, 2, 0.6], [6.5, 3.4, 1.2], [10.5, 4, 1]], info: { from: 'Lateral cord', roots: 'C5–C7', muscles: 'Coracobrachialis (pierces it), biceps brachii, brachialis', skin: 'Lateral forearm (as the lateral cutaneous nerve of the forearm)', injury: 'mcn' } },
  { id: 'MEDL', name: 'Median nerve · lateral root', lv: 'term', col: C.lat, pts: [[4, 2, 0.6], [5.2, 1.4, 0.9], [6.2, 0.9, 1]], info: { from: 'Lateral cord', note: 'Lateral + medial roots join in front of the axillary artery: the “M”.' } },
  { id: 'MEDM', name: 'Median nerve · medial root', lv: 'term', col: C.med, pts: [[4, -1.4, 0.6], [5.2, 0.2, 0.9], [6.2, 0.9, 1]], info: { from: 'Medial cord' } },
  { id: 'MED', name: 'Median nerve', lv: 'term', col: '#14B8A6', pts: [[6.2, 0.9, 1], [8, 1, 1], [10.5, 1, 1]], info: { from: 'Lateral root (lateral cord) + medial root (medial cord)', roots: 'C5–T1 (mainly C6–T1)', muscles: 'Most forearm flexors and both pronators (not FCU or the medial half of FDP); in the hand, LOAF: lateral 2 lumbricals, Opponens pollicis, Abductor pollicis brevis, Flexor pollicis brevis', skin: 'Palmar lateral 3½ digits and lateral palm', injury: 'median' } },
  { id: 'ULN', name: 'Ulnar nerve', lv: 'term', col: C.med, pts: [[4, -1.4, 0.6], [7, -2.4, 0.8], [10.5, -2.7, 0.7]], info: { from: 'Medial cord', roots: 'C(7)8–T1', muscles: 'FCU and medial half of FDP; most small hand muscles: hypothenar, all interossei, medial 2 lumbricals, adductor pollicis', skin: 'Medial 1½ digits and medial hand', injury: 'ulnar' } },
  { id: 'AX', name: 'Axillary nerve', lv: 'term', col: C.pos, pts: [[4, 0.4, -1.6], [6, 1.4, -2.4], [8.5, 2, -2.6]], info: { from: 'Posterior cord', roots: 'C5–C6', muscles: 'Deltoid, teres minor', skin: 'Over the lower deltoid (“regimental badge” area)', note: 'Leaves the axilla through the quadrangular space with the posterior circumflex humeral artery.', injury: 'axillary' } },
  { id: 'RAD', name: 'Radial nerve', lv: 'term', col: C.pos, pts: [[4, 0.4, -1.6], [7, -0.3, -2], [10.5, -0.6, -1.8]], info: { from: 'Posterior cord (largest branch)', roots: 'C5–T1', muscles: 'Triceps, anconeus, brachioradialis, extensors of wrist and fingers, supinator, abductor pollicis longus', skin: 'Posterior arm and forearm; dorsum of lateral hand', injury: 'radial' } },
  // collateral branches
  { id: 'DSC', name: 'Dorsal scapular nerve', lv: 'br', col: C.br, pts: [[-7.5, 4, -0.3], [-6.5, 5.4, -1.6], [-5.5, 6.6, -2.6]], info: { from: 'C5 root', roots: 'C5 (C4)', muscles: 'Rhomboids, levator scapulae' } },
  { id: 'LTN', name: 'Long thoracic nerve', lv: 'br', col: C.br, pts: [[-7.4, 4, -0.3], [-7.6, 1, -1.4], [-7, -3, -2.2], [-6, -6.8, -2.4]], extra: [[[-7.3, 2, -0.3], [-7.5, 1.2, -1.2]], [[-7.2, 0, -0.3], [-7.4, -0.6, -1.5]]], info: { from: 'C5, C6 and C7 roots', roots: 'C5–C7', muscles: 'Serratus anterior', note: 'Runs down on the outer surface of serratus anterior, so it is easily cut in axillary surgery.', injury: 'lt' } },
  { id: 'SSC', name: 'Suprascapular nerve', lv: 'br', col: C.br, pts: [[-3, 3, 0], [-2, 4.8, -1], [-0.5, 6.4, -1.8]], info: { from: 'Upper trunk', roots: 'C5–C6 (C4)', muscles: 'Supraspinatus, infraspinatus', note: 'Passes through the suprascapular notch, under the superior transverse scapular ligament.' } },
  { id: 'SUB', name: 'Nerve to subclavius', lv: 'br', col: C.br, pts: [[-2.4, 3, 0], [-1.6, 4.6, 1.2], [-1, 5.8, 1.8]], info: { from: 'Upper trunk', roots: 'C5–C6 (C4)', muscles: 'Subclavius' } },
  { id: 'LPN', name: 'Lateral pectoral nerve', lv: 'br', col: C.br, pts: [[2.2, 2, 0.6], [2.8, 3.4, 2], [3.4, 4.6, 2.8]], info: { from: 'Lateral cord', roots: 'C5–C7', muscles: 'Pectoralis major', note: 'Lateral pectoral is MEDIAL to the medial pectoral nerve in position: named by the cord, not by position.' } },
  { id: 'MPN', name: 'Medial pectoral nerve', lv: 'br', col: C.br, pts: [[2.2, -1.4, 0.6], [3, -2.6, 2], [3.8, -3.4, 2.8]], info: { from: 'Medial cord', roots: 'C8–T1', muscles: 'Pectoralis minor and part of pectoralis major' } },
  { id: 'MCA', name: 'Medial cutaneous nerve of arm', lv: 'br', col: C.br, pts: [[3, -1.4, 0.6], [6, -3.4, 0.3], [9, -4, 0.2]], info: { from: 'Medial cord', roots: 'T1 (C8–T1)', skin: 'Medial side of the arm' } },
  { id: 'MCF', name: 'Medial cutaneous nerve of forearm', lv: 'br', col: C.br, pts: [[3.5, -1.4, 0.6], [6.5, -3, 0.5], [10, -3.6, 0.4]], info: { from: 'Medial cord', roots: 'C8–T1', skin: 'Medial side of the forearm' } },
  { id: 'USS', name: 'Upper subscapular nerve', lv: 'br', col: C.br, pts: [[2, 0.4, -1.6], [2.8, -0.6, -3], [3.2, -1.4, -3.8]], info: { from: 'Posterior cord', roots: 'C5–C6', muscles: 'Subscapularis (upper part)' } },
  { id: 'TD', name: 'Thoracodorsal nerve', lv: 'br', col: C.br, pts: [[2.7, 0.4, -1.6], [4, -2, -2.8], [5.4, -4.4, -3.2]], info: { from: 'Posterior cord', roots: 'C6–C8', muscles: 'Latissimus dorsi', note: 'Also called the middle subscapular nerve.' } },
  { id: 'LSS', name: 'Lower subscapular nerve', lv: 'br', col: C.br, pts: [[3.3, 0.4, -1.6], [4.6, -1.2, -3], [6, -2.6, -3.6]], info: { from: 'Posterior cord', roots: 'C5–C6', muscles: 'Subscapularis (lower part), teres major' } },
];
const LEVELS = [['root', 'Roots', 'Randy'], ['trunk', 'Trunks', 'Travis'], ['div', 'Divisions', 'Drinks'], ['cord', 'Cords', 'Cold'], ['term', 'Branches', 'Beer']];
const INJ = {
  erb: { name: 'Erb–Duchenne palsy (upper trunk, C5–C6)', hit: ['C5', 'C6', 'UT', 'UA', 'UP', 'SSC', 'SUB', 'MCN', 'AX'], cause: 'Neck forced away from the shoulder: difficult birth (shoulder dystocia), fall on the shoulder, motorbike crash.', sign: '“Waiter’s tip”: arm adducted and medially rotated, elbow extended, forearm pronated. Loss of deltoid, supraspinatus, infraspinatus, biceps, brachialis.' },
  klumpke: { name: 'Klumpke palsy (lower trunk, C8–T1)', hit: ['C8', 'T1', 'LT', 'LA', 'LP', 'MC', 'ULN', 'MEDM', 'MCA', 'MCF', 'MPN'], cause: 'Arm pulled up hard (excessive abduction): grabbing something while falling, breech delivery; also cervical rib or Pancoast tumour.', sign: 'Claw hand (small hand muscles paralysed). May have Horner syndrome if T1 is torn near the spinal cord (sympathetic fibres).' },
  lt: { name: 'Long thoracic nerve injury', hit: ['LTN'], cause: 'Axillary surgery (mastectomy, lymph node clearance), stab wounds, carrying heavy loads on the shoulder.', sign: '“Winged scapula”: the medial border lifts off the chest wall when pushing against a wall; cannot raise the arm above the horizontal.' },
  axillary: { name: 'Axillary nerve injury', hit: ['AX'], cause: 'Fracture of the surgical neck of the humerus, anterior dislocation of the shoulder, badly fitted crutches.', sign: 'Weak abduction (deltoid) after the first 15°, flattened shoulder, numb “regimental badge” patch.' },
  radial: { name: 'Radial nerve injury', hit: ['RAD'], cause: 'Mid-shaft humerus fracture (radial groove); “Saturday night palsy”; crutch palsy in the axilla (then triceps is weak too).', sign: 'Wrist drop: cannot extend wrist and fingers. Triceps usually spared when the injury is in the radial groove.' },
  median: { name: 'Median nerve injury', hit: ['MED', 'MEDL', 'MEDM'], cause: 'At the elbow: supracondylar fracture. At the wrist: carpal tunnel syndrome or a cut wrist.', sign: 'Elbow: “hand of benediction” when making a fist; ape hand. Wrist: thenar wasting, weak thumb opposition, numb lateral 3½ digits.' },
  ulnar: { name: 'Ulnar nerve injury', hit: ['ULN'], cause: 'Fracture of the medial epicondyle, elbow pressure (“funny bone”), cuts at the wrist.', sign: 'Ulnar claw hand (ring and little fingers), weak finger spreading, positive Froment sign, numb medial 1½ digits.' },
  mcn: { name: 'Musculocutaneous nerve injury', hit: ['MCN'], cause: 'Rare: stab wounds or surgery in the axilla.', sign: 'Weak elbow flexion and supination (brachioradialis and supinator still help); numb lateral forearm.' },
};

function webglOK() { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; } }

export async function render(el) {
  mount(el, html`
    <div class="spread"><div><h1>3D brachial plexus</h1><p class="muted">Drag to turn, pinch or scroll to zoom, tap a nerve. Front (anterior) faces you; the neck is on the left, the arm on the right. Schematic, not to scale.</p></div></div>
    <div class="seg" role="group" aria-label="Mode" id="modes"><button data-m="explore" aria-pressed="true">Explore</button><button data-m="build" aria-pressed="false">Build it</button><button data-m="injury" aria-pressed="false">Injuries</button><button data-m="quiz" aria-pressed="false">Quiz me</button></div>
    <div class="split3d">
      <div class="three" id="stage" role="application" aria-label="3D brachial plexus. Use the nerve list for a non-visual way to explore.">
        <div class="hint" id="hint">Tap a nerve</div>
        <div style="position:absolute;right:10px;top:10px;display:flex;gap:6px">
          <button class="btn sm" id="vFront" aria-label="Front view">Front</button><button class="btn sm" id="vSide" aria-label="Side view">Side</button><button class="btn sm" id="vLbl" aria-pressed="true">Labels</button></div>
      </div>
      <aside class="card" id="panel" aria-live="polite"></aside>
    </div>
    <section class="section"><h2>Every nerve</h2><div class="chips" id="list">${N.filter((n) => !['UA', 'MA', 'LA', 'UP', 'MP', 'LP', 'MEDL', 'MEDM'].includes(n.id)).map((n) => html`<button class="chip" data-n="${n.id}">${n.name.replace(' (ventral ramus)', '')}</button>`)}</div>
      <div class="note info" style="margin-top:12px"><b>Memory hack:</b> <b>R</b>andy <b>T</b>ravis <b>D</b>rinks <b>C</b>old <b>B</b>eer = Roots, Trunks, Divisions, Cords, Branches (5-3-6-3-5). Terminal branches: <b>MARMU</b> (Musculocutaneous, Axillary, Radial, Median, Ulnar). The “M” in front of the axillary artery = musculocutaneous, lateral cord, median, medial cord, ulnar.</div></section>`);

  const stage = $('#stage', el); const panel = $('#panel', el);
  if (!webglOK()) {
    stage.innerHTML = '<p style="color:#fff;padding:20px">3D is not available on this browser. Use the nerve list below.</p>';
  }

  // ---------- scene
  const gl = webglOK();
  let renderer, scene, camera, root, raf = 0, dirty = true;
  const meshes = new Map(); const labels = [];
  const rot = { x: -0.18, y: 0.35 }; let dist = 26; let showLabels = true;
  if (gl) {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    stage.prepend(renderer.domElement);
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x223344, 1.6));
    const dl = new THREE.DirectionalLight(0xffffff, 1.6); dl.position.set(6, 10, 14); scene.add(dl);
    root = new THREE.Group(); scene.add(root);
    root.position.set(-0.8, 0, 0);

    for (const n of N) {
      const mk = (pts, r) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 48, r, 12, false);
      const rad = n.lv === 'br' ? 0.11 : n.lv === 'term' ? 0.2 : 0.24;
      const mat = new THREE.MeshStandardMaterial({ color: n.col, roughness: 0.45, metalness: 0.05, transparent: true, opacity: 1, emissive: new THREE.Color(n.col), emissiveIntensity: 0.08 });
      const g = new THREE.Group(); g.userData.id = n.id;
      const parts = [n.pts, ...(n.extra || [])];
      for (const p of parts) {
        const m = new THREE.Mesh(mk(p, rad), mat); m.userData.id = n.id; g.add(m);
        const pick = new THREE.Mesh(mk(p, 0.45), new THREE.MeshBasicMaterial({ visible: false })); pick.userData.id = n.id; pick.userData.pick = true; g.add(pick);
      }
      // joints at ends keep the tubes looking continuous
      for (const p of [n.pts[0], n.pts.at(-1)]) { const s = new THREE.Mesh(new THREE.SphereGeometry(rad * 1.05, 16, 12), mat); s.position.set(...p); g.add(s); }
      root.add(g); meshes.set(n.id, { g, mat, n });
    }
    // axillary artery (red) and clavicle (bone) for orientation
    const art = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[-4, -5.2, 0.8], [-1.5, -1.6, 0.4], [1.5, 0.35, -0.2], [6, 0.35, -0.3], [10.5, 0.1, -0.3]].map((p) => new THREE.Vector3(...p))), 64, 0.36, 14, false),
      new THREE.MeshStandardMaterial({ color: '#DC2626', roughness: 0.5, transparent: true, opacity: 0.85 }));
    root.add(art);
    const clav = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 7.5, 6, 16), new THREE.MeshStandardMaterial({ color: '#F1E9D2', roughness: 0.7, transparent: true, opacity: 0.35 }));
    clav.position.set(-0.4, 0.4, 2.6); clav.rotation.z = 0.12; root.add(clav);
    const extras = [{ t: 'Axillary artery', p: [8.5, 0.2, -0.3], c: '#FCA5A5' }, { t: 'Clavicle (in front of divisions)', p: [-0.4, 4.6, 2.6], c: '#F1E9D2' }];

    // DOM labels
    const lblFor = [...['C5', 'C6', 'C7', 'C8', 'T1'].map((id) => [id, id, 0]), ['UT', 'Upper trunk', 0.5], ['MT', 'Middle trunk', 0.5], ['LT', 'Lower trunk', 0.5], ['LC', 'Lateral cord', 0.5], ['PC', 'Posterior cord', 0.5], ['MC', 'Medial cord', 0.5],
      ['MCN', 'Musculocutaneous', 1], ['MED', 'Median', 1], ['ULN', 'Ulnar', 1], ['AX', 'Axillary', 1], ['RAD', 'Radial', 1], ['LTN', 'Long thoracic', 1], ['SSC', 'Suprascapular', 1], ['DSC', 'Dorsal scapular', 1], ['TD', 'Thoracodorsal', 1]];
    for (const [id, t, f] of lblFor) {
      const n = N.find((x) => x.id === id); const curve = new THREE.CatmullRomCurve3(n.pts.map((p) => new THREE.Vector3(...p)));
      const d = document.createElement('div'); d.className = 'lbl'; d.textContent = t; stage.append(d);
      labels.push({ d, p: curve.getPoint(f), id });
    }
    for (const x of extras) { const d = document.createElement('div'); d.className = 'lbl'; d.style.color = x.c; d.textContent = x.t; stage.append(d); labels.push({ d, p: new THREE.Vector3(...x.p) }); }
  }

  const v = new THREE.Vector3();
  function frame() {
    raf = requestAnimationFrame(frame);
    if (!dirty || !gl) return; dirty = false;
    const w = stage.clientWidth, h = stage.clientHeight;
    if (renderer.domElement.width !== Math.round(w * renderer.getPixelRatio())) { renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
    root.rotation.set(rot.x, rot.y, 0);
    camera.position.set(0, 0, dist * (w < 600 ? 1.35 : 1)); camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
    root.updateMatrixWorld();
    for (const L of labels) {
      const vis = showLabels && (!L.id || meshes.get(L.id).g.visible);
      if (!vis) { L.d.style.display = 'none'; continue; }
      v.copy(L.p).applyMatrix4(root.matrixWorld).project(camera);
      L.d.style.display = v.z < 1 ? '' : 'none';
      L.d.style.left = ((v.x + 1) / 2) * w + 'px'; L.d.style.top = ((1 - v.y) / 2) * h + 'px';
    }
  }
  const redraw = () => { dirty = true; };
  if (gl) frame();

  // ---------- input: drag to rotate, pinch / wheel to zoom, tap to pick
  const pts = new Map(); let moved = 0; let pinch0 = 0, dist0 = dist; let spin = null;
  const ray = new THREE.Raycaster(); const ndc = new THREE.Vector2();
  if (gl) {
    const cv = renderer.domElement;
    cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; stopSpin(); if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch0 = Math.hypot(a[0] - b[0], a[1] - b[1]); dist0 = dist; } });
    cv.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return; const [px, py] = pts.get(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 1) { const dx = e.clientX - px, dy = e.clientY - py; moved += Math.abs(dx) + Math.abs(dy); rot.y += dx * 0.008; rot.x = Math.max(-1.4, Math.min(1.4, rot.x + dy * 0.008)); redraw(); }
      else if (pts.size === 2) { const [a, b] = [...pts.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]); dist = Math.max(10, Math.min(50, dist0 * (pinch0 / d))); moved = 99; redraw(); }
    });
    const up = (e) => {
      if (pts.size === 1 && moved < 8) pick(e);
      pts.delete(e.pointerId);
    };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', (e) => pts.delete(e.pointerId));
    cv.addEventListener('wheel', (e) => { e.preventDefault(); dist = Math.max(10, Math.min(50, dist * (1 + e.deltaY * 0.0012))); redraw(); }, { passive: false });
    window.addEventListener('resize', redraw);
  }
  function pick(e) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hits = ray.intersectObjects([...meshes.values()].filter((m) => m.g.visible).flatMap((m) => m.g.children.filter((c) => c.userData.pick)), false);
    if (hits.length) onPick(hits[0].object.userData.id);
  }
  function view(x, y) { const a = { ...rot }; const t0 = performance.now(); stopSpin(); const step = (t) => { const k = Math.min(1, (t - t0) / 450); const e = 1 - (1 - k) ** 3; rot.x = a.x + (x - a.x) * e; rot.y = a.y + (y - a.y) * e; redraw(); if (k < 1) spin = requestAnimationFrame(step); }; spin = requestAnimationFrame(step); }
  function stopSpin() { if (spin) cancelAnimationFrame(spin); spin = null; }
  $('#vFront', el).addEventListener('click', () => view(0, 0));
  $('#vSide', el).addEventListener('click', () => view(-0.1, 1.25));
  $('#vLbl', el).addEventListener('click', (e) => { showLabels = !showLabels; e.currentTarget.setAttribute('aria-pressed', String(showLabels)); redraw(); });

  // ---------- highlighting
  function paint(fn) { for (const { mat, n } of meshes.values()) { const s = fn(n); mat.opacity = s === 0 ? 0.12 : 1; mat.emissiveIntensity = s === 2 ? 0.75 : 0.08; mat.color.set(s === 3 ? '#EF4444' : n.col); mat.emissive.set(s === 3 ? '#EF4444' : n.col); mat.depthWrite = s !== 0; } redraw(); }
  const visible = (fn) => { for (const { g, n } of meshes.values()) g.visible = fn(n); redraw(); };

  // ---------- modes
  let mode = 'explore'; let quiz = null;
  const info = (n) => {
    const i = n.info; const inj = i.injury && INJ[i.injury];
    return html`<h2 style="margin-top:0">${n.name}</h2>
      <div class="pill" style="background:${n.col};color:#111">${LEVELS.find((l) => l[0] === n.lv)?.[1] || 'Collateral branch'}</div>
      <dl style="margin:12px 0 0">${i.from ? html`<dt class="small muted">Comes from</dt><dd style="margin:0 0 8px">${i.from}</dd>` : ''}${i.roots ? html`<dt class="small muted">Root values</dt><dd style="margin:0 0 8px"><b>${i.roots}</b></dd>` : ''}${i.muscles ? html`<dt class="small muted">Supplies</dt><dd style="margin:0 0 8px">${i.muscles}</dd>` : ''}${i.skin ? html`<dt class="small muted">Skin</dt><dd style="margin:0 0 8px">${i.skin}</dd>` : ''}</dl>
      ${i.note ? html`<p class="small">${i.note}</p>` : ''}
      ${inj ? html`<button class="btn sm" data-inj="${i.injury}">${icon('bone')} ${inj.name.split(' (')[0]}</button>` : ''}`;
  };
  function onPick(id) {
    const n = N.find((x) => x.id === id);
    if (mode === 'quiz') return answer(id);
    if (mode === 'injury') return;
    paint((m) => (m.id === id ? 2 : 1));
    $('#hint', el).textContent = n.name;
    mount(panel, info(n));
  }
  function setMode(m) {
    mode = m; $$('#modes button', el).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.m === m)));
    visible(() => true); paint(() => 1); quiz = null; clearTimeout(buildT);
    if (m === 'explore') { mount(panel, html`<h2 style="margin-top:0">Explore</h2><p>Tap any nerve in 3D or in the list below to see where it comes from, its root values, what it supplies and how it gets injured.</p><p class="small muted">Colours: <span style="color:${C.root}">■</span> roots · <span style="color:${C.trunk}">■</span> trunks · <span style="color:${C.ant}">■</span> anterior / <span style="color:${C.post}">■</span> posterior divisions · <span style="color:${C.lat}">■</span> lateral, <span style="color:${C.pos}">■</span> posterior, <span style="color:${C.med}">■</span> medial cord and their branches.</p>`); $('#hint', el).textContent = 'Tap a nerve'; }
    if (m === 'build') build(0);
    if (m === 'injury') mount(panel, html`<h2 style="margin-top:0">Injuries</h2><p class="small muted">Pick one to see which nerves it hits.</p><div class="stack" style="display:grid;gap:8px">${Object.entries(INJ).map(([k, x]) => html`<button class="btn" style="justify-content:flex-start;text-align:left" data-inj="${k}">${x.name}</button>`)}</div>`);
    if (m === 'quiz') nextQ();
  }
  let buildT = 0;
  function build(k) {
    const lv = LEVELS.map((l) => l[0]);
    visible((n) => n.lv === 'br' ? k >= 5 : lv.indexOf(n.lv) <= k);
    paint((n) => (n.lv === lv[k] ? 2 : 1));
    const L = LEVELS[Math.min(k, 4)];
    const txt = ['5 roots: ventral rami of C5, C6, C7, C8, T1.', '3 trunks: upper (C5+C6), middle (C7), lower (C8+T1). They lie in the posterior triangle of the neck.', '6 divisions: each trunk splits into anterior (flexors) and posterior (extensors). They lie behind the clavicle.', '3 cords, named by their relation to the 2nd part of the axillary artery: lateral (C5–C7), posterior (C5–T1), medial (C8–T1).', '5 terminal branches: musculocutaneous, axillary, radial, median, ulnar (MARMU).', 'Plus the collateral branches from roots, trunks and cords (white).'][k];
    $('#hint', el).textContent = k < 5 ? `${L[2]} → ${L[1]}` : 'Collateral branches';
    mount(panel, html`<h2 style="margin-top:0">Build it · ${k + 1}/6</h2><p>${txt}</p><div class="row"><button class="btn" data-b="${k - 1}" ${k === 0 ? 'disabled' : ''}>${icon('left')} Back</button><button class="btn primary" data-b="${k + 1}" ${k === 5 ? 'disabled' : ''}>Next ${icon('right')}</button><button class="btn ghost" data-auto="1">${icon('play')} Auto</button></div>`);
  }
  function injury(k) {
    const x = INJ[k]; if (mode !== 'injury') setMode('injury');
    paint((n) => (x.hit.includes(n.id) ? 3 : 0));
    $('#hint', el).textContent = x.name;
    mount(panel, html`<h2 style="margin-top:0">${x.name}</h2><p><b>How:</b> ${x.cause}</p><p><b>What you see:</b> ${x.sign}</p><p class="small muted">Red = nerves damaged.</p><button class="btn sm" id="injBack">${icon('left')} All injuries</button>`);
    $('#injBack', el).addEventListener('click', () => setMode('injury'));
  }
  // quiz: "Tap the ___" and "What is this nerve?" questions
  const POOL = N.filter((n) => !['MEDL', 'MEDM'].includes(n.id) && n.lv !== 'div');
  let score = { r: 0, n: 0 };
  function nextQ() {
    const t = shuffle(POOL)[0]; const type = Math.random() < 0.5 ? 'tap' : 'name';
    quiz = { t, type };
    paint((n) => (type === 'name' && n.id === t.id ? 2 : 1));
    if (type === 'tap') { mount(panel, html`<h2 style="margin-top:0">Quiz · ${score.r}/${score.n}</h2><p>Tap the <b>${t.name.replace(' (ventral ramus)', '')}</b> in 3D.</p><button class="btn ghost sm" id="skip">Show me</button>`); $('#hint', el).textContent = 'Tap the ' + t.name; }
    else {
      const opts = shuffle([t, ...shuffle(POOL.filter((n) => n.id !== t.id && n.lv === t.lv)).slice(0, 3)]);
      mount(panel, html`<h2 style="margin-top:0">Quiz · ${score.r}/${score.n}</h2><p>What is the glowing nerve?</p><div style="display:grid;gap:8px">${opts.map((o) => html`<button class="btn" style="justify-content:flex-start" data-qa="${o.id}">${o.name.replace(' (ventral ramus)', '')}</button>`)}</div>`);
      $('#hint', el).textContent = 'Name the glowing nerve';
    }
    $('#skip', el)?.addEventListener('click', () => answer(null));
  }
  function answer(id) {
    if (!quiz) return; const ok = id === quiz.t.id; score.n++; if (ok) score.r++;
    paint((n) => (n.id === quiz.t.id ? 2 : n.id === id ? 3 : 1));
    mount(panel, html`<h2 style="margin-top:0">${ok ? '✓ Correct' : '✗ Not quite'} · ${score.r}/${score.n}</h2>${info(quiz.t)}<button class="btn primary" id="nq" style="margin-top:10px">Next ${icon('right')}</button>`);
    quiz = null; $('#nq', el).addEventListener('click', nextQ);
  }

  on(el, 'click', '[data-m]', (e, t) => setMode(t.dataset.m));
  on(el, 'click', '[data-b]', (e, t) => build(Number(t.dataset.b)));
  on(el, 'click', '[data-auto]', () => { let k = 0; const step = () => { build(k); if (k++ < 5) buildT = setTimeout(step, 2600); }; clearTimeout(buildT); step(); });
  on(el, 'click', '[data-inj]', (e, t) => injury(t.dataset.inj));
  on(el, 'click', '[data-qa]', (e, t) => answer(t.dataset.qa));
  on(el, 'click', '[data-n]', (e, t) => { if (mode !== 'explore') setMode('explore'); onPick(t.dataset.n); stage.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); });
  setMode('explore');

  return () => { cancelAnimationFrame(raf); stopSpin(); clearTimeout(buildT); window.removeEventListener('resize', redraw); if (renderer) { renderer.dispose(); scene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); }); } };
}
