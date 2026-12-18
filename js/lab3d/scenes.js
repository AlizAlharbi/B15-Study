// The 3D models, as data. Every statement in the info texts is from the lecture named in `src`
// (slide numbers given); nothing is added from outside. Shapes are drawings: relations are right, sizes are not.
// Each model states its own axes. Shapes are described in engine.js (swept tubes/bands, ellipsoids, lathes, sheets).

const part = (id, name, kind, shapes, info, extra = {}) => ({ id, name, kind, shapes: Array.isArray(shapes) ? shapes : [shapes], info, ...extra });
const tube = (pts, r = 0.16, o = {}) => ({ pts, r, ...o });
const band = (pts, w, r, flat, o = {}) => ({ pts, w, r, flat, ...o });
const ell = (at, r, rot) => ({ ell: r, at, rot });
// points on an arc in the x–z plane (angles in degrees, 0° = +x)
// slope = [rise per unit x, rise per unit z]: lets a ring lie on a surface that is not level
const arcXZ = (cx, cz, rx, rz, a0, a1, y, n = 9, slope = [0, 0]) => Array.from({ length: n }, (_, i) => { const a = ((a0 + ((a1 - a0) * i) / (n - 1)) * Math.PI) / 180; const dx = rx * Math.cos(a); const dz = rz * Math.sin(a); return [cx + dx, y + slope[0] * dx + slope[1] * dz, cz + dz]; });
const NERVE_ANT = '#4FB6F0'; const NERVE_POST = '#B393F5'; const NERVE_MIX = '#34C9A3'; const ROOT = '#F2C230';

// =====================================================================================================
// 1. Gateways of the posterior shoulder wall. Right shoulder from behind: x = lateral, y = up, z = towards you (posterior).
const shoulder = {
  id: 'shoulder-spaces', title: 'Quadrangular and triangular spaces', region: 'Upper limb', lec: '5.02', src: 'lecture 5.02 (Shoulder and arm muscles), slides 22–23',
  teaser: 'Three gateways behind the shoulder, their borders and what passes through each.',
  side: 'Right shoulder seen from behind: the arm is on your right.',
  intro: 'Two teres muscles, the long head of triceps and the humerus cross each other behind the shoulder and leave **three gaps**. Each gap lets one nerve or artery reach the back.',
  hy: '**Quadrangular space** = axillary nerve + posterior circumflex humeral artery. **Triangular space** = circumflex scapular artery. **Triangular interval** = radial nerve + profunda brachii artery. A surgical neck fracture endangers the axillary nerve.',
  view: { x: -0.05, y: 0.12 }, views: [['Back', -0.05, 0.12], ['Side', 0, 1.3], ['Front', 0, Math.PI]],
  parts: [
    part('scap', 'Scapula', 'bone', [{ poly: [[-2.7, 3.6, 0], [0.2, 3.4, 0], [1.3, 2.8, 0], [1.4, 0.8, 0], [-2.4, -4.4, 0]] }, band([[-2.5, 2.1, 0.3], [-0.3, 2.8, 0.6], [1.8, 3.5, 0.8], [3.2, 3.4, 0.5]], [0.25, 0.3, 0.45, 0.6], [0.2, 0.26, 0.28, 0.22], [0, 0, 1])],
      [['What you see', 'The back of the scapula with its spine running out to the acromion. The teres muscles start on its lateral border.']], { sheet: true, label: [-1.6, 1.0, 0.9] }),
    part('hum', 'Humerus', 'bone', [ell([2.6, 1.9, 0], [1.15, 1.15, 1.05]), ell([3.65, 1.6, 0.1], [0.55, 0.62, 0.6]), tube([[3.2, 0.9, 0], [3.4, -1, 0], [3.45, -4, 0], [3.5, -7.6, 0]], [0.66, 0.54, 0.5, 0.54])],
      [['Lateral border', 'The **surgical neck** of the humerus is the lateral border of the quadrangular space.'], ['Clinical', 'A surgical neck fracture endangers the **axillary nerve and posterior circumflex humeral artery**.']], { label: [3.0, -6.9, 1.1] }),
    part('tmin', 'Teres minor', 'muscle', band([[-0.6, -1.0, 0.95], [1.0, 0.2, 0.95], [2.4, 1.2, 1.15], [3.3, 1.7, 0.95]], [0.36, 0.42, 0.36, 0.26], [0.14, 0.18, 0.15, 0.1], [0, 0, 1]),
      [['Border of', '**Upper** border of the quadrangular space and of the triangular space.'], ['Nerve', 'Axillary nerve (lateral rotation is weak when the nerve is compressed).']], { label: [0.2, -0.1, 1.15] }),
    part('tmaj', 'Teres major', 'muscle', band([[-2.4, -3.3, 0.95], [0.3, -2.3, 0.6], [2.2, -1.5, 0.0], [3.0, -1.1, -0.35]], [0.5, 0.6, 0.5, 0.4], [0.2, 0.24, 0.18, 0.14], [0, 0, 1]),
      [['Border of', '**Lower** border of the quadrangular space and of the triangular space; **upper** border of the triangular interval.']], { label: [-1.0, -3.2, 1.2] }),
    part('long', 'Long head of triceps', 'muscle', band([[1.45, 0.95, 0.0], [1.5, -0.2, 0.35], [1.55, -1.6, 0.75], [1.55, -3.4, 1.0], [2.2, -5.8, 1.2], [2.8, -7.4, 1.25]], [0.2, 0.3, 0.36, 0.4, 0.42, 0.38], [0.12, 0.16, 0.2, 0.22, 0.22, 0.2], [0, 0, 1]),
      [['Border of', '**Medial** border of the quadrangular space and of the triangular interval; **lateral** border of the triangular space.'], ['Why it matters', 'It runs down between the two teres muscles and splits the gap into a lateral four-sided space and a medial three-sided one.']], { label: [1.9, -6.3, 1.35] }),
    part('lat', 'Lateral head of triceps', 'muscle', band([[3.35, -1.5, 1.0], [3.4, -4.5, 1.2], [3.25, -7.4, 1.25]], [0.28, 0.42, 0.4], [0.14, 0.2, 0.18], [0, 0, 1]),
      [['Border of', 'With the humerus, the **lateral** border of the triangular interval.']], { label: [3.9, -3.6, 1.3], opacity: 0.6 }),
    part('quad', 'Quadrangular space', 'space', { poly: [[1.85, 0.3, 0.6], [2.45, 0.72, 0.6], [2.45, -0.9, 0.5], [1.85, -1.1, 0.5]] },
      [['Borders', 'Teres minor (above), teres major (below), long head of triceps (medial), surgical neck of humerus (lateral).'], ['Contents', '**Axillary nerve + posterior circumflex humeral artery**.'], ['Clinical', 'Quadrangular space syndrome: the axillary nerve is compressed, giving weak abduction (deltoid) and lateral rotation (teres minor) and a numb regimental-badge area.']], { opacity: 0.4, short: 'Quadrangular space', label: [2.15, -0.35, 0.7] }),
    part('trisp', 'Triangular space', 'space', { poly: [[-1.2, -2.05, 0.8], [1.2, -0.15, 0.75], [1.2, -1.4, 0.55]] },
      [['Borders', 'Teres minor, teres major and the long head of triceps.'], ['Contents', '**Circumflex scapular artery**.']], { opacity: 0.4, short: 'Triangular space', label: [0.4, -1.2, 0.8] }),
    part('triint', 'Triangular interval', 'space', { poly: [[1.95, -2.35, 0.75], [2.48, -2.15, 0.7], [2.48, -5.3, 1.0], [2.3, -5.5, 1.05]] },
      [['Borders', 'Teres major (above), long head of triceps (medial), lateral head of triceps and humerus (lateral).'], ['Contents', '**Radial nerve + profunda brachii artery**.']], { opacity: 0.4, short: 'Triangular interval', label: [2.25, -3.8, 0.95] }),
    part('ax', 'Axillary nerve', 'nerve', tube([[1.6, -0.9, -1.8], [2.0, -0.5, -0.2], [2.25, -0.25, 0.8], [3.0, 0.1, 1.25], [3.75, 0.5, 0.8]], 0.11),
      [['Passes through', 'The **quadrangular space**, with the posterior circumflex humeral artery, then winds round the surgical neck.'], ['Supplies', 'Deltoid and teres minor; skin over the lower deltoid (regimental badge).'], ['Clinical', 'After a shoulder dislocation or a surgical neck fracture, test deltoid power and regimental-badge sensation.']], { label: [3.9, 0.9, 0.9] }),
    part('pcha', 'Posterior circumflex humeral artery', 'artery', tube([[1.65, -1.2, -1.8], [2.05, -0.8, -0.2], [2.3, -0.55, 0.8], [3.05, -0.22, 1.28], [3.8, 0.15, 0.8]], 0.1),
      [['Passes through', 'The **quadrangular space**, with the axillary nerve.']], { short: 'Post. circumflex humeral a.', label: [4.2, -0.1, 0.8] }),
    part('csa', 'Circumflex scapular artery', 'artery', tube([[1.0, -1.6, -1.6], [0.5, -1.25, 0.3], [-0.2, -1.0, 0.95], [-1.4, -0.2, 0.95]], 0.1),
      [['Passes through', 'The **triangular space**, to reach the back of the scapula.']], { short: 'Circumflex scapular a.', label: [-1.5, 0.1, 1.0] }),
    part('rad', 'Radial nerve', 'nerve', tube([[1.9, -2.3, -1.6], [2.2, -3.3, 0.4], [2.65, -4.4, 1.12], [3.4, -5.7, 0.95], [3.75, -7.2, 0.3]], 0.12),
      [['Passes through', 'The **triangular interval**, with the profunda brachii artery, then runs round the back of the humerus.']], { label: [3.9, -6.6, 0.5] }),
    part('prof', 'Profunda brachii artery', 'artery', tube([[2.08, -2.32, -1.6], [2.36, -3.25, 0.4], [2.82, -4.3, 1.12], [3.55, -5.58, 0.95], [3.9, -7.1, 0.3]], 0.09),
      [['Passes through', 'The **triangular interval**, with the radial nerve.']], { label: false }),
  ],
  steps: [
    { t: 'The frame', text: 'Start with the bones: the scapula and the humerus. The **surgical neck** is the narrow part just below the head.', show: ['scap', 'hum'], hi: ['hum'] },
    { t: 'Two teres muscles', text: '**Teres minor** (above) and **teres major** (below) leave the lateral border of the scapula and go to the humerus. They open like a V towards the arm.', show: ['scap', 'hum', 'tmin', 'tmaj'], hi: ['tmin', 'tmaj'] },
    { t: 'Triceps divides the gap', text: 'The **long head of triceps** drops straight down between them: in front of teres minor, behind teres major. It splits the V into two openings. Turn the model to see it.', show: ['scap', 'hum', 'tmin', 'tmaj', 'long', 'lat'], hi: ['long'] },
    { t: 'Quadrangular space', text: 'Four sides: teres minor, teres major, long head, surgical neck. Through it: the **axillary nerve** and the **posterior circumflex humeral artery**.', hi: ['quad', 'ax', 'pcha'], fade: true },
    { t: 'Triangular space', text: 'Medial to the long head. Three sides: teres minor, teres major, long head. Through it: the **circumflex scapular artery**.', hi: ['trisp', 'csa'], fade: true },
    { t: 'Triangular interval', text: 'Below teres major, between the long head and the lateral head/humerus. Through it: the **radial nerve** and the **profunda brachii artery**.', hi: ['triint', 'rad', 'prof'], fade: true },
    { t: 'What a fracture hits', text: 'A **surgical neck fracture** endangers the axillary nerve and the posterior circumflex humeral artery. Check the deltoid and the regimental-badge skin.', hi: ['ax', 'pcha'], red: true, fade: true },
  ],
};

