// Prayer times in the top bar (Jeddah, Umm al-Qura method, in Arabic). Wide screens show the five times in a quiet row
// with the next one marked; narrow screens show only the next prayer, and a tap opens the full list.
import * as store from './store.js';
import { html, mount } from './ui.js';
import { prayerTimes, nowAt, clock, NAMES, ORDER, JEDDAH } from './prayer.js';

/** The day's five prayers with which one is next. After Isha the list moves on to tomorrow. */
export function prayerState(at = new Date(), place = JEDDAH) {
  const n = nowAt(place, at);
  let t = prayerTimes(n.y, n.m, n.d, place); let tomorrow = false;
  if (n.min >= t.isha) { const x = nowAt(place, new Date(at.getTime() + 86400000)); t = prayerTimes(x.y, x.m, x.d, place); tomorrow = true; }
  const next = tomorrow ? 'fajr' : ORDER.find((k) => t[k] > n.min);
  return { tomorrow, next, list: ORDER.map((k) => ({ k, name: NAMES[k], at: clock(t[k]), min: t[k], past: !tomorrow && t[k] <= n.min, next: k === next })) };
}

export function mountPrayer(el) {
  let sig = '';
  const draw = () => {
    if (!el.isConnected) return clearInterval(timer);
    if (store.settings().prayer === false) { sig = ''; el.hidden = true; el.replaceChildren(); return; }
    const s = prayerState(); const nx = s.list.find((p) => p.next);
    const now = `${s.tomorrow}|${nx.k}|${s.list.map((p) => p.at).join()}`;
    if (now === sig) return;
    const open = el.querySelector('.pray-btn')?.getAttribute('aria-expanded') === 'true';
    sig = now; el.hidden = false;
    mount(el, html`<button class="pray-btn" type="button" aria-expanded="${String(open)}" aria-controls="praylist" aria-label="مواقيت الصلاة في جدة، الصلاة القادمة ${nx.name} ${nx.at}"><span>${nx.name}</span><b>${nx.at}</b></button>
      <div class="pray-pop" id="praylist"><p class="pray-h">مواقيت الصلاة · ${JEDDAH.name}${s.tomorrow ? ' · غدًا' : ''}</p>
      <ul>${s.list.map((p) => html`<li class="${p.next ? 'next' : p.past ? 'past' : ''}" ${p.next ? html`aria-current="true"` : ''}><span>${p.name}</span><b>${p.at}</b></li>`)}</ul></div>`);
    el.classList.toggle('open', open);
  };
  const close = () => { el.classList.remove('open'); el.querySelector('.pray-btn')?.setAttribute('aria-expanded', 'false'); };
  el.addEventListener('click', (e) => {
    if (!e.target.closest('.pray-btn')) return;
    const o = !el.classList.contains('open'); el.classList.toggle('open', o); e.target.closest('.pray-btn').setAttribute('aria-expanded', String(o));
  });
  document.addEventListener('click', (e) => { if (el.classList.contains('open') && !el.contains(e.target)) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && el.classList.contains('open')) { close(); el.querySelector('.pray-btn')?.focus(); } });
  window.addEventListener('hashchange', close);
  window.addEventListener('b15:settings', draw);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) draw(); });
  const timer = setInterval(draw, 20000);
  draw();
}
