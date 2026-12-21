// Compares a typed OSPE answer with the key, to pre-mark the easy ones. It only suggests: the student has the last word.
// 'full' = every word of the key is there, 'part' = at least half, 'none' = something else, 'empty' = nothing typed.
const STOP = new Set('the a an of and in on at to by is are it its this that with for from muscle muscles structure named called part'.split(' '));
const SAME = { peroneal: 'fibular', peroneus: 'fibularis', oa: 'osteoarthritis', ra: 'rheumatoid', scc: 'squamous', tb: 'tuberculosis', arteries: 'artery', veins: 'vein', nerves: 'nerve', haemorrhage: 'hemorrhage', anaesthesia: 'anesthesia', ischaemia: 'ischemia', haematoma: 'hematoma', tumour: 'tumor' };
// one letter apart, but a different thing: never treated as a spelling slip
const CONFUSE = 'abductor adductor abduction adduction abducts adducts osteoblast osteoclast osteoblasts osteoclasts medial median radial facial tibial ulnar palmar plantar flexor flexion extensor extension supination pronation superior inferior anterior posterior lateral minor major minimus medius maximus brevis longus increase decrease increases decreases hypertonic hypotonic isometric isotonic'.split(' ');

const words = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' ')
  .filter((w) => w && !STOP.has(w)).map((w) => SAME[w] || w);

function near(a, b, max) { // edit distance, given up once it is past max
  if (Math.abs(a.length - b.length) > max) return false;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i]; let low = i;
    for (let j = 1; j <= b.length; j++) { next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); low = Math.min(low, next[j]); }
    if (low > max) return false;
    row = next;
  }
  return row[b.length] <= max;
}

/** The letter of a multiple-choice key ("C — Extension", "C. Extension", "C"). */
export const keyLetter = (a) => (/^([A-H])(?:\s*[—–.:-]|$)/.exec(String(a || '').trim()) || [])[1] || null;

/** Words used in the keys of a set of stations, so that a real term is never taken for a misspelt one. */
export const vocabOf = (keys) => new Set([...CONFUSE, ...keys.flatMap(words)]);

export function matchKey(typed, key, vocab = new Set(CONFUSE), { cap = false } = {}) {
  const t = words(typed); if (!t.length) return 'empty';
  const flat = String(key || ''); const main = flat.replace(/\([^)]*\)/g, ' ');
  const alts = main.split(/\s+or\s+|\s*\/\s*/i);
  if (cap && /[:(,–—]/.test(flat)) alts.push(flat.split(/[:(,–—]/)[0]); // a picture's caption: its name comes first
  for (const m of flat.matchAll(/\(([^)]*)\)/g)) if (/^[A-Z]{2,6}$/.test(m[1].trim())) alts.push(m[1]);
  const hit = (k) => t.some((w) => w === k || (w.length > 4 && k.length > 4 && (w + 's' === k || k + 's' === w)) || (k.length > 4 && !vocab.has(w) && near(w, k, k.length > 7 ? 2 : 1)));
  let best = 0;
  for (const alt of alts) { const k = [...new Set(words(alt))]; if (k.length) best = Math.max(best, Math.min(k.filter(hit).length / k.length, t.length > k.length * 2 + 1 ? 0.5 : 1)); } // a list of guesses is not an answer
  return best === 1 ? 'full' : best >= 0.5 ? 'part' : 'none';
}