// =====================================================================================================
// 2. Cubital fossa. Right elbow from the front: x = medial (your right), y = up, z = towards you (anterior).
const cubital = {
  id: 'cubital-fossa', title: 'Cubital fossa', region: 'Upper limb', lec: '6.01', src: 'lecture 6.01 (Anatomy of the forearm), slide 24',
  teaser: 'The triangle in front of the elbow: borders, floor, roof and the order of its contents.',
  side: 'Right elbow seen from the front: the thumb side (lateral) is on your left.',
  intro: 'A triangle in front of the elbow. **Brachioradialis** is the lateral border, **pronator teres** the medial border, and the base is the line between the two epicondyles.',
  hy: 'Contents **medial → lateral: Median nerve, Brachial artery, Biceps tendon, Radial nerve** (MBBR). The median cubital vein lies in the roof; the bicipital aponeurosis protects the brachial artery and median nerve under it.',
  view: { x: -0.05, y: -0.15 }, views: [['Front', -0.05, -0.15], ['Medial side', 0, -1.3], ['Lateral side', 0, 1.3]],
  parts: [
    part('hum', 'Humerus', 'bone', [band([[0, 6.5, -1.2], [0, 2.6, -1.2], [0, 0.7, -1.2]], [0.55, 0.8, 1.6], [0.55, 0.55, 0.55], [0, 0, 1]), ell([1.9, 0.75, -1.15], [0.5, 0.55, 0.5]), ell([-1.75, 0.8, -1.15], [0.45, 0.5, 0.5])],
      [['Landmarks', 'The medial and lateral epicondyles. The line between them is the **base** of the fossa.']], { label: [0, 5.6, -0.6] }),
    part('radius', 'Radius', 'bone', tube([[-1.0, 0.1, -1.25], [-1.1, -3, -1.25], [-1.25, -6.6, -1.25]], [0.42, 0.36, 0.42]), [['Side', 'Lateral bone of the forearm (thumb side).']], { label: [-1.3, -6.3, -0.7] }),
    part('ulna', 'Ulna', 'bone', tube([[0.8, 0.4, -1.35], [0.85, -3, -1.35], [0.95, -6.6, -1.35]], [0.55, 0.4, 0.34]), [['Side', 'Medial bone of the forearm.']], { label: [0.4, -6.3, -0.9] }),
    part('base', 'Line between the epicondyles', 'other', tube([[-1.9, 0.85, -0.2], [1.95, 0.8, -0.2]], 0.05), [['Border', 'The **base** of the triangle (an imaginary line).']], { quiz: false, short: 'Base' }),
    part('brach', 'Brachialis', 'muscle', band([[0.1, 4.6, -0.75], [0.4, 1.2, -0.7], [0.3, -0.9, -0.62]], [1.05, 1.15, 0.45], [0.3, 0.32, 0.2], [0, 0, 1]), [['Floor', 'With supinator, brachialis forms the **floor** of the fossa.']], { label: [0.9, 3.6, -0.3] }),
    part('sup', 'Supinator', 'muscle', band([[-1.7, 0.2, -0.75], [-1.3, -1.3, -0.38], [-0.9, -2.8, -0.3]], [0.6, 0.7, 0.5], [0.2, 0.24, 0.18], [0, 0, 1]), [['Floor', 'With brachialis, supinator forms the **floor** of the fossa.']], { color: '#9E4B45' }),
    part('br', 'Brachioradialis', 'muscle', band([[-1.5, 3.2, -0.6], [-2.0, 0.6, 0.0], [-1.95, -2.4, 0.1], [-1.55, -6.6, -0.2]], [0.35, 0.62, 0.62, 0.3], [0.22, 0.36, 0.34, 0.16], [0, 0, 1]), [['Border', 'The **lateral** border of the fossa.']], { label: [-2.5, -1.8, 0.4] }),
    part('pt', 'Pronator teres', 'muscle', band([[1.8, 1.0, -0.4], [0.6, -1.6, -0.2], [-1.05, -4.4, -0.55]], [0.4, 0.55, 0.35], [0.24, 0.3, 0.18], [0, 0, 1]), [['Border', 'The **medial** border of the fossa.'], ['Clinical', 'The median nerve can be trapped between its two heads (pronator syndrome).']], { label: [1.6, -0.9, 0.2] }),
    part('bic', 'Biceps brachii', 'muscle', band([[-0.2, 6.5, 0.15], [-0.3, 4, 0.3], [-0.45, 1.8, 0.15]], [0.75, 0.85, 0.3], [0.5, 0.55, 0.2], [0, 0, 1]), [['Leads to', 'Its tendon enters the fossa; its aponeurosis forms part of the roof.']], { label: [-0.35, 5.4, 0.9] }),
    part('bt', 'Biceps tendon', 'tendon', tube([[-0.45, 1.9, 0.15], [-0.55, 0.2, -0.1], [-0.6, -1.7, -0.6]], [0.2, 0.15, 0.13]), [['Position', 'The **third** structure from the medial side: lateral to the brachial artery, medial to the radial nerve.'], ['Bank recall', 'If "the most lateral structure" is asked and the radial nerve is not among the choices, the answer is the biceps tendon.']], { label: [-0.75, -0.2, 0.3] }),
    part('apo', 'Bicipital aponeurosis', 'tendon', band([[-0.5, 0.5, 0.32], [0.5, -0.5, 0.36], [1.5, -1.9, 0.15]], [0.3, 0.45, 0.5], 0.04, [0, 0, 1]), [['Roof', 'Part of the **roof** with the skin and fascia.'], ['Why it matters', 'It lies over the brachial artery and median nerve and protects them during venepuncture.']], { opacity: 0.5, color: '#CFC9B4', label: [1.2, -1.5, 0.5] }),
    part('ba', 'Brachial artery', 'artery', [tube([[0.5, 6.5, -0.05], [0.35, 2.2, 0.05], [0.12, 0.2, -0.1], [0.0, -1.2, -0.3]], 0.15), tube([[0.0, -1.2, -0.3], [-0.7, -3.2, -0.25], [-1.25, -6.6, -0.35]], 0.11), tube([[0.0, -1.2, -0.3], [0.55, -2.8, -0.85], [1.0, -6.6, -0.85]], 0.11)],
      [['Position', 'The **second** structure from the medial side: lateral to the median nerve, medial to the biceps tendon.'], ['Ends', 'It divides in the fossa into the **radial** and **ulnar** arteries.']], { label: [0.25, 3.2, 0.5] }),
    part('med', 'Median nerve', 'nerve', tube([[0.9, 6.5, -0.05], [0.75, 2.2, 0.05], [0.6, 0.2, -0.1], [0.3, -2.0, -0.55], [0.0, -6.6, -0.85]], 0.12), [['Position', 'The **most medial** structure in the fossa.']], { label: [1.15, 2.2, 0.4] }),
    part('rn', 'Radial nerve', 'nerve', [tube([[-1.0, 4.6, -0.45], [-1.25, 1.2, -0.42], [-1.4, -0.6, -0.5]], 0.11), tube([[-1.4, -0.6, -0.5], [-1.6, -3, -0.4], [-1.65, -6.6, -0.45]], 0.08), tube([[-1.4, -0.6, -0.5], [-1.3, -1.3, -0.5], [-1.15, -2.0, -0.42]], 0.08)],
      [['Position', 'The **most lateral** structure in the fossa (under the edge of brachioradialis). Hide the muscles to follow it.']], { label: [-1.5, 3.9, -0.1] }),
    part('ceph', 'Cephalic vein', 'vein', tube([[-1.95, -6.4, 0.85], [-1.8, -0.5, 1.0], [-1.5, 6.3, 0.95]], 0.12), [['Side', 'Superficial vein on the lateral side.']], { label: [-2.0, 5.2, 1.2] }),
    part('bas', 'Basilic vein', 'vein', tube([[1.75, -6.4, 0.8], [1.65, -0.2, 0.9], [1.3, 6.3, 0.5]], 0.12), [['Side', 'Superficial vein on the medial side.']], { label: [1.9, 5.2, 0.8] }),
    part('mcv', 'Median cubital vein', 'vein', tube([[-1.8, -1.6, 0.98], [-0.2, -0.3, 1.08], [1.62, 1.3, 0.88]], 0.13), [['Roof', 'Lies in the **roof** of the fossa, joining the cephalic and basilic veins.'], ['Clinical', 'The usual site for venepuncture and IV access.']], { label: [0.1, 0.3, 1.4] }),
  ],
  steps: [
    { t: 'The bones', text: 'Humerus above, radius (lateral) and ulna (medial) below. The line between the two epicondyles is the **base** of the triangle.', show: ['hum', 'radius', 'ulna', 'base'], hi: ['base'] },
    { t: 'The floor', text: '**Brachialis** and **supinator** lie on the bones and make the floor.', show: ['hum', 'radius', 'ulna', 'base', 'brach', 'sup'], hi: ['brach', 'sup'] },
    { t: 'The two borders', text: '**Brachioradialis** is the lateral border, **pronator teres** the medial border. They meet below to make the apex.', show: ['hum', 'radius', 'ulna', 'base', 'brach', 'sup', 'br', 'pt'], hi: ['br', 'pt'] },
    { t: 'Contents, medial to lateral', text: '**M**edian nerve, **B**rachial artery, **B**iceps tendon, **R**adial nerve: MBBR. The brachial artery divides here into the radial and ulnar arteries.', show: ['hum', 'radius', 'ulna', 'brach', 'sup', 'br', 'pt', 'bic', 'bt', 'ba', 'med', 'rn'], hi: ['med', 'ba', 'bt', 'rn'] },
    { t: 'The roof', text: 'Skin, fascia and the **bicipital aponeurosis**, with the **median cubital vein** on top. The aponeurosis protects the artery and nerve under the needle.', hi: ['apo', 'mcv', 'ceph', 'bas'] },
  ],
};

