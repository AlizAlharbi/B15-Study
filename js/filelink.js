// Real addresses for the study files, so a file keeps its own name wherever it is opened or saved.
// A decrypted file only has a random blob address, and a PDF opened from one is saved under that random code
// ("3f9c1e2a-….pdf"). Here "Open" goes to  f/<file id>/<the file's name>  instead. Nothing lives at that address on
// the server: the service worker (sw.js) asks an open, logged-in B15 tab for the file and passes it on with its name.
import * as D from './data.js';
import { fetchPlain } from './crypto.js';

const isPdf = (f) => /pdf/i.test(f.mime || '') || /\.pdf$/i.test(f.name);
/** The name a file is saved under: a lecture file by its lecture ("6.01 Anatomy of the Forearm (margins).pdf"), any other by its own name. */
export function saveName(f) {
  const ext = (f.name.match(/\.[a-z0-9]{2,5}$/i) || ['.pdf'])[0];
  const base = f.note && (f.lec || /^(EBM|CDT|PPD)\b/.test(f.note))
    ? `${f.note.replace(' · ', ' - ')}${f.order?.startsWith('10') ? ' (margins)' : f.lec ? ' (slides)' : ''}`
    : f.name.slice(0, f.name.length - (f.name.endsWith(ext) ? ext.length : 0));
  const clean = base.replace(/[–—]/g, '-').replace(/:\s*/g, ' - ').replace(/[\\/*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').replace(/[ .]+$/, '').trim();
  return (clean || 'B15 file').slice(0, 140).trim() + ext.toLowerCase();
}

/** An installed app on iPhone / iPad: no tabs there, and its "download" drops the name, so files go through the share sheet. */
export const iosApp = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  ? navigator.standalone === true || matchMedia('(display-mode: standalone)').matches : false;

// The service worker asks here for a file; any tab that is logged in can answer.
navigator.serviceWorker?.addEventListener('message', async (e) => {
  if (e.data?.t !== 'b15-file') return; const port = e.ports[0]; if (!port) return;
  try {
    const f = D.files().find((x) => x.id === e.data.id); if (!f) return port.postMessage(null);
    port.postMessage({ taken: true });
    port.postMessage({ blob: new Blob([await fetchPlain(f.id, { gz: f.gz })], { type: f.mime || 'application/octet-stream' }), name: saveName(f) });
  } catch { port.postMessage(null); }
});
let ready = null;
/** Is the service worker running, and new enough to serve f/…? Asked once it says yes; a "no" is asked again. */
function canServe() {
  ready ||= new Promise((ok) => {
    const sw = navigator.serviceWorker?.controller; if (!sw) return ok(false);
    const ch = new MessageChannel(); const t = setTimeout(() => ok(false), 1200);
    ch.port1.onmessage = () => { clearTimeout(t); ok(true); }; sw.postMessage({ t: 'b15-ping' }, [ch.port2]);
  }).then((v) => { if (!v) ready = null; return v; });
  return ready;
}
/** The address to open a file at, with its real name; the blob address when the service worker is not there. */
export async function openURL(f, blobUrl) {
  if (!(await canServe())) return blobUrl;
  return new URL(`f/${f.id}/${encodeURIComponent(saveName(f))}`, document.baseURI).href;
}
/** The file itself, named, ready for the share sheet; null when this device cannot share files. Made before the tap: iOS only opens the sheet straight from one. */
export async function shareable(f) {
  const file = new File([await fetchPlain(f.id, { gz: f.gz })], saveName(f), { type: f.mime || 'application/pdf' });
  return navigator.canShare?.({ files: [file] }) ? file : null;
}
export { isPdf };
