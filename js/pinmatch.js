// Marks a typed name of a pinned structure (OSPE pin drill, mock OSPE). On top of keymatch.js it knows the usual short
// forms (FCR, ASIS, n., a., lig.), the other names of a structure, and that "deep", "lateral", "brevis" ... change the answer.
import { matchKey, vocabOf } from './keymatch.js';

const LONG = {
  fcr: 'flexor carpi radialis', fcu: 'flexor carpi ulnaris', fds: 'flexor digitorum superficialis', fdp: 'flexor digitorum profundus', fpl: 'flexor pollicis longus', fpb: 'flexor pollicis brevis',
  ecrl: 'extensor carpi radialis longus', ecrb: 'extensor carpi radialis brevis', ecu: 'extensor carpi ulnaris', edc: 'extensor digitorum', edm: 'extensor digiti minimi', eip: 'extensor indicis', epl: 'extensor pollicis longus', epb: 'extensor pollicis brevis',
  apl: 'abductor pollicis longus', apb: 'abductor pollicis brevis', adm: 'abductor digiti minimi', fdm: 'flexor digiti minimi brevis', odm: 'opponens digiti minimi', scm: 'sternocleidomastoid', pt: 'pronator teres', pq: 'pronator quadratus', pl: 'palmaris longus',
  edl: 'extensor digitorum longus', edb: 'extensor digitorum brevis', ehl: 'extensor hallucis longus', ehb: 'extensor hallucis brevis', fdl: 'flexor digitorum longus', fdb: 'flexor digitorum brevis', fhl: 'flexor hallucis longus', fhb: 'flexor hallucis brevis', tfl: 'tensor fasciae latae', itb: 'iliotibial tract',
  acl: 'anterior cruciate ligament', pcl: 'posterior cruciate ligament', mcl: 'medial collateral ligament', lcl: 'lateral collateral ligament', ucl: 'ulnar collateral ligament', rcl: 'radial collateral ligament',
  asis: 'anterior superior iliac spine', aiis: 'anterior inferior iliac spine', psis: 'posterior superior iliac spine', piis: 'posterior inferior iliac spine', gsv: 'great saphenous vein', ssv: 'small saphenous vein', drg: 'dorsal root ganglion',
  lig: 'ligament', ligt: 'ligament', med: 'medial', ant: 'anterior', post: 'posterior', inf: 'inferior', sup: 'superior', br: 'branch', tib: 'tibialis', annular: 'anular', annulus: 'anulus', fascia: 'fasciae', musc: '', bone: '', cut: '', opened: '', reflected: '',
  'it': 'iliotibial', band: 'band', gemelli: 'gemellus', profundus: 'profundus', greater: 'greater', tendons: 'tendon', ligaments: 'ligament',
};
/** "FCR", "ulnar n.", "sup. gluteal a" -> full words, the same way on the typed answer and on the name */
export function expand(s) {
  return String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, '')
    .replace(/\bper(oneal|oneus)\b/g, (_, x) => 'fibular' + (x === 'oneus' ? 'is' : '')).replace(/\bn\b\.?/g, ' nerve ').replace(/\ba\b\.(?=\s|$)|\ba\b\.?\s*$/g, ' artery ').replace(/\bv\b\.?/g, ' vein ').replace(/\bm\b\.?/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ').trim().split(' ').map((w) => (w in LONG ? LONG[w] : w)).join(' ').replace(/\s+/g, ' ').trim();
}
// typed on top of a right name, these say another structure or another part of it
const TELL = new Set('superior inferior anterior posterior medial lateral deep superficial long short head branch major minor minimus medius maximus longus brevis profundus superficialis upper lower middle left right greater lesser proximal distal external internal nerve artery vein ligament fossa process groove neck shaft surgical tuberosity facet femoris brachii surface'.split(' '));
const core = (n) => n.replace(/\([^)]*\)/g, ' ').replace(/,\s*(cut|opened|reflected|lower part)\b.*$/i, '').replace(/^tendons? of (the )?/i, '').replace(/\btendons?$/i, '').trim();

let vocab = null; let real = new Set();
/** Teach the checker every real name on the photos, so that one real name is never taken for a misspelt other one. */
export function setNames(names) { vocab = vocabOf(names.map(expand)); real = new Set(names.flatMap((n) => [expand(n), expand(core(n))])); }

/** -> 'full' | 'part' | 'none' | 'empty'. names = [the name, other accepted names...] */
export function judge(typed, names) {
  const t = expand(typed); if (!t) return 'empty';
  const all = [...new Set(names.flatMap((n) => [expand(n), expand(n.replace(/\([^)]*\)/g, ' ')), expand(core(n))]).filter(Boolean))];
  if (all.includes(t)) return 'full';
  if (real.has(t)) return all.some((n) => n.startsWith(t + ' ') || n.endsWith(' ' + t)) ? 'part' : 'none'; // the exact name of something else
  const known = new Set(all.flatMap((n) => n.split(' '))); let best = 'none';
  for (const n of all) {
    const r = matchKey(t, n, vocab || undefined);
    if (r === 'full') { const extra = t.split(' ').filter((w) => TELL.has(w) && !known.has(w)); if (!extra.length) return 'full'; best = 'part'; }
    else if (best === 'none' && (r === 'part' || t.split(' ').every((w) => w.length > 3 && !TELL.has(w) && n.split(' ').includes(w)))) best = 'part';
  }
  return best;
}
export const namesOf = (p) => [p.n, ...(p.a || [])];