// =====================================================================================================
// 3. Carpal tunnel. Right wrist, palm up, looking from the fingers towards the forearm:
// x = medial/ulnar (little finger, your right), y = palmar (up), z = distal (towards you).
const T = (x, y, r = 0.25, z0 = -4, z1 = 4) => tube([[x, y, z0], [x, y, z1]], r, { sides: 14, seg: 4 });
const carpal = {
  id: 'carpal-tunnel', title: 'Carpal tunnel', region: 'Upper limb', lec: '6.03', src: 'lecture 6.03 (Anatomy of the hand), slide 5, and lecture 6.01, slide 11',
  teaser: 'What runs inside the tunnel, what stays outside, and why the palm is spared.',
  side: 'Right wrist, palm up, looking from the fingers towards the forearm: the thumb side is on your left.',
  intro: 'The carpal bones make an arch; the **flexor retinaculum** closes it into a tunnel. **Ten** things pass through: 4 FDS, 4 FDP, FPL and the **median nerve**.',
  hy: 'Contents: **4 + 4 + 1 + 1** = 4 FDS, 4 FDP, FPL, median nerve. **Not** in the tunnel: ulnar nerve and artery (Guyon\'s canal), palmaris longus, FCR (own groove). In carpal tunnel syndrome palm sensation is spared, because the palmar cutaneous branch passes over the retinaculum.',
  view: { x: 0.3, y: 0.38 }, views: [['From the fingers', 0.1, 0], ['Angled', 0.3, 0.38], ['From above (palm)', 1.35, 0]],
  parts: [
    part('trapm', 'Trapezium', 'bone', ell([-2.6, 0.05, 1.0], [0.62, 0.8, 0.8]), [['Wall', 'With the scaphoid tubercle, the **lateral** attachment of the flexor retinaculum.']], { label: [-2.9, 1.2, 1.2] }),
    part('scaph', 'Scaphoid', 'bone', ell([-2.4, -0.1, -1.1], [0.8, 0.8, 0.95]), [['Wall', 'Its tubercle, with the trapezium, is the **lateral** attachment of the flexor retinaculum.']], { label: [-3.0, 0.0, -1.4] }),
    part('floor', 'Carpal bones (floor)', 'bone', [ell([-1.3, -1.05, 1.0], [0.6, 0.55, 0.85]), ell([0.1, -1.2, 1.0], [0.75, 0.6, 0.95]), ell([-0.7, -1.15, -1.1], [0.8, 0.55, 0.9]), ell([1.0, -1.0, -1.1], [0.8, 0.55, 0.9]), ell([1.6, -0.85, 1.0], [0.75, 0.6, 0.9])], [['Floor', 'The carpal bones form the floor and sides of the tunnel (the carpal arch).']], { label: [0.3, -2.6, 1.4] }),
    part('ham', 'Hamate and its hook', 'bone', ell([2.25, 0.25, 1.0], [0.3, 0.7, 0.45]), [['Wall', 'With the pisiform, the **medial** attachment of the flexor retinaculum.']], { label: [2.6, 0.6, 1.3], short: 'Hook of hamate' }),
    part('pisi', 'Pisiform', 'bone', ell([2.45, 0.35, -1.1], [0.5, 0.5, 0.5]), [['Wall', 'With the hook of hamate, the **medial** attachment of the flexor retinaculum.'], ['Note', 'A sesamoid bone in the tendon of flexor carpi ulnaris.']], { label: [3.6, 1.2, -1.2] }),
    part('fr', 'Flexor retinaculum', 'lig', band([[-2.3, 0.85, -0.2], [-1.1, 1.0, -0.2], [0, 1.02, -0.2], [1.1, 0.85, -0.2], [2.0, 0.42, -0.2]], 1.9, 0.08, [0, 1, 0]), [['Roof', 'The roof of the carpal tunnel (transverse carpal ligament).'], ['Attachments', 'Medially: pisiform and hook of hamate. Laterally: scaphoid tubercle and trapezium.'], ['Job', 'Holds the long flexor tendons in place at the wrist.']], { opacity: 0.55, label: [0, 1.3, 1.9] }),
    part('fdp', 'Flexor digitorum profundus (4 tendons)', 'tendon', [T(-0.75, -0.42), T(-0.1, -0.45), T(0.55, -0.45), T(1.2, -0.42)], [['Inside', 'Four tendons in the deep row of the tunnel.']], { short: 'FDP ×4', label: [0.2, -0.45, 4.2] }),
    part('fds', 'Flexor digitorum superficialis (4 tendons)', 'tendon', [T(0.0, 0.55), T(0.62, 0.52), T(-0.45, 0.07), T(0.95, 0.07)], [['Inside', 'Four tendons superficial to the profundus tendons.']], { short: 'FDS ×4', color: '#E6E0CB', label: [0.3, 0.55, 4.2] }),
    part('fpl', 'Flexor pollicis longus', 'tendon', T(-1.4, -0.2), [['Inside', 'One tendon on the lateral (thumb) side of the tunnel.']], { short: 'FPL', color: '#C9C2A8', label: [-1.4, -0.2, 4.2] }),
    part('med', 'Median nerve', 'nerve', band([[-0.82, 0.62, -4], [-0.82, 0.62, 4]], 0.34, 0.15, [0, 1, 0], { seg: 4 }), [['Inside', 'The only nerve in the tunnel, just under the retinaculum.'], ['Clinical', 'Carpal tunnel syndrome: numb lateral 3½ fingers at night and thenar wasting; **palm sensation is spared**.']], { label: [-0.82, 0.65, 4.2] }),
    part('pcb', 'Palmar cutaneous branch of the median nerve', 'nerve', tube([[-0.9, 1.3, -4], [-0.75, 1.38, 0], [-0.4, 1.42, 4]], 0.07), [['Outside', 'Passes **over** the retinaculum, so palm sensation is spared in carpal tunnel syndrome.']], { short: 'Palmar cutaneous br.', label: [-0.6, 1.7, 2.6] }),
    part('pl', 'Palmaris longus', 'tendon', band([[0.15, 1.42, -4], [0.15, 1.42, 4]], 0.3, 0.07, [0, 1, 0], { seg: 4 }), [['Outside', 'Passes **superficial** to the flexor retinaculum.']], { label: [0.25, 1.75, -3.0] }),
    part('fcr', 'Flexor carpi radialis', 'tendon', T(-1.85, 0.27, 0.19), [['Outside', 'Runs in its **own groove**, not in the carpal tunnel.']], { short: 'FCR', color: '#BFB79C', label: [-1.95, 0.4, 4.2] }),
    part('ua', 'Ulnar artery', 'artery', T(1.95, 1.0, 0.15), [['Outside', 'Superficial to the retinaculum, in **Guyon\'s canal** with the ulnar nerve.']], { label: [1.8, 1.4, 4.0] }),
    part('un', 'Ulnar nerve', 'nerve', T(2.35, 0.95, 0.14), [['Outside', 'Superficial to the retinaculum, in **Guyon\'s canal**, beside the pisiform.']], { label: [2.7, 1.25, 4.0] }),
  ],
  steps: [
    { t: 'The carpal arch', text: 'The carpal bones form a trough. Its lateral pillar is the **scaphoid tubercle and trapezium**; its medial pillar is the **pisiform and hook of hamate**.', show: ['trapm', 'scaph', 'floor', 'ham', 'pisi'], hi: ['trapm', 'scaph', 'ham', 'pisi'] },
    { t: 'The roof', text: 'The **flexor retinaculum** stretches from pillar to pillar and turns the trough into a tunnel.', show: ['trapm', 'scaph', 'floor', 'ham', 'pisi', 'fr'], hi: ['fr'] },
    { t: 'Inside: 4 + 4 + 1 + 1', text: 'Four **FDP** tendons (deep), four **FDS** tendons (superficial), **FPL** on the thumb side and the **median nerve** just under the roof.', show: ['trapm', 'scaph', 'floor', 'ham', 'pisi', 'fr', 'fdp', 'fds', 'fpl', 'med'], hi: ['fdp', 'fds', 'fpl', 'med'], view: [0.12, 0] },
    { t: 'Outside the tunnel', text: 'The **ulnar nerve and artery** (Guyon\'s canal) and **palmaris longus** pass superficial to the retinaculum. **FCR** has its own groove.', hi: ['ua', 'un', 'pl', 'fcr'], fade: true, view: [0.12, 0] },
    { t: 'Carpal tunnel syndrome', text: 'The **median nerve** is squeezed: numb lateral 3½ fingers at night, thenar wasting. The palm keeps its sensation, because the **palmar cutaneous branch** runs over the roof.', hi: ['med'], red: true, show: ['trapm', 'scaph', 'floor', 'ham', 'pisi', 'fr', 'fdp', 'fds', 'fpl', 'med', 'pcb'] },
  ],
};

// =====================================================================================================
// 4. Anatomical snuffbox. Right wrist from the thumb (radial) side: x = distal (towards the thumb tip), y = dorsal (up), z = towards you (lateral).
const snuff = {
  id: 'snuffbox', title: 'Anatomical snuffbox', region: 'Upper limb', lec: '6.01', src: 'lecture 6.01 (Anatomy of the forearm), slide 20, and lecture 5.01, slide 18',
  teaser: 'Three tendons, two bones in the floor and one artery: why tenderness here means scaphoid.',
  side: 'Right wrist seen from the thumb side: the forearm is at the bottom, the thumb points up, and the back of the hand is on your right.',
  intro: 'A triangular hollow on the posterolateral wrist. **EPL** is its medial border; **APL and EPB** are its lateral border. The **scaphoid** and trapezium are the floor and the **radial artery** crosses it.',
  hy: 'Snuffbox tenderness after a fall on the outstretched hand = **scaphoid fracture** until proven otherwise (risk of avascular necrosis). Content: **radial artery** (pulse).',
  turn: [0, 0, 1.2], view: { x: 0.1, y: 0.2, fit: 0.8 }, views: [['Thumb side', 0.1, 0.2], ['Back of hand', 0.1, -1.3], ['Palm side', 0.1, 1.5]],
  parts: [
    part('radius', 'Radius', 'bone', [tube([[-4.0, 0, -0.7], [-2.2, 0, -0.7], [-0.9, 0, -0.65]], [0.62, 0.68, 0.88]), ell([-0.55, -0.15, -0.15], [0.5, 0.45, 0.45])], [['Landmark', 'Its styloid process is at the base of the snuffbox.']], { label: [-3.2, 0.0, 0.75] }),
    part('scaph', 'Scaphoid', 'bone', ell([0.65, -0.1, -0.35], [0.78, 0.58, 0.62]), [['Floor', 'Forms the **floor** of the snuffbox with the trapezium.'], ['Clinical', 'Tenderness in the snuffbox = scaphoid fracture until proven otherwise; the proximal pole is at risk of avascular necrosis.']], { label: [-0.25, 0.8, 0.1] }),
    part('trapm', 'Trapezium', 'bone', ell([1.95, -0.25, -0.25], [0.6, 0.55, 0.56]), [['Floor', 'Forms the floor of the snuffbox with the scaphoid.'], ['Hint', 'Trapezi**um** is by the th**um**b.']], { label: [0.7, 1.25, 0.55] }),
    part('mc1', 'First metacarpal and thumb', 'bone', [tube([[2.65, -0.5, 0], [5.6, -1.55, 0.3]], [0.42, 0.34]), tube([[5.9, -1.68, 0.32], [7.6, -2.2, 0.4]], [0.32, 0.27]), tube([[7.85, -2.28, 0.4], [9.0, -2.55, 0.42]], [0.26, 0.2])], [['What you see', 'The thumb. The three tendons that bound the snuffbox all go to it.']], { short: 'Thumb', label: [5.0, 1.9, 2.45] }),
    part('rest', 'Rest of the wrist', 'bone', [], [], { opacity: 0.42, list: false, quiz: false, label: false, pick: false }),
    part('apl', 'Abductor pollicis longus', 'tendon', tube([[-4.0, -0.3, 0.2], [-1.5, 0.1, 0.6], [-0.5, 0.25, 0.64], [0.85, 0.55, 0.47]], 0.14), [['Border', 'With EPB, the **lateral (anterior)** border of the snuffbox.'], ['Goes to', 'Base of the first metacarpal.']], { short: 'APL', label: [-2.6, 0.45, 0.8] }),
    part('epb', 'Extensor pollicis brevis', 'tendon', tube([[-4.0, -0.55, 0.1], [-1.5, -0.12, 0.62], [-0.5, 0.02, 0.68], [1.3, 0.0, 0.5], [2.6, 0.45, 1.32], [4.0, 0.82, 2.15]], 0.12), [['Border', 'With APL, the **lateral (anterior)** border of the snuffbox.'], ['Goes to', 'Base of the proximal phalanx of the thumb.']], { short: 'EPB', color: '#E6E0CB', label: [2.7, 0.1, 1.55] }),
    part('epl', 'Extensor pollicis longus', 'tendon', tube([[-4.0, -0.95, -0.9], [-1.3, -1.05, -0.75], [0.3, -0.75, -0.3], [1.6, -0.25, 0.38], [3.0, 0.42, 1.5], [4.6, 0.9, 2.18], [6.0, 1.36, 2.38]], 0.12), [['Border', 'The **medial (posterior)** border of the snuffbox.'], ['Goes to', 'Base of the distal phalanx of the thumb.'], ['Hint', 'The **L**ong one is on the medial side; the brief pair is lateral.']], { short: 'EPL', label: [-2.6, -1.35, -0.7] }),
    part('box', 'Anatomical snuffbox', 'space', { poly: [[-0.5, 0.02, 0.7], [-1.1, -1.0, -0.68], [0.4, -0.72, -0.25], [1.7, -0.2, 0.42], [2.9, 0.4, 1.4], [1.3, 0.05, 0.5]] }, [['Borders', 'Medial: EPL. Lateral: APL and EPB.'], ['Floor', 'Scaphoid and trapezium.'], ['Content', 'Radial artery.']], { opacity: 0.4, short: 'Snuffbox', label: [0.6, -0.5, 0.5] }),
    part('ra', 'Radial artery', 'artery', tube([[-4.0, 1.1, -0.3], [-0.9, 1.0, 0.0], [-0.1, 0.6, 0.36], [0.5, -0.1, 0.4], [1.2, -0.42, 0.1], [1.75, -0.1, -0.5]], 0.13), [['Course', 'Leaves the front of the wrist, passes under APL and EPB and crosses the **floor** of the snuffbox over the scaphoid and trapezium.'], ['Clinical', 'Its pulse can be felt in the snuffbox.']], { label: [-2.6, 1.45, -0.2] }),
  ],
  steps: [
    { t: 'The bones', text: 'The end of the radius, then the **scaphoid**, the **trapezium** and the thumb.', show: ['rest', 'radius', 'scaph', 'trapm', 'mc1'], hi: ['scaph', 'trapm'] },
    { t: 'Lateral border', text: '**APL and EPB** run together over the radial styloid to the thumb.', show: ['rest', 'radius', 'scaph', 'trapm', 'mc1', 'apl', 'epb'], hi: ['apl', 'epb'] },
    { t: 'Medial border', text: '**EPL** comes from the back of the wrist and crosses obliquely to the tip of the thumb. The hollow between it and the other two is the snuffbox.', show: ['rest', 'radius', 'scaph', 'trapm', 'mc1', 'apl', 'epb', 'epl', 'box'], hi: ['epl', 'box'] },
    { t: 'Content', text: 'The **radial artery** crosses the floor of the snuffbox, on the scaphoid and trapezium.', hi: ['ra', 'box'], fade: true },
    { t: 'Why it matters', text: 'After a fall on the outstretched hand, tenderness here means a **scaphoid fracture** until proven otherwise. The proximal pole can lose its blood supply.', hi: ['scaph'], red: true, fade: true },
  ],
};

