// Finds a structure on the lab models in 3D (#/models) from other pages: a muscle or nerve by name, the models of a lab,
// the parts a lecture talks about. Pages put <span data-m3d="name"></span> where a link may go and call link3D(root).
import * as D from '../data.js';
import { INFO } from './body.info.js';

let IDX = null;
/** the OSPE questions of a specimen, the same question from several batches kept once (its other sources in `more`) */
export const uniqQs = (s) => { const seen = new Map(); for (const q of s.qs || []) { const k = q.q + '|' + q.a + '|' + q.p.join(); if (seen.has(k)) seen.get(k).more.push(q); else seen.set(k, { ...q, more: [] }); } return [...seen.values()]; };
const norm = (x) => String(x || '').toLowerCase().replace(/\(.*?\)/g, ' ').replace(/[^a-z0-9]+/g, ' ')
  .replace(/\b(muscle|muscles|the|of|m|n|a|v|cut|nerve|artery|vein)\b/g, ' ').replace(/\s+/g, ' ').trim();
/** every part of every specimen by its name (and by the lab-photo labels that name it), the specimen that labels it most first */
export async function specIndex() {
  if (IDX) return IDX;
  const d = await D.data('spec').catch(() => null); const specs = d?.specs || [];
  const byName = new Map(); const byLec = new Map();
  const add = (key, hit) => { if (!key) return; if (!byName.has(key)) byName.set(key, []); const L = byName.get(key); const o = L.find((x) => x.s === hit.s && x.pid === hit.pid); if (o) o.n += hit.n; else L.push(hit); };
  for (const s of specs) {
    const pins = new Map(); for (const pl of s.plates) for (const q of pl.pins) for (const id of new Set(q[4])) pins.set(id, (pins.get(id) || 0) + 1);
    for (const [pid, p] of Object.entries(s.parts)) {
      add(norm(p.n), { s, pid, n: pins.get(pid) || 0 });
      const [r, id] = String(p.i || '').split('/'); const f = INFO[r]?.[id];
      if (f?.lec) { if (!byLec.has(f.lec)) byLec.set(f.lec, new Map()); const m = byLec.get(f.lec); const o = m.get(pid); if (!o || (pins.get(pid) || 0) > o.n) m.set(pid, { s, pid, name: p.n, n: pins.get(pid) || 0 }); }
    }
    for (const pl of s.plates) for (const q of pl.pins) if (q[4].length === 1 && s.parts[q[4][0]] && s.parts[q[4][0]].k !== 'bone') add(norm(q[0]), { s, pid: q[4][0], n: 1 });
  }
  for (const L of byName.values()) L.sort((a, b) => b.n - a.n);
  IDX = { specs, byName, byLec };
  return IDX;
}
/** the best place to see a structure in 3D: { href, code } or null */
export async function find3D(name) {
  const { byName } = await specIndex(); const k = norm(name); if (!k) return null;
  let L = byName.get(k);
  if (!L) for (const [key, v] of byName) if (key.length > 5 && (key.startsWith(k + ' ') || k.startsWith(key + ' '))) { L = v; break; }
  const h = L?.[0]; return h ? { href: `#/models/${h.s.id}/part/${encodeURIComponent(h.pid)}`, code: h.s.code, title: h.s.title } : null;
}
/** the models used in a lab */
export async function modelsOfLab(n) { const { specs } = await specIndex(); return specs.filter((s) => s.lab.includes(+n)); }
/** the parts a lecture talks about that the lab models have: [{ href, name, code }] */
export async function partsOfLecture(code) {
  const { byLec } = await specIndex(); const m = byLec.get(code); if (!m) return [];
  return [...m.values()].sort((a, b) => b.n - a.n).map((h) => ({ href: `#/models/${h.s.id}/part/${encodeURIComponent(h.pid)}`, name: h.name, code: h.s.code }));
}
/** fill every [data-m3d] under root with a link to the structure on the lab models, or leave it empty */
export async function link3D(root) {
  const spots = [...root.querySelectorAll('[data-m3d]:not([data-done])')]; if (!spots.length) return;
  for (const sp of spots) {
    sp.dataset.done = '1'; const f = await find3D(sp.dataset.m3d).catch(() => null); if (!f || !sp.isConnected) continue;
    const a = document.createElement('a'); a.className = sp.dataset.cls || 'btn sm'; a.href = f.href; a.title = `${f.code} · ${f.title}`;
    a.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21 16-9 5-9-5V8l9-5 9 5z"/><path d="m3 8 9 5 9-5M12 13v8"/></svg>';
    a.append(` ${sp.dataset.label || 'On the lab model'} ${f.code}`); sp.replaceChildren(a);
  }
}
/** an OSPE station (lab + source) on the lab models: [{ href, code, title }] for each specimen that holds its structures */
export async function ospeLinks(lab, src) {
  const { specs } = await specIndex(); const out = [];
  for (const s of specs) { const qs = uniqQs(s); const i = qs.findIndex((q) => [q, ...q.more].some((x) => x.lab === lab && x.src === src)); if (i >= 0) out.push({ href: `#/models/${s.id}/ospe/${i + 1}`, code: s.code, title: s.title }); }
  return out;
}
