// Virtual dissection: the four limb regions. The meshes are real (BodyParts3D scan, packed by build/body3d.py);
// this file gives every mesh its name and its group, and INFO (body.info.js) adds what the lectures say about it.
// Rule: every text about a muscle comes from the lecture notes. Where a lecture gives nothing, nothing is shown.

const A = 'Arteries'; const Vn = 'Veins'; const B = 'Bones'; const L = 'Ligaments and fascia';

export const BODY = [
  {
    id: 'shoulder-arm', title: 'Shoulder and arm', region: 'Upper limb', lecs: ['5.02', '5.04'],
    teaser: 'Chest wall to elbow: the rotator cuff, deltoid, biceps and triceps on the real bones.',
    side: 'Right shoulder and arm, seen from the front. The chest is on your right.',
    view: { x: -0.05, y: 0.35, fit: 1.02 }, views: [['Front', -0.05, 0.2], ['Side', 0, 1.45], ['Back', -0.05, Math.PI - 0.2]],
    groups: [['pect', 'Front: trunk to limb'], ['back', 'Back: trunk to scapula'], ['cuff', 'Rotator cuff'], ['shoulder', 'Scapula to humerus'], ['arm-ant', 'Arm, anterior compartment'], ['arm-post', 'Arm, posterior compartment'], ['art', A], ['vein', Vn], ['bones', B]],
    names: {
      clavicle: 'Clavicle', scapula: 'Scapula', humerus: 'Humerus', radius: 'Radius', ulna: 'Ulna', ribs: 'Ribs and sternum', spine: 'Vertebral column (C7 to T12)',
      pecmaj: 'Pectoralis major', pecmin: 'Pectoralis minor', subclavius: 'Subclavius', serratus: 'Serratus anterior',
      trapezius: 'Trapezius', rhmaj: 'Rhomboid major', rhmin: 'Rhomboid minor', levscap: 'Levator scapulae',
      subscap: 'Subscapularis', supra: 'Supraspinatus', infra: 'Infraspinatus', tmin: 'Teres minor',
      deltoid: 'Deltoid', tmaj: 'Teres major', coraco: 'Coracobrachialis',
      bicepsL: 'Biceps brachii, long head', bicepsS: 'Biceps brachii, short head', brachialis: 'Brachialis',
      tricepsLong: 'Triceps brachii, long head', tricepsLat: 'Triceps brachii, lateral head', tricepsMed: 'Triceps brachii, medial head', anconeus: 'Anconeus',
      ctx: 'Forearm muscles (cut)',
      'a.subclavian': 'Subclavian artery', 'a.axillary': 'Axillary artery', 'a.brachial': 'Brachial artery', 'a.profunda': 'Deep brachial artery (profunda brachii)',
      'a.pch': 'Posterior circumflex humeral artery', 'a.ach': 'Anterior circumflex humeral artery', 'a.subscap': 'Subscapular artery', 'a.cscap': 'Circumflex scapular artery',
      'a.thdorsal': 'Thoracodorsal artery', 'a.thacr': 'Thoraco-acromial artery', 'a.latthor': 'Lateral thoracic artery', 'a.suprascap': 'Suprascapular artery', 'a.dscap': 'Dorsal scapular artery',
      'a.suc': 'Superior ulnar collateral artery', 'a.iuc': 'Inferior ulnar collateral artery', 'a.fore': 'Arteries of the forearm (cut)',
      'v.axillary': 'Axillary vein', 'v.cephalic': 'Cephalic vein', 'v.basilic': 'Basilic vein', 'v.brachial': 'Brachial vein', 'v.cubital': 'Median cubital vein', 'v.other': 'Other veins',
    },
  },
  {
    id: 'forearm-hand', title: 'Forearm and hand', region: 'Upper limb', lecs: ['6.01', '6.03'],
    teaser: 'Flexors and extensors layer by layer, down to the small muscles of the hand.',
    side: 'Right forearm and hand, seen from the front (palm side). The thumb is on your left.',
    view: { x: -0.05, y: 0.25, fit: 1.02 }, views: [['Front (palm)', -0.05, 0.1], ['Thumb side', 0, 1.45], ['Back', -0.05, Math.PI]],
    groups: [['fa-ant-s', 'Forearm front: superficial'], ['fa-ant-i', 'Forearm front: intermediate'], ['fa-ant-d', 'Forearm front: deep'], ['fa-post-s', 'Forearm back: superficial'], ['fa-post-d', 'Forearm back: deep'], ['thenar', 'Thenar muscles'], ['hypo', 'Hypothenar muscles'], ['hand-deep', 'Hand: adductor, lumbricals, interossei'], ['lig', L], ['art', A], ['vein', Vn], ['bones', B]],
    names: {
      humerus: 'Humerus', radius: 'Radius', ulna: 'Ulna', scaphoid: 'Scaphoid', lunate: 'Lunate', triquetrum: 'Triquetrum', pisiform: 'Pisiform', trapezium: 'Trapezium', trapezoid: 'Trapezoid', capitate: 'Capitate', hamate: 'Hamate', metacarpals: 'Metacarpals', phalanges: 'Phalanges',
      pt: 'Pronator teres', fcr: 'Flexor carpi radialis', pl: 'Palmaris longus', fcu: 'Flexor carpi ulnaris', fds: 'Flexor digitorum superficialis', fdp: 'Flexor digitorum profundus', fpl: 'Flexor pollicis longus', pq: 'Pronator quadratus',
      brd: 'Brachioradialis', ecrl: 'Extensor carpi radialis longus', ecrb: 'Extensor carpi radialis brevis', ed: 'Extensor digitorum', edm: 'Extensor digiti minimi', ecu: 'Extensor carpi ulnaris', anconeus: 'Anconeus',
      supinator: 'Supinator', apl: 'Abductor pollicis longus', epb: 'Extensor pollicis brevis', epl: 'Extensor pollicis longus', ei: 'Extensor indicis',
      apb: 'Abductor pollicis brevis', fpb: 'Flexor pollicis brevis', op: 'Opponens pollicis', adp: 'Adductor pollicis',
      adm: 'Abductor digiti minimi', fdm: 'Flexor digiti minimi brevis', odm: 'Opponens digiti minimi', lumbricals: 'Lumbricals', pint: 'Palmar interossei', dint: 'Dorsal interossei',
      ctx: 'Arm muscles (cut)', retinaculum: 'Flexor retinaculum', iom: 'Interosseous membrane',
      'a.brachial': 'Brachial artery', 'a.radial': 'Radial artery', 'a.ulnar': 'Ulnar artery', 'a.cio': 'Common interosseous artery', 'a.aio': 'Anterior interosseous artery', 'a.recurrent': 'Arteries around the elbow',
      'a.sarch': 'Superficial palmar arch', 'a.darch': 'Deep palmar arch', 'a.princeps': 'Princeps pollicis artery', 'a.radind': 'Radialis indicis artery', 'a.digital': 'Palmar digital and metacarpal arteries', 'a.dcarpal': 'Dorsal carpal branches',
      'v.cephalic': 'Cephalic vein', 'v.basilic': 'Basilic vein', 'v.cubital': 'Median cubital vein', 'v.antebrachial': 'Median vein of the forearm', 'v.deep': 'Deep veins (radial, ulnar, brachial)', 'v.hand': 'Veins of the hand',
    },
  },
  {
    id: 'hip-thigh', title: 'Hip and thigh', region: 'Lower limb', lecs: ['2.06', '2.07'],
    teaser: 'Gluteal muscles, the short rotators, quadriceps, adductors and hamstrings.',
    side: 'Right hip and thigh, seen from the front. The midline of the body is on your right.',
    view: { x: -0.05, y: 0.3, fit: 1.02 }, views: [['Front', -0.05, 0.15], ['Side', 0, 1.45], ['Back', -0.05, Math.PI - 0.15], ['Inner side', 0, -1.45]],
    groups: [['glut', 'Gluteal region'], ['rot', 'Short lateral rotators'], ['th-ant', 'Thigh, anterior compartment'], ['th-med', 'Thigh, medial compartment'], ['th-post', 'Thigh, posterior compartment (hamstrings)'], ['lig', L], ['art', A], ['vein', Vn], ['bones', B]],
    names: {
      hip: 'Hip bone', sacrum: 'Sacrum and coccyx', femur: 'Femur', patella: 'Patella', tibia: 'Tibia', fibula: 'Fibula',
      gmax: 'Gluteus maximus', gmed: 'Gluteus medius', gmin: 'Gluteus minimus', tfl: 'Tensor fasciae latae',
      piriformis: 'Piriformis', gemsup: 'Gemellus superior', obtint: 'Obturator internus', geminf: 'Gemellus inferior', quadfem: 'Quadratus femoris', obtext: 'Obturator externus',
      psoas: 'Psoas major', iliacus: 'Iliacus', pectineus: 'Pectineus', sartorius: 'Sartorius', rectus: 'Rectus femoris', vlat: 'Vastus lateralis', vmed: 'Vastus medialis', vint: 'Vastus intermedius',
      gracilis: 'Gracilis', addlong: 'Adductor longus', addbrev: 'Adductor brevis', addmag: 'Adductor magnus',
      semit: 'Semitendinosus', semim: 'Semimembranosus', bfl: 'Biceps femoris, long head', bfs: 'Biceps femoris, short head',
      ctx: 'Leg muscles (cut)', itt: 'Iliotibial tract',
      'a.iliac': 'Common and external iliac arteries', 'a.femoral': 'Femoral artery', 'a.lcf': 'Lateral circumflex femoral artery', 'a.popliteal': 'Popliteal artery', 'a.genicular': 'Genicular arteries',
      'v.iliac': 'Common and external iliac veins', 'v.femoral': 'Femoral vein', 'v.deepfem': 'Deep femoral and circumflex veins', 'v.gsv': 'Great saphenous vein', 'v.popliteal': 'Popliteal vein', 'v.ssv': 'Small saphenous vein',
    },
  },
  {
    id: 'leg-foot', title: 'Leg and foot', region: 'Lower limb', lecs: ['3.01', '3.05'],
    teaser: 'The three compartments of the leg and the muscles of the sole.',
    side: 'Right leg and foot, seen from the front. The big toe side is on your right.',
    view: { x: -0.05, y: 0.35, fit: 1.02 }, views: [['Front', -0.05, 0.15], ['Outer side', 0, 1.45], ['Back', -0.05, Math.PI - 0.15], ['Sole', -1.35, 0]],
    groups: [['leg-ant', 'Leg, anterior compartment'], ['leg-lat', 'Leg, lateral compartment'], ['leg-post-s', 'Leg, posterior: superficial'], ['leg-post-d', 'Leg, posterior: deep'], ['foot-dorsum', 'Dorsum of the foot'], ['sole', 'Sole of the foot'], ['lig', L], ['art', A], ['vein', Vn], ['bones', B]],
    names: {
      femur: 'Femur', patella: 'Patella', tibia: 'Tibia', fibula: 'Fibula', calcaneus: 'Calcaneus', talus: 'Talus', navicular: 'Navicular', cuboid: 'Cuboid', cuneiforms: 'Cuneiforms', metatarsals: 'Metatarsals', phalanges: 'Phalanges',
      ta: 'Tibialis anterior', ehl: 'Extensor hallucis longus', edl: 'Extensor digitorum longus', ft: 'Fibularis tertius', fl: 'Fibularis longus', fb: 'Fibularis brevis',
      gastro: 'Gastrocnemius', soleus: 'Soleus', plantaris: 'Plantaris', popliteus: 'Popliteus', fdl: 'Flexor digitorum longus', fhl: 'Flexor hallucis longus', tp: 'Tibialis posterior',
      ehb: 'Extensor hallucis brevis', abh: 'Abductor hallucis', fdb: 'Flexor digitorum brevis', adm: 'Abductor digiti minimi', qp: 'Quadratus plantae (flexor accessorius)', lumbricals: 'Lumbricals', fhb: 'Flexor hallucis brevis', adh: 'Adductor hallucis', fdm: 'Flexor digiti minimi brevis', pint: 'Plantar interossei',
      ctx: 'Thigh muscles (cut)', tendo: 'Calcaneal (Achilles) tendon', lpl: 'Long plantar ligament', iom: 'Interosseous membrane',
      'a.popliteal': 'Popliteal artery', 'a.at': 'Anterior tibial artery', 'a.pt': 'Posterior tibial artery', 'a.dp': 'Dorsalis pedis artery and its branches', 'a.plantar': 'Plantar arteries and plantar arch', 'a.genicular': 'Genicular arteries',
      'v.popliteal': 'Popliteal vein', 'v.gsv': 'Great saphenous vein', 'v.ssv': 'Small saphenous vein', 'v.deep': 'Deep veins of the leg', 'v.arch': 'Venous arches of the foot',
    },
  },
];