// =====================================================================================================
// 5. Femoral triangle. Right thigh from the front: x = medial (your right), y = up, z = towards you (anterior).
const femoral = {
  id: 'femoral-triangle', title: 'Femoral triangle', region: 'Lower limb', lec: '2.07', src: 'lecture 2.07 (Anteromedial thigh and lumbar plexus), slides 22 and 27, and lecture 4.01, slides 6–8, 24, 29',
  teaser: 'Borders, floor and NAVEL: nerve, artery, vein, empty space, lymph. What the sheath does not cover.',
  side: 'Right thigh seen from the front: the outer side (lateral) is on your left, the midline on your right.',
  intro: 'A triangle in the upper front of the thigh. Above: the **inguinal ligament**. Lateral: the medial border of **sartorius**. Medial: the lateral border of **adductor longus**.',
  hy: 'Contents **lateral → medial: N**erve, **A**rtery, **V**ein, **E**mpty space (femoral canal) with **L**ymphatics = NAVEL. The **femoral sheath** encloses the artery, vein and canal but **not the nerve**. A femoral hernia passes through the femoral ring; the **lacunar ligament** is its medial edge.',
  view: { x: -0.08, y: -0.12 }, views: [['Front', -0.08, -0.12], ['Medial side', 0, -1.3], ['Lateral side', 0, 1.3]],
  parts: [
    part('pelvis', 'Hip bone: ASIS and pubic tubercle', 'bone', [ell([-3.7, 4.3, 0.1], [0.55, 0.6, 0.5]), ell([2.0, 1.55, 0.2], [0.5, 0.45, 0.45]), band([[-3.7, 4.6, -0.6], [-2.8, 6.4, -1.0], [-0.8, 7.2, -1.6]], [0.5, 0.7, 0.6], 0.25, [0, 0, 1]), band([[2.0, 1.5, -0.2], [1.2, 2.3, -0.9], [-0.4, 3.0, -1.6]], [0.45, 0.5, 0.5], 0.3, [0, 0, 1])], [['Landmarks', 'The inguinal ligament runs from the anterior superior iliac spine (ASIS) to the pubic tubercle.']], { label: [-3.5, 5.3, 0.4], short: 'ASIS' }),
    part('femur', 'Femur', 'bone', [ell([-1.3, 1.9, -2.3], [0.95, 0.95, 0.9]), tube([[-2.0, 1.3, -2.2], [-2.9, 0.4, -2.1], [-2.4, -4, -1.9], [-1.5, -9.2, -1.7]], [0.5, 0.75, 0.55, 0.6])], [['What you see', 'The femur lies deep, behind the muscles of the floor.']], { label: [-2.0, -8.6, -0.9] }),
    part('il', 'Inguinal ligament', 'lig', band([[-3.28, 4.85, 0.3], [-0.85, 2.88, 0.42], [1.58, 0.95, 0.3]], 0.2, 0.09, [0, 0, 1]), [['Border', 'The **superior** border (base) of the triangle.'], ['Landmark', 'The femoral artery enters the thigh deep to its mid-point (the mid-inguinal point).']], { label: [-2.3, 4.4, 0.7] }),
    part('lac', 'Lacunar ligament', 'lig', { poly: [[0.75, 1.62, 0.32], [1.55, 0.98, 0.3], [0.9, 0.95, -0.2]] }, [['Where', 'At the medial end of the inguinal ligament.'], ['Why it matters', 'It is the **medial boundary of the femoral ring**. A femoral hernia passes here.']], { sheet: true, label: [1.6, 1.7, 0.6] }),
    part('sart', 'Sartorius', 'muscle', band([[-3.2, 4.7, 0.3], [-2.3, 0.8, 0.75], [-1.0, -4.6, 0.45], [-0.2, -9.0, -0.4]], [0.4, 0.7, 0.7, 0.55], [0.18, 0.22, 0.22, 0.18], [0, 0, 1]), [['Border', 'Its medial border is the **lateral** border of the triangle.'], ['Nerve', 'Femoral nerve.']], { label: [-2.9, 1.0, 1.1] }),
    part('al', 'Adductor longus', 'muscle', band([[1.5, 0.6, 0.0], [0.7, -1.8, -0.3], [-0.6, -4.6, -1.2], [-1.7, -6.4, -2.0]], [0.3, 0.8, 1.0, 0.8], [0.2, 0.26, 0.26, 0.2], [0, 0, 1]), [['Border', 'Its lateral border is the **medial** border of the triangle.'], ['Also', 'It separates the profunda femoris from the femoral vessels.']], { label: [1.5, -2.0, 0.3] }),
    part('ilio', 'Iliopsoas', 'muscle', band([[-1.75, 6.9, -2.3], [-1.8, 3.4, -0.8], [-1.7, 1.6, -0.8], [-1.8, -0.7, -2.8]], [0.9, 0.85, 0.7, 0.35], [0.5, 0.6, 0.55, 0.3], [0, 0, 1]), [['Floor', 'The **lateral** part of the floor.'], ['Relation', 'The femoral nerve runs between iliacus and psoas; the femoral artery lies on iliopsoas.']], { color: '#9E4B45', label: [-2.1, 6.0, -1.0] }),
    part('pect', 'Pectineus', 'muscle', band([[0.7, 1.05, -0.4], [-0.3, -0.2, -0.75], [-1.5, -1.9, -2.6]], [0.55, 0.7, 0.45], [0.3, 0.34, 0.2], [0, 0, 1]), [['Floor', 'The **medial** part of the floor.']], { color: '#A8514A', label: [0.6, 0.1, -0.2] }),
    part('fn', 'Femoral nerve', 'nerve', [tube([[-1.95, 6.7, -1.75], [-1.85, 4.2, -0.5], [-1.78, 3.0, -0.12], [-1.75, 1.9, 0.02]], 0.15), tube([[-1.75, 1.9, 0.02], [-2.2, 0.6, 0.15], [-2.5, -0.9, 0.3]], 0.07), tube([[-1.75, 1.9, 0.02], [-1.75, 0.4, 0.1], [-1.8, -1.2, 0.2]], 0.07), tube([[-1.75, 1.9, 0.02], [-1.3, 0.5, 0.05], [-1.2, -0.9, 0.0]], 0.07), tube([[-1.75, 1.9, 0.02], [-1.25, 0.2, -0.05], [-0.75, -4.5, -0.3], [-0.7, -8.6, -1.25]], 0.06)],
      [['Position', 'The **most lateral** content, and **outside the femoral sheath**.'], ['Origin', 'Posterior divisions of **L2–L4**; the largest branch of the lumbar plexus.'], ['Branches', 'Muscular branches (quadriceps, sartorius, pectineus), cutaneous nerves of the thigh and the **saphenous nerve**.']], { label: [-2.5, 2.4, 0.4] }),
    part('fa', 'Femoral artery', 'artery', [tube([[-1.1, 6.7, -1.7], [-1.0, 4.2, -0.5], [-0.98, 3.0, -0.05], [-0.75, 0, 0.0], [-0.5, -4.6, -0.45], [-0.85, -8.6, -1.5]], 0.17), tube([[-0.85, 1.1, 0.0], [-1.25, -0.4, -0.65], [-1.35, -2.5, -1.4], [-1.5, -5.2, -2.0]], 0.12)],
      [['Position', 'Second from lateral; inside the femoral sheath. It enters deep to the **mid-inguinal point**.'], ['Origin', 'Continuation of the external iliac artery.'], ['Branch', '**Profunda femoris**, the chief artery of the thigh, arises in the triangle. Its medial circumflex femoral branch supplies the head and neck of the femur.']], { label: [-0.9, -2.2, 0.5] }),
    part('fv', 'Femoral vein', 'vein', tube([[-0.4, 6.7, -1.9], [-0.25, 4.0, -0.6], [-0.22, 2.6, -0.05], [-0.22, 0, -0.1], [-0.45, -4.6, -0.7], [-0.9, -8.6, -1.8]], 0.18), [['Position', 'Medial to the artery; inside the femoral sheath.'], ['Becomes', 'The external iliac vein under the inguinal ligament.'], ['Receives', 'The great saphenous vein and the profunda femoris vein.']], { label: [-0.1, 4.6, 0.2] }),
    part('gsv', 'Great saphenous vein', 'vein', tube([[2.0, -8.6, 1.0], [1.3, -4, 1.05], [0.5, -0.6, 0.95], [0.0, 0.9, 0.6], [-0.18, 1.35, 0.15]], 0.12), [['Course', 'Runs up the medial side of the thigh under the skin and passes through the **saphenous opening** to join the femoral vein.']], { label: [1.7, -6, 1.3] }),
    part('canal', 'Femoral canal and deep inguinal node', 'lymph', [tube([[0.4, 2.05, 0.05], [0.4, 0.95, 0.0]], [0.3, 0.14]), ell([0.4, 1.6, 0.08], [0.2, 0.3, 0.2])], [['Position', 'The **most medial** compartment: the "empty space" of NAVEL.'], ['Contains', 'Fat, lymphatics and the **deep inguinal lymph nodes**.'], ['Clinical', 'Its opening is the femoral ring. A **femoral hernia** passes through it; the lacunar ligament is on its medial side.']], { short: 'Femoral canal', opacity: 0.8, label: [0.9, 0.7, 0.4] }),
    part('sheath', 'Femoral sheath', 'other', band([[-0.25, 2.75, 0.02], [-0.3, 1.9, 0.0], [-0.42, 0.9, -0.02]], [1.12, 1.02, 0.72], [0.42, 0.4, 0.34], [0, 0, 1]), [['Encloses', 'The femoral **artery, vein and canal**.'], ['Does not enclose', 'The femoral **nerve**, which lies lateral to it.']], { opacity: 0.28, color: '#D5E2EA', tag: 'Fascia', label: [0.6, 3.0, 0.5] }),
  ],
  steps: [
    { t: 'The base', text: 'The **inguinal ligament** runs from the ASIS to the pubic tubercle. It is the upper border.', show: ['pelvis', 'femur', 'il'], hi: ['il'] },
    { t: 'The two sides', text: 'Lateral side: the medial border of **sartorius**. Medial side: the lateral border of **adductor longus**. They meet below at the apex.', show: ['pelvis', 'femur', 'il', 'sart', 'al'], hi: ['sart', 'al'] },
    { t: 'The floor', text: '**Iliopsoas** laterally and **pectineus** medially.', show: ['pelvis', 'femur', 'il', 'sart', 'al', 'ilio', 'pect'], hi: ['ilio', 'pect'] },
    { t: 'NAVEL', text: 'From lateral to medial: femoral **N**erve, **A**rtery, **V**ein, then the **E**mpty space with **L**ymphatics (femoral canal and deep inguinal nodes).', show: ['pelvis', 'il', 'sart', 'al', 'ilio', 'pect', 'fn', 'fa', 'fv', 'canal'], hi: ['fn', 'fa', 'fv', 'canal'] },
    { t: 'The sheath leaves the nerve out', text: 'The **femoral sheath** wraps the artery, the vein and the canal. The **nerve** stays outside it, on the lateral side.', show: ['pelvis', 'il', 'ilio', 'pect', 'fn', 'fa', 'fv', 'canal', 'sheath'], hi: ['sheath', 'fn'] },
    { t: 'Femoral hernia', text: 'A hernia passes down the **femoral canal**. The **lacunar ligament** is the sharp medial edge of its opening.', hi: ['canal', 'lac'], fade: true },
    { t: 'Leaving the triangle', text: 'The **great saphenous vein** joins the femoral vein here. The femoral vessels leave at the apex and enter the adductor canal.', hi: ['gsv', 'fv', 'fa'], fade: true },
  ],
};

// =====================================================================================================
// 6. Knee ligaments. Right knee from the front: x = medial (your right), y = up, z = towards you (anterior).
const knee = {
  id: 'knee-ligaments', title: 'Knee ligaments and menisci', region: 'Lower limb', lec: '3.01', src: 'lecture 3.01 (Knee, popliteal fossa and leg), slides 5, 7, 8 and 10',
  teaser: 'See the cruciates cross inside the joint, the two collaterals and why the medial meniscus tears more.',
  side: 'Right knee seen from the front: the inner side (medial) is on your right. The femur is see-through so you can look into the joint.',
  intro: 'Two **cruciate** ligaments cross inside the joint, two **collateral** ligaments run down the sides, and two **menisci** sit on the tibia. The cruciates are named by where they attach on the **tibia**.',
  hy: '**ACL** prevents anterior displacement of the tibia; **PCL** prevents posterior displacement. The **medial meniscus** is attached to the medial collateral ligament, so it is less mobile and torn more often. Valgus blow: MCL + medial meniscus + ACL = unhappy triad.',
  view: { x: 0.05, y: -0.3 }, views: [['Front', 0.05, -0.3], ['Medial side', 0, -1.4], ['Back', 0, Math.PI], ['From above', 1.3, 0]],
  parts: [
    part('femur', 'Femur', 'bone', [band([[0, 8, 0], [0, 4.2, 0], [0, 2.9, -0.1]], [0.85, 1.1, 2.1], [0.85, 0.95, 1.2], [0, 0, 1]), ell([1.55, 1.55, -0.1], [1.05, 1.25, 1.55]), ell([-1.55, 1.55, -0.1], [1.05, 1.2, 1.5])], [['What you see', 'The two condyles of the femur with the intercondylar notch between them, where the cruciates attach.']], { opacity: 0.42, color: '#F3ECD8', em: 0.4, label: [-1.0, 6.8, 1.0] }),
    part('tibia', 'Tibia', 'bone', [ell([0, -0.8, 0], [2.65, 0.55, 1.75]), band([[0, -1.0, 0], [0.05, -3.4, 0.1], [0.1, -8, 0]], [2.2, 1.0, 0.75], [1.5, 0.9, 0.7], [0, 0, 1]), ell([0, -2.3, 1.2], [0.55, 0.6, 0.4])], [['What you see', 'The flat top (plateau) carries the two menisci. The cruciates are named by their tibial attachment.']], { label: [0.2, -6.5, 1.2] }),
    part('fibula', 'Fibula', 'bone', [ell([-2.65, -1.9, -0.9], [0.52, 0.6, 0.52]), tube([[-2.65, -2.3, -0.9], [-2.35, -8, -0.7]], 0.3)], [['What you see', 'The lateral collateral ligament attaches to its head.']], { label: [-2.6, -6.5, -0.4] }),
    part('pat', 'Patella and patellar ligament', 'bone', [ell([0, 2.0, 1.95], [0.95, 1.0, 0.4]), band([[-0.6, -0.45, 2.35], [-0.8, -1.3, 2.5], [-0.98, -2.05, 2.5]], 0.5, 0.09, [0, 0, 1], { keep: true })], [['What you see', 'The patella sits in the quadriceps tendon; the patellar ligament joins it to the tibial tuberosity. The fibrous capsule blends with it in front.']], { opacity: 0.36, short: 'Patella', label: [-0.6, 1.6, 3.1] }),
    part('mm', 'Medial meniscus', 'cart', band(arcXZ(1.6, 0.1, 0.72, 1.12, -142, 142, -0.45, 11, [-0.1, 0.3]), 0.28, 0.11, [0, 1, 0]), [['Shape', '**C-shaped**.'], ['Attachment', 'Attached to the **tibial (medial) collateral ligament** and the capsule, so it is less mobile.'], ['Clinical', '**Torn more often** than the lateral meniscus. A torn fragment can jam the joint: locking.']], { label: [2.7, -0.3, 1.3] }),
    part('lm', 'Lateral meniscus', 'cart', band(arcXZ(-1.32, 0.2, 0.74, 1.0, 32, 328, 0.08, 13, [0, 0.12]), 0.3, 0.11, [0, 1, 0]), [['Shape', '**Nearly circular**.'], ['Attachment', 'Not attached to the lateral collateral ligament, so it is more mobile.']], { label: [-2.6, 0.3, 1.4] }),
    part('tl', 'Transverse ligament', 'lig', tube([[1.15, -0.22, 1.14], [0.1, 0.03, 1.36], [-0.9, 0.04, 1.1]], 0.07), [['Job', 'Joins the two menisci in front.']], { label: [0, 0.3, 1.8] }),
    part('acl', 'Anterior cruciate ligament', 'lig', tube([[0.05, -0.12, 0.85], [-0.25, 0.45, 0.0], [-0.6, 1.0, -0.9]], 0.18), [['Attachments', 'Anterior intercondylar area of the tibia → up, back and laterally → **medial side of the lateral femoral condyle**.'], ['Job', '**Prevents anterior displacement of the tibia**. Tested by the anterior drawer and Lachman tests.'], ['Note', 'The weaker of the two cruciates.']], { short: 'ACL', color: '#F0A93B', label: [-0.5, 0.55, 0.6] }),
    part('pcl', 'Posterior cruciate ligament', 'lig', tube([[0.1, -0.75, -1.15], [0.3, 0.1, -0.65], [0.55, 0.8, -0.15]], 0.21), [['Attachments', 'Posterior intercondylar area of the tibia → up and forward on the medial side of the ACL → **lateral side of the medial femoral condyle**.'], ['Job', '**Prevents posterior displacement of the tibia**.'], ['Note', 'The stronger of the two cruciates.']], { short: 'PCL', color: '#4FA3E0', label: [0.75, 0.5, 0.4] }),
    part('mcl', 'Tibial (medial) collateral ligament', 'lig', band([[2.96, 2.0, -0.3], [2.84, 0.6, -0.15], [2.72, -0.6, 0.0], [2.63, -1.2, 0.1], [2.38, -1.8, 0.2], [1.93, -2.5, 0.3], [1.4, -3.3, 0.4]], 0.5, 0.07, [1, 0, 0]), [['Shape', 'A **flat band** from the medial epicondyle to the medial tibial condyle.'], ['Attachment', '**Attached to the medial meniscus**.'], ['Clinical', 'Weaker and more often injured. A valgus blow can tear the MCL, the medial meniscus and the ACL together (unhappy triad).']], { short: 'MCL', label: [3.2, -1.2, 0.4] }),
    part('lcl', 'Fibular (lateral) collateral ligament', 'lig', tube([[-2.75, 1.6, -0.2], [-2.9, 0.3, -0.7], [-2.8, -1.05, -1.2]], 0.15), [['Shape', '**Cord-like**, from the lateral epicondyle to the **head of the fibula**.'], ['Relation', 'Stronger; separated from the capsule and lateral meniscus by a bursa and the popliteus tendon.']], { short: 'LCL', label: [-3.4, 0.7, -0.4] }),
  ],
  steps: [
    { t: 'The bones', text: 'Femur above, tibia below, fibula on the lateral side. The femur is drawn see-through so you can look into the notch between its condyles.', show: ['femur', 'tibia', 'fibula'], hi: [] },
    { t: 'The menisci', text: 'Two rings of fibrocartilage on the tibia deepen the joint and absorb shock. Medial: **C-shaped**. Lateral: **nearly circular**. The transverse ligament joins them in front.', show: ['tibia', 'fibula', 'mm', 'lm', 'tl'], hi: ['mm', 'lm'], view: [1.0, -0.2, 0.62] },
    { t: 'Anterior cruciate', text: 'From the **front** of the tibia, up, back and laterally to the lateral femoral condyle. It stops the tibia sliding **forward** (anterior drawer, Lachman).', show: ['femur', 'tibia', 'fibula', 'mm', 'lm', 'acl'], hi: ['acl'], view: [0.1, -0.5] },
    { t: 'Posterior cruciate', text: 'From the **back** of the tibia, up and forward to the medial femoral condyle. It stops the tibia sliding **back**. The two cross like an X.', show: ['femur', 'tibia', 'fibula', 'mm', 'lm', 'acl', 'pcl'], hi: ['pcl'], view: [0.1, -1.2] },
    { t: 'The collaterals', text: 'Medial: a **flat band** fixed to the medial meniscus. Lateral: a **cord** to the head of the fibula, free of the meniscus.', show: ['femur', 'tibia', 'fibula', 'mm', 'lm', 'acl', 'pcl', 'mcl', 'lcl'], hi: ['mcl', 'lcl'], view: [0.05, -0.3] },
    { t: 'The unhappy triad', text: 'A blow to the outside of the knee (valgus) tears the **MCL**, the **medial meniscus** fixed to it, and the **ACL**.', show: ['femur', 'tibia', 'fibula', 'mm', 'lm', 'acl', 'pcl', 'mcl', 'lcl'], hi: ['mcl', 'mm', 'acl'], red: true, fade: true },
  ],
};

// =====================================================================================================
// 7. Popliteal fossa. Right knee from behind: x = lateral (your right), y = up, z = towards you (posterior).
const popliteal = {
  id: 'popliteal-fossa', title: 'Popliteal fossa', region: 'Lower limb', lec: '3.01', src: 'lecture 3.01 (Knee, popliteal fossa and leg), slide 13, and lecture 4.01, slides 9, 39 and 40',
  teaser: 'The diamond behind the knee and its contents from superficial to deep.',
  side: 'Right knee seen from behind: the outer side (lateral) is on your right.',
  intro: 'A diamond behind the knee. Above: **biceps femoris** laterally, **semimembranosus and semitendinosus** medially. Below: the two heads of **gastrocnemius**.',
  hy: 'From superficial to deep: **tibial nerve → popliteal vein → popliteal artery** (deepest, on the femur, so the pulse is hard to feel). The **common fibular nerve** follows biceps and winds round the neck of the fibula, where injury gives foot drop.',
  view: { x: -0.05, y: 0.15 }, views: [['Back', -0.05, 0.15], ['Lateral side', 0, 1.35], ['Medial side', 0, -1.35]],
  parts: [
    part('femur', 'Femur', 'bone', [band([[0, 8, -1.7], [0, 4.2, -1.7], [0, 2.6, -1.6]], [0.8, 1.05, 2.0], [0.8, 0.85, 1.0], [0, 0, 1]), ell([1.4, 1.4, -1.5], [1.0, 1.15, 1.2]), ell([-1.4, 1.4, -1.5], [1.0, 1.2, 1.25])], [['Floor', 'Its popliteal surface is part of the floor. The popliteal artery lies directly on it.']], { label: [0.6, 7.4, -2.2] }),
    part('tibia', 'Tibia', 'bone', [ell([0, -0.7, -1.6], [2.4, 0.5, 1.4]), band([[0, -0.9, -1.6], [0, -3.2, -1.6], [0, -8, -1.6]], [2.0, 1.0, 0.75], [1.2, 0.85, 0.7], [0, 0, 1])], [['What you see', 'The back of the tibia, below the joint.']], { label: [0.6, -7.6, -2.2] }),
    part('fibula', 'Fibula', 'bone', [ell([2.5, -1.8, -1.7], [0.5, 0.58, 0.5]), tube([[2.5, -2.3, -1.7], [2.3, -8, -1.6]], 0.3)], [['Landmark', 'The common fibular nerve winds round its **neck**, just under the skin.']], { label: [2.5, -7.4, -0.7] }),
    part('pop', 'Popliteus', 'muscle', band([[2.25, 0.9, -1.5], [1.3, -0.3, -1.05], [0.2, -1.3, -1.05], [-0.9, -2.5, -2.0]], [0.22, 0.5, 0.7, 0.55], 0.15, [0, 0, 1]), [['Floor', 'With the femur and the capsule, popliteus forms the **floor**.'], ['Landmark', 'The popliteal artery divides at its lower border.']], { color: '#9E4B45', label: [-0.9, -2.1, -0.9] }),
    part('bf', 'Biceps femoris', 'muscle', band([[0.55, 8.4, 0.0], [1.5, 5, 0.15], [2.4, 1.6, -0.1], [2.6, -0.9, -1.2]], [0.5, 0.55, 0.42, 0.2], [0.3, 0.32, 0.26, 0.14], [0, 0, 1]), [['Border', 'The **superolateral** border.'], ['Relation', 'The common fibular nerve runs along its edge.']], { label: [2.2, 4.6, 0.6] }),
    part('sm', 'Semimembranosus', 'muscle', band([[-0.6, 8.4, -0.15], [-1.6, 5, -0.05], [-2.4, 1.6, -0.3], [-1.85, -0.9, -1.55]], [0.5, 0.6, 0.5, 0.25], [0.3, 0.32, 0.28, 0.16], [0, 0, 1]), [['Border', 'With semitendinosus, the **superomedial** border.']], { label: [-2.6, 3.2, 0.4] }),
    part('st', 'Semitendinosus', 'muscle', band([[-0.5, 8.4, 0.3], [-1.45, 5, 0.42], [-2.25, 1.8, 0.35], [-2.65, -1.2, -0.7], [-2.0, -2.8, -2.1], [-1.15, -3.8, -3.0]], [0.3, 0.26, 0.14, 0.11, 0.1, 0.1], [0.2, 0.18, 0.11, 0.09, 0.08, 0.08], [0, 0, 1]), [['Border', 'With semimembranosus, the **superomedial** border. It lies on semimembranosus and ends as a long tendon.']], { color: '#C96A5F', label: [-1.2, 6.6, 0.8] }),
    part('gm', 'Gastrocnemius (medial head)', 'muscle', band([[-1.45, 2.2, -0.8], [-1.5, 0.2, -0.1], [-1.05, -3.2, 0.5], [-0.6, -8, 0.35]], [0.3, 0.5, 0.62, 0.55], [0.2, 0.3, 0.36, 0.3], [0, 0, 1]), [['Border', 'The **inferomedial** border.']], { short: 'Gastrocnemius (medial head)', label: [-1.6, -5.6, 1.0] }),
    part('gl', 'Gastrocnemius (lateral head)', 'muscle', band([[1.45, 2.2, -0.8], [1.5, 0.2, -0.1], [1.05, -3.2, 0.5], [0.6, -8, 0.35]], [0.3, 0.46, 0.58, 0.52], [0.2, 0.28, 0.34, 0.28], [0, 0, 1]), [['Border', 'The **inferolateral** border (with plantaris).']], { short: 'Gastrocnemius (lateral head)', label: [1.6, -6.6, 1.0] }),
    part('sci', 'Sciatic nerve', 'nerve', tube([[0.0, 8.4, -0.35], [0.2, 6.6, -0.1], [0.3, 5.2, 0.1]], 0.2), [['What happens', 'Divides into the **tibial** and **common fibular** nerves, usually in the lower third of the thigh.']], { label: [0.2, 7.0, 0.4] }),
    part('tn', 'Tibial nerve', 'nerve', tube([[0.3, 5.2, 0.1], [0.3, 2, 0.22], [0.1, -1.6, 0.25], [-0.05, -4, -0.5], [-0.1, -8, -1.1]], 0.16), [['Depth', 'The **most superficial** of the three main contents.'], ['Course', 'Starts lateral to the vessels, then crosses superficial to them to their medial side.']], { label: [0.55, 1.4, 0.7] }),
    part('cfn', 'Common fibular nerve', 'nerve', tube([[0.3, 5.2, 0.1], [0.95, 3.4, 0.2], [1.85, 0.8, 0.1], [2.7, -1.5, -0.7], [3.08, -2.35, -1.5], [2.95, -2.85, -2.35]], 0.12), [['Course', 'Runs along the lateral edge of the fossa with biceps femoris, then winds round the **neck of the fibula**.'], ['Clinical', 'At the fibular neck it is just under the skin: the most commonly injured nerve of the lower limb → **foot drop**.']], { label: [2.9, 0.6, 0.3] }),
    part('pv', 'Popliteal vein', 'vein', tube([[-0.65, 5.4, -1.3], [-0.1, 2, -0.95], [0.0, -1, -0.3], [0.0, -3.4, -0.95]], 0.19), [['Depth', '**Between** the tibial nerve (superficial) and the popliteal artery (deep).']], { label: [-0.75, 3.6, -0.1] }),
    part('pa', 'Popliteal artery', 'artery', [tube([[-0.95, 5.4, -2.1], [-0.35, 3.2, -2.0], [-0.2, 1.4, -1.6], [-0.18, -1, -0.78], [-0.1, -3.0, -1.45]], 0.17), tube([[-0.1, -3.0, -1.45], [0.6, -3.5, -1.95], [1.55, -3.9, -3.0]], 0.11), tube([[-0.1, -3.0, -1.45], [-0.15, -5, -1.6], [-0.2, -8, -1.7]], 0.13)], [['Depth', 'The **deepest** structure, lying on the femur, and the most medial.'], ['Origin and end', 'Continuation of the femoral artery at the adductor hiatus. Ends as the **anterior and posterior tibial** arteries at the lower border of popliteus.'], ['Clinical', 'Because it is deep, the pulse is hard to feel: press with the knee flexed.']], { label: [-1.2, 4.6, -1.6] }),
    part('ssv', 'Small saphenous vein', 'vein', tube([[0.35, -8, 1.15], [0.25, -3, 1.2], [0.15, -0.6, 0.8], [0.02, 0.3, -0.2]], 0.1), [['Course', 'Runs up the back of the calf and ends in the popliteal vein.']], { label: [0.6, -6.4, 1.5] }),
    part('nodes', 'Popliteal lymph nodes', 'lymph', [ell([0.45, 0.9, -0.5], [0.2, 0.26, 0.2]), ell([-0.5, 0.2, -0.5], [0.18, 0.24, 0.18]), ell([0.4, -0.5, -0.55], [0.17, 0.22, 0.17])], [['What they drain', 'They lie along the vessels and drain the knee, the deep leg and the small saphenous territory, then send lymph to the deep inguinal nodes.']], { label: [0.95, 0.95, -0.3] }),
  ],
  steps: [
    { t: 'The floor', text: 'The back of the femur, the joint capsule and **popliteus**.', show: ['femur', 'tibia', 'fibula', 'pop'], hi: ['pop'] },
    { t: 'Upper borders', text: 'Lateral: **biceps femoris**. Medial: **semimembranosus** with **semitendinosus** on it.', show: ['femur', 'tibia', 'fibula', 'pop', 'bf', 'sm', 'st'], hi: ['bf', 'sm', 'st'] },
    { t: 'Lower borders', text: 'The medial and lateral heads of **gastrocnemius** close the diamond below.', show: ['femur', 'tibia', 'fibula', 'pop', 'bf', 'sm', 'st', 'gm', 'gl'], hi: ['gm', 'gl'] },
    { t: 'Superficial to deep', text: 'Turn to the side: the **tibial nerve** is nearest the skin, the **popliteal vein** is in the middle, the **popliteal artery** is deepest, on the bone.', show: ['femur', 'tibia', 'fibula', 'pop', 'sci', 'tn', 'pv', 'pa'], hi: ['tn', 'pv', 'pa'], view: [0, 1.3] },
    { t: 'The artery ends', text: 'At the lower border of popliteus the popliteal artery divides into the **anterior and posterior tibial** arteries.', show: ['femur', 'tibia', 'fibula', 'pop', 'pa'], hi: ['pa'], view: [-0.05, 0.4] },
    { t: 'The nerve at risk', text: 'The **common fibular nerve** follows biceps femoris and wraps round the **neck of the fibula**, just under the skin. A fracture or a tight cast there gives **foot drop**.', hi: ['cfn'], red: true, fade: true, view: [-0.05, 0.7] },
  ],
};

// =====================================================================================================
// 8. Lumbar disc and nerve roots. Lower lumbar spine from behind with the back of the arches removed:
// x = the patient's right (your right), y = up, z = towards you (posterior).
const YB = { L3: 6, L4: 3, L5: 0, S1: -3 };
const BODY = [[0, -1], [1.7, -1], [1.52, 0], [1.7, 1], [0, 1]];
const DISC = [[0, -0.34], [1.72, -0.34], [1.82, 0], [1.72, 0.34], [0, 0.34]];
// a root: down inside the sac, medial to the pedicle of its own vertebra, then out under that pedicle
const root = (yb, s, out = [[1.9, -1.25, -1.15], [3.2, -2.2, -1.6]]) => tube([[s * 0.28, yb + 2.7, -0.5], [s * 0.42, yb + 1.45, -0.5], [s * 0.52, yb + 0.3, -0.55], [s * 1.0, yb - 0.85, -0.75], ...out.map(([x, y, z]) => [s * x, yb + y, z])], 0.13);
const pedicles = (yb) => [1, -1].map((s) => tube([[s * 1.5, yb + 0.45, -1.3], [s * 1.5, yb + 0.45, 0.35]], 0.36, { seg: 3 }));
const spine = {
  id: 'lumbar-disc', title: 'Lumbar disc and nerve roots', region: 'Back', lec: '1.05', src: 'lecture 1.05 (Vertebral column: the low back), slides 4, 6, 11–13, 15–16, and lecture 1.03, slides 7, 9, 14 and 17',
  teaser: 'Why an L4/5 disc hits the L5 root: look into the canal and follow each root out.',
  side: 'Lower lumbar spine seen from behind, with the back of the vertebral arches cut off and see-through, so you can look into the canal. The patient\'s right is on your right. The natural curve of the spine is straightened.',
  intro: 'Each lumbar nerve leaves **below** the vertebra of its own number, hugging its pedicle. On the way there it crosses the back of the disc **one level higher**. That is where a herniated disc catches it.',
  hy: 'Herniation is usually **posterolateral**, where the posterior longitudinal ligament is weakest. A lumbar disc usually compresses the nerve passing to the level below: **L4/5 disc → L5 root**. Cord ends at **L2**; lumbar puncture at L3/4 or L4/5.',
  view: { x: -0.1, y: 0.35 }, views: [['Back', -0.1, 0.35], ['Right side', 0, 1.4], ['Front', 0, Math.PI], ['From above', 1.25, 0]],
  parts: [
    ...Object.entries(YB).map(([n, y]) => part(n, n === 'S1' ? 'Sacrum (S1)' : `${n} vertebra`, 'bone', [{ lathe: BODY, squash: [1.15, 0.85], at: [0, y, -2.4] }, ...pedicles(y)],
      n === 'S1' ? [['What you see', 'The top of the sacrum. The S1–S4 rami leave through their own sacral foramina.']] : [['What you see', 'A large kidney-shaped body with a pedicle on each side. The back of the arch (laminae and spinous process) is cut off and shown see-through.'], ['Rule', `The ${n} nerve leaves **below** the ${n} pedicle.`]], { short: n, label: [-2.6, y, -1.6] })),
    ...[['L3/4', 4.5], ['L4/5', 1.53], ['L5/S1', -1.6]].map(([n, y]) => part(`d${n}`, `${n} disc (anulus fibrosus)`, 'disc', { lathe: DISC, squash: [1.1, 0.82], at: [0, y, -2.4] }, [['Structure', 'The **anulus fibrosus** is the outer ring of fibrocartilage in layers. It surrounds the gel-like **nucleus pulposus**.'], ['Relation', 'The disc forms the front of the intervertebral foramen.']], { short: `${n} disc`, opacity: 0.6, label: [-2.5, y, -1.6], quiz: n === 'L4/5' })),
    part('np', 'Nucleus pulposus', 'other', [4.5, 1.53, -1.6].map((y) => ell([0, y, -2.35], [0.95, 0.22, 0.7])), [['What it is', 'The gelatinous centre of the disc (a remnant of the notochord).'], ['With age', 'It loses water, the disc thins and the anulus develops tears.']], { color: '#F3A6B5', label: false, tag: 'Disc centre' }),
    part('arch', 'Vertebral arches (laminae and spinous processes)', 'bone', [], [['What it is', 'The vertebral arch is two cylindrical **pedicles** and two flat **laminae**. Here the pedicles stay on the bodies and the rest of the arch is see-through.'], ['Vertebral foramen', 'Enclosed by the **body, pedicles and laminae**.'], ['Lumbar spinous process', 'Short and thick, projecting backward, for the back muscles.']], { opacity: 0.16, short: 'Arches', label: false, quiz: false }),
    part('all', 'Anterior longitudinal ligament', 'lig', band([[0, 7.4, -4.15], [0, 5.1, -4.2], [0, 3.0, -4.0], [0, 0.3, -3.98], [0, -1.6, -4.0], [0, -2.7, -3.4], [0, -4.4, -2.35]], 1.3, 0.07, [0, 0, 1]), [['Where', 'On the front of the bodies and discs.'], ['Strength', '**Wide and strong**; limits extension.']], { short: 'Anterior longitudinal lig.', label: [0, 7.7, -4.3] }),
    part('pll', 'Posterior longitudinal ligament', 'lig', band([[0, 7.4, -0.9], [0, 4.5, -0.82], [0, 3.0, -0.92], [0, 1.53, -0.8], [0, 0, -0.68], [0, -1.6, -0.8], [0, -2.6, -0.84]], 0.4, 0.06, [0, 0, 1]), [['Where', 'On the back of the bodies and discs, inside the vertebral canal.'], ['Strength', '**Narrow and weak**, so discs herniate backwards, usually to one side of it (posterolateral).'], ['Pain', 'Stretching it by a herniated disc gives acute low back pain.']], { short: 'Posterior longitudinal lig.', color: '#5E9DC0', label: [0, 7.8, -0.7] }),
    part('dura', 'Dural sac with the cauda equina', 'other', [band([[0, 8.2, -0.5], [0, 3.0, -0.5], [0, 0, -0.36], [0, -2.5, -0.45], [0, -3.3, 0.0], [0, -4.4, 0.75]], [0.5, 0.5, 0.5, 0.42, 0.3, 0.12], [0.28, 0.28, 0.28, 0.26, 0.2, 0.1], [0, 0, 1])], [['Contents', 'Below the end of the cord the sac holds only the **cauda equina**: the roots of the lowest spinal nerves hanging in CSF.'], ['Levels', 'The cord ends at **L2** in adults (L4 in newborns). The dura and arachnoid end at S2–S3.'], ['Clinical', 'A lumbar puncture at L3/4 or L4/5 does not hit the cord.']], { opacity: 0.26, color: '#DCE6F2', short: 'Dural sac', tag: 'Meninges', label: [0, 8.5, -0.2] }),
    ...[['L3', 6], ['L4', 3], ['L5', 0]].map(([n, y]) => part(`r${n}`, `${n} nerve roots`, 'nerve', n === 'L5' ? [1, -1].map((s) => root(y, s, [[1.9, -1.25, -1.2], [2.9, -1.72, -2.0]])) : [root(y, 1), root(y, -1)], [['Exit', `Leaves through the intervertebral foramen **below the ${n} vertebra**.`], ['On the way', n === 'L5' ? 'Crosses the back of the **L4/5 disc** before it reaches its foramen. A posterolateral L4/5 herniation compresses it.' : n === 'L4' ? 'Crosses the back of the L3/4 disc before it reaches its foramen.' : 'Leaves between L3 and L4.']], { short: n, label: [3.5, y - 2.0, -1.2] })),
    part('rS1', 'S1 nerve roots', 'nerve', [1, -1].map((s) => root(-3, s, [[1.7, -0.9, -0.25]])).map((t) => ({ ...t, pts: t.pts.map((p, i) => (i === 3 ? [p[0], -3.3, -0.1] : i === 2 ? [p[0] * 1.15, -2.6, -0.5] : p)) })), [['Exit', 'Leaves through the first sacral foramen.'], ['On the way', 'Crosses the back of the L5/S1 disc.']], { short: 'S1', label: [2.0, -4.1, -1.0] }),
    part('hnp', 'Herniated nucleus pulposus (L4/5, posterolateral)', 'other', ell([0.82, 1.53, -0.78], [0.52, 0.34, 0.4]), [['Where', 'At the back of the L4/5 disc, to one side of the posterior longitudinal ligament.'], ['What it presses on', 'The **L5 root**, the nerve passing to the level below.'], ['Result', 'Sciatica: low back pain radiating down the back of the thigh and leg.']], { color: '#EF6A6A', short: 'Herniation', tag: 'Lesion', label: [1.9, 1.5, 0.1] }),
  ],
  steps: [
    { t: 'Bodies and discs', text: 'Large kidney-shaped bodies joined by **discs**. Each disc has an outer ring, the **anulus fibrosus**, and a gel centre, the **nucleus pulposus**.', show: ['L3', 'L4', 'L5', 'S1', 'dL3/4', 'dL4/5', 'dL5/S1', 'np'], hi: ['dL3/4', 'dL4/5', 'dL5/S1', 'np'], view: [-0.1, 0.9] },
    { t: 'Two long ligaments', text: 'In front: the **anterior** longitudinal ligament, wide and strong. Behind, inside the canal: the **posterior** one, narrow and weak. Turn the model to compare their widths.', show: ['L3', 'L4', 'L5', 'S1', 'dL3/4', 'dL4/5', 'dL5/S1', 'all', 'pll'], hi: ['all', 'pll'], view: [-0.1, 0.35] },
    { t: 'The dural sac', text: 'The cord ends at **L2**. Below it the sac holds only the **cauda equina** in CSF, so a needle at L3/4 or L4/5 is safe.', show: ['L3', 'L4', 'L5', 'S1', 'dL3/4', 'dL4/5', 'dL5/S1', 'pll', 'dura'], hi: ['dura'] },
    { t: 'Each root leaves below its vertebra', text: 'Follow the **L4** roots: down inside the sac, round the L4 pedicle, and out **below L4**. Every lumbar nerve does the same.', show: ['L3', 'L4', 'L5', 'S1', 'dL3/4', 'dL4/5', 'dL5/S1', 'dura', 'rL3', 'rL4', 'rL5', 'rS1'], hi: ['rL4', 'L4'] },
    { t: 'Which root crosses which disc', text: 'Before it reaches its pedicle, the **L5** root crosses the back of the **L4/5 disc**, off the midline. The L4 root has already left above that disc.', show: ['L3', 'L4', 'L5', 'S1', 'dL3/4', 'dL4/5', 'dL5/S1', 'dura', 'rL3', 'rL4', 'rL5', 'rS1'], hi: ['rL5', 'dL4/5'] },
    { t: 'Posterolateral herniation', text: 'The nucleus breaks out beside the weak posterior longitudinal ligament. An **L4/5 disc** presses on the **L5 root**: sciatica.', show: ['L3', 'L4', 'L5', 'S1', 'dL3/4', 'dL4/5', 'dL5/S1', 'pll', 'rL3', 'rL4', 'rL5', 'rS1', 'hnp'], hi: ['hnp', 'rL5'], red: true },
  ],
};

// =====================================================================================================
// 9. Lumbar and sacral plexus, as a wiring diagram. x = from the spine (left) out to the limb (right), y = up,
// z = anterior divisions towards you, posterior divisions away from you.
const RY = { L1: 9, L2: 7.5, L3: 6, L4: 4.5, L5: 3, S1: 1.5, S2: 0, S3: -1.5, S4: -3 };
const X0 = -7; const XR = -4.6;
// a nerve: one feeder from each root to a meeting point, then the nerve itself
const nerve = (roots, meet, run, r = 0.13) => [...roots.map((n, i) => tube([[XR - 0.2 + i * 0.25, RY[n], 0], [(XR + meet[0]) / 2, (RY[n] + meet[1]) / 2 + (RY[n] > meet[1] ? 0.15 : -0.15), meet[2] * 0.6], meet], r * 0.72)), tube([meet, ...run], r)];
const plexus = {
  id: 'lumbosacral-plexus', title: 'Lumbar and sacral plexus', region: 'Lower limb', lec: '4.01', src: 'lecture 4.01 (Lower limb vessels and nerves), slides 31–32, lecture 2.06, slides 16–25 and 30–32, and lecture 2.07, slide 22',
  teaser: 'Every nerve of the lower limb traced back to its roots, L1 to S4. A wiring diagram in 3D.',
  side: 'A wiring diagram, not a picture of the pelvis: the spine is on your left, the limb on your right. Nerves from anterior divisions come towards you, nerves from posterior divisions go away from you.',
  intro: 'Ventral rami **L1–S4** supply the lower limb. The **lumbar plexus** (L1–L3 and part of L4) forms inside psoas major. The rest of L4 joins L5 as the **lumbosacral trunk**, which joins S1–S4 to make the **sacral plexus**, in front of piriformis.',
  hy: 'Lumbar plexus: **"I, I Get Lunch On Friday"** = Iliohypogastric, Ilioinguinal, Genitofemoral, Lateral cutaneous, Obturator, Femoral. **Obturator = anterior divisions, femoral = posterior divisions** of L2–L4. Root numbers: superior gluteal 4-5-1, inferior gluteal 5-1-2, posterior cutaneous 1-2-3, pudendal 2-3-4, sciatic L4–S3. Only the **superior gluteal** nerve leaves above piriformis.',
  view: { x: -0.12, y: 0.32 }, views: [['Front', -0.12, 0.32], ['From above', 1.2, 0], ['Side', 0, 1.3]],
  parts: [
    ...Object.entries(RY).map(([n, y]) => part(n, `${n} root`, 'nerve', tube([[X0, y, 0], [XR + 0.2, y, 0]], 0.2), [['What it is', `The ventral ramus of spinal nerve ${n}.`], ['Belongs to', ['L1', 'L2', 'L3'].includes(n) ? 'The lumbar plexus.' : n === 'L4' ? 'Both: part goes to the lumbar plexus, the rest joins L5 in the lumbosacral trunk.' : n === 'L5' ? 'The lumbosacral trunk (with part of L4), then the sacral plexus.' : 'The sacral plexus.']], { color: ROOT, short: n, label: [X0 - 0.5, y, 0], list: false })),
    part('ih', 'Iliohypogastric nerve', 'nerve', nerve(['L1'], [-2.5, 9.6, 0], [[2, 10.3, 0.2], [7, 10.6, 0.2]]), [['Roots', '**L1** (with T12).']], { color: NERVE_MIX, short: 'Iliohypogastric', label: [7.2, 10.7, 0.2] }),
    part('ii', 'Ilioinguinal nerve', 'nerve', nerve(['L1'], [-2.5, 9.0, 0], [[2, 9.25, 0.2], [7, 9.3, 0.2]]), [['Roots', '**L1**.']], { color: NERVE_MIX, short: 'Ilioinguinal', label: [7.2, 9.35, 0.2] }),
    part('gf', 'Genitofemoral nerve', 'nerve', nerve(['L1', 'L2'], [-2.2, 8.1, 0.9], [[2, 8.0, 1.2], [7, 7.9, 1.2]]), [['Roots', '**L1, L2**.']], { color: NERVE_ANT, short: 'Genitofemoral', label: [7.2, 7.95, 1.2] }),
    part('lc', 'Lateral cutaneous nerve of the thigh', 'nerve', nerve(['L2', 'L3'], [-2.0, 6.9, -0.9], [[2, 6.8, -1.2], [7, 6.7, -1.2]]), [['Roots', '**L2, L3** (posterior divisions).'], ['Type', 'Sensory.']], { color: NERVE_POST, short: 'Lateral cutaneous n. of thigh', label: [7.2, 6.75, -1.2] }),
    part('fem', 'Femoral nerve', 'nerve', nerve(['L2', 'L3', 'L4'], [-0.9, 5.7, -1.1], [[2.5, 5.5, -1.4], [7, 5.4, -1.4]], 0.24), [['Roots', '**Posterior divisions of L2–L4**. The largest branch of the lumbar plexus.'], ['Course', 'Between iliacus and psoas, under the inguinal ligament, into the femoral triangle lateral to the artery and outside the femoral sheath.'], ['Supplies', 'Quadriceps, sartorius and pectineus; cutaneous nerves of the thigh and the saphenous nerve.']], { color: NERVE_POST, short: 'Femoral', label: [7.2, 5.5, -1.4] }),
    part('obt', 'Obturator nerve', 'nerve', nerve(['L2', 'L3', 'L4'], [-0.9, 4.6, 1.1], [[2.5, 4.3, 1.4], [7, 4.2, 1.4]], 0.2), [['Roots', '**Anterior divisions of L2–L4**.'], ['Hint', 'Obturator = anterior (inside) divisions; femoral = posterior.']], { color: NERVE_ANT, short: 'Obturator', label: [7.2, 4.3, 1.4] }),
    part('lst', 'Lumbosacral trunk', 'nerve', nerve(['L4', 'L5'], [-2.6, 3.3, 0], [[-1.4, 2.4, 0], [-0.2, 1.3, 0]], 0.24), [['Roots', 'The rest of **L4 + L5**.'], ['Course', 'Crosses the ala of the sacrum to join S1–S3 (and part of S4).']], { color: NERVE_MIX, short: 'Lumbosacral trunk', label: [-2.9, 2.6, 0.4] }),
    part('sg', 'Superior gluteal nerve', 'nerve', [tube([[-1.9, 2.8, 0], [-0.6, 3.0, -0.7], [0.8, 3.0, -1.2]], 0.1), tube([[XR + 0.2, RY.S1, 0], [-1.6, 2.2, -0.6], [0.8, 3.0, -1.2]], 0.09), tube([[0.8, 3.0, -1.2], [3, 3.05, -1.5], [7, 3.05, -1.5]], 0.13)], [['Roots', '**L4, L5, S1** (posterior divisions): 4-5-1.'], ['Course', 'Leaves through the greater sciatic foramen **above piriformis**: the only nerve to do so.'], ['Supplies', 'Gluteus medius, gluteus minimus, tensor fasciae latae.'], ['Clinical', 'Injury (for example at hip replacement): the pelvis drops on the opposite side when standing on the affected leg, a positive **Trendelenburg sign**.']], { color: NERVE_POST, short: 'Superior gluteal', label: [7.2, 3.1, -1.5] }),
    part('piri', 'Piriformis', 'muscle', band([[2.2, 2.35, -0.3], [5, 2.35, -0.5], [7.6, 2.35, -0.6]], [1.5, 1.3, 0.7], [0.26, 0.24, 0.14], [0, 1, 0]), [['Landmark', 'The key landmark of the gluteal region: nerves and vessels are named by whether they leave **above** or **below** it.'], ['Relation', 'The sacral plexus lies in front of it.'], ['Clinical', 'Piriformis syndrome: the muscle compresses the sciatic nerve. In about 12% the common fibular part passes through or above it.']], { opacity: 0.45, label: [5, 2.5, 1.0] }),
    part('ig', 'Inferior gluteal nerve', 'nerve', [tube([[-1.2, 2.2, 0], [0, 1.9, -0.8], [1.2, 1.7, -1.2]], 0.09), tube([[XR + 0.2, RY.S1, 0], [-1.2, 1.5, -0.6], [1.2, 1.7, -1.2]], 0.09), tube([[XR + 0.2, RY.S2, 0], [-1.2, 0.7, -0.7], [1.2, 1.7, -1.2]], 0.09), tube([[1.2, 1.7, -1.2], [3, 1.65, -1.5], [7, 1.6, -1.5]], 0.13)], [['Roots', '**L5, S1, S2** (posterior divisions): 5-1-2.'], ['Course', 'Through the greater sciatic foramen **below piriformis**.'], ['Supplies', '**Gluteus maximus** only.']], { color: NERVE_POST, short: 'Inferior gluteal', label: [7.2, 1.65, -1.5] }),
    part('sci', 'Sciatic nerve', 'nerve', [tube([[-0.2, 1.3, 0], [0.8, 0.75, 0], [1.9, 0.5, 0]], 0.26), tube([[XR + 0.2, RY.S1, 0], [-1.6, 1.15, 0], [1.9, 0.5, 0]], 0.17), tube([[XR + 0.2, RY.S2, 0], [-1.6, 0.25, 0], [1.9, 0.5, 0]], 0.17), tube([[XR + 0.2, RY.S3, 0], [-1.6, -0.7, 0], [1.9, 0.5, 0]], 0.15), tube([[1.9, 0.5, 0], [4.5, 0.4, 0], [6.0, 0.4, 0]], 0.36)], [['Roots', '**L4–S3**. The largest nerve in the body.'], ['Course', 'Leaves through the greater sciatic foramen **below piriformis**, runs between the greater trochanter and the ischial tuberosity.'], ['Supplies', 'The posterior thigh muscles and all muscles of the leg and foot.'], ['Clinical', 'Injured by posterior hip dislocation, pelvic fractures and misplaced gluteal injections. Inject in the **upper outer quadrant**.']], { color: NERVE_MIX, short: 'Sciatic', label: [4.2, 0.95, 0.5] }),
    part('tib', 'Tibial nerve', 'nerve', tube([[6.0, 0.4, 0], [7.0, 0.7, 0.45], [8.2, 0.85, 0.6]], 0.24), [['What it is', 'The medial terminal branch of the sciatic nerve.'], ['Supplies', 'Semitendinosus, semimembranosus and the long head of biceps (tibial part of the sciatic), then the back of the leg and the sole.']], { color: NERVE_ANT, short: 'Tibial', label: [8.5, 0.95, 0.6] }),
    part('cf', 'Common fibular nerve', 'nerve', tube([[6.0, 0.4, 0], [7.0, 0.1, -0.45], [8.2, -0.1, -0.6]], 0.2), [['What it is', 'The lateral terminal branch of the sciatic nerve.'], ['Supplies', 'The short head of biceps, then the front and side of the leg.'], ['Clinical', 'Winds round the neck of the fibula: injury gives foot drop.']], { color: NERVE_POST, short: 'Common fibular', label: [8.5, -0.15, -0.6] }),
    part('pc', 'Posterior cutaneous nerve of the thigh', 'nerve', [...['S1', 'S2', 'S3'].map((n) => tube([[XR + 0.2, RY[n], 0], [-1.4, (RY[n] - 0.9) / 2 - 0.3, -0.5], [1.4, -0.9, -0.6]], 0.08)), tube([[1.4, -0.9, -0.6], [3.5, -0.95, -0.7], [7, -1.0, -0.7]], 0.12)], [['Roots', '**S1, S2, S3**: 1-2-3.'], ['Course', 'Through the greater sciatic foramen below piriformis.'], ['Type', 'Purely sensory: back of the thigh and popliteal fossa, lower buttock.']], { color: NERVE_MIX, short: 'Posterior cutaneous n. of thigh', label: [7.2, -0.95, -0.7] }),
    part('pud', 'Pudendal nerve', 'nerve', [...['S2', 'S3', 'S4'].map((n) => tube([[XR + 0.2, RY[n], 0], [-1.6, (RY[n] - 2.3) / 2 - 0.9, 0.5], [1.0, -2.3, 0.9]], 0.09)), tube([[1.0, -2.3, 0.9], [3.5, -2.4, 1.1], [7, -2.45, 1.1]], 0.14)], [['Roots', '**S2, S3, S4** (anterior divisions): 2-3-4.'], ['Course', 'Out through the **greater** sciatic foramen below piriformis, round the ischial spine, and in through the **lesser** sciatic foramen to the pudendal canal.'], ['Supplies', 'The external anal sphincter and the muscles and skin of the perineum.']], { color: NERVE_ANT, short: 'Pudendal', label: [7.2, -2.4, 1.1] }),
  ],
  steps: [
    { t: 'Nine roots', text: 'The ventral rami **L1 to S4**. L1–L3 and part of L4 make the lumbar plexus; the rest of L4 and L5–S4 make the sacral plexus.', show: Object.keys(RY), hi: [] },
    { t: 'From L1', text: '**Iliohypogastric** and **ilioinguinal** come from L1. **Genitofemoral** takes L1 and L2.', show: [...Object.keys(RY), 'ih', 'ii', 'gf'], hi: ['ih', 'ii', 'gf'] },
    { t: 'Femoral and obturator', text: 'Both come from **L2–L4**. The **posterior** divisions (away from you) make the **femoral** nerve; the **anterior** divisions (towards you) make the **obturator**. Turn the model to see the two layers. The lateral cutaneous nerve of the thigh is L2–L3, posterior.', show: [...Object.keys(RY), 'ih', 'ii', 'gf', 'lc', 'fem', 'obt'], hi: ['fem', 'obt', 'lc'], view: [0.75, 0.2] },
    { t: 'The lumbosacral trunk', text: 'The rest of **L4 joins L5** and goes down to the sacral plexus.', show: [...Object.keys(RY), 'fem', 'obt', 'lst'], hi: ['lst'], view: [-0.12, 0.32] },
    { t: 'The sciatic nerve', text: '**L4–S3** unite into the largest nerve in the body. It is two nerves in one coat: the **tibial** and the **common fibular**, which part in the lower thigh.', show: [...Object.keys(RY), 'lst', 'sci', 'tib', 'cf'], hi: ['sci', 'tib', 'cf'] },
    { t: 'Above and below piriformis', text: 'Only the **superior gluteal** nerve (4-5-1) leaves above piriformis. The **inferior gluteal** (5-1-2), the sciatic, the posterior cutaneous nerve and the pudendal all leave below it.', show: [...Object.keys(RY), 'lst', 'sci', 'tib', 'cf', 'sg', 'ig', 'piri'], hi: ['sg', 'ig', 'piri'] },
    { t: 'The rest of the sacral plexus', text: '**Posterior cutaneous nerve of the thigh** S1–S3 (1-2-3), sensory. **Pudendal** S2–S4 (2-3-4): out by the greater and in by the lesser sciatic foramen.', show: [...Object.keys(RY), 'lst', 'sci', 'tib', 'cf', 'sg', 'ig', 'piri', 'pc', 'pud'], hi: ['pc', 'pud'] },
    { t: 'Trendelenburg sign', text: 'Lose the **superior gluteal nerve** and gluteus medius and minimus cannot hold the pelvis level: it drops on the opposite side when the patient stands on the affected leg.', hi: ['sg'], red: true, fade: true },
    { t: 'Sciatic nerve injury', text: 'Posterior hip dislocation, a pelvic fracture or a badly placed injection. Complete division: weak hip extension and knee flexion and **no movement of the ankle and foot**.', hi: ['sci', 'tib', 'cf'], red: true, fade: true },
  ],
};

export const SCENES = [shoulder, cubital, carpal, snuff, femoral, plexus, knee, popliteal, spine];

// Real bones. Where a pack of BodyParts3D meshes exists (vendor/bones/<id>.bin, made by build/bones3d.py in the
// model's own coordinates), these parts are drawn from it; the simple shapes above are only the fallback.
export const ZPARTS = { 'knee-ligaments': ['mm', 'lm', 'acl', 'pcl', 'lcl'] }; // parts of a model that are Z-Anatomy meshes
const REAL = {
  'shoulder-spaces': { scap: 'scap', hum: 'hum' },
  'cubital-fossa': { hum: 'hum', radius: 'radius', ulna: 'ulna' },
  'carpal-tunnel': { trapm: 'trapm', scaph: 'scaph', floor: 'floor', ham: 'ham', pisi: 'pisi' },
  snuffbox: { radius: 'radius', scaph: 'scaph', trapm: 'trapm', mc1: 'mc1', rest: 'rest' },
  'femoral-triangle': { pelvis: 'pelvis', femur: 'femur' },
  // menisci, cruciates and the fibular collateral ligament are real models too: Z-Anatomy (CC BY-SA 4.0), fitted onto the scanned bones (build/labspec/knee_z.py)
  'knee-ligaments': { femur: 'femur', tibia: 'tibia', fibula: 'fibula', pat: 'pat', mm: 'mm', lm: 'lm', acl: 'acl', pcl: 'pcl', lcl: 'lcl' },
  'popliteal-fossa': { femur: 'femur', tibia: 'tibia', fibula: 'fibula' },
  'lumbar-disc': { L3: 'L3', L4: 'L4', L5: 'L5', S1: 'S1', arch: ['L3arch', 'L4arch', 'L5arch', 'S1arch'] },
};
// Where the real bones are not as straight as the drawing was, the soft parts are bent to follow them.
const WARP = {
  // the scanned elbow is a little flexed: above the joint the humerus comes forward and slightly outward
  'cubital-fossa': ([x, y, z]) => (y > 1.2 ? [x - 0.07 * (y - 1.2), y, z + 0.05 * (y - 1.2) ** 2] : [x, y, z]),
};
const round = (p) => p.map((v) => Math.round(v * 1000) / 1000);
for (const sc of SCENES) {
  const m = REAL[sc.id]; if (!m) continue; sc.bones = true; const w = WARP[sc.id];
  for (const p of sc.parts) {
    if (m[p.id]) { p.mesh = m[p.id]; continue; }
    if (!w) continue;
    const f = (q) => round(w(q));
    for (const s of p.shapes) { if (s.pts) s.pts = s.pts.map(f); if (s.poly) s.poly = s.poly.map(f); if (s.at) s.at = f(s.at); }
    if (Array.isArray(p.label)) p.label = f(p.label);
  }
}
