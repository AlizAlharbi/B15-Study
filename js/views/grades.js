// Grade calculator: every number comes from the block's grading table (block book §5).
// An MCQ exam worth W% with N questions gives W/N % per question (e.g. midterm 25% / 50 = 0.5 each, so 42/50 = 21%).
import * as store from '../store.js';
import { html, mount, icon, on, $, $$, shareOrCopy, toast } from '../ui.js';
import { block } from './common.js';

const r2 = (x) => Math.round(x * 100) / 100;
const fmt = (x) => (Number.isInteger(r2(x)) ? String(r2(x)) : r2(x).toFixed(2).replace(/0$/, ''));

export async function render(el, params, ctx) {
  const b = await block();
  const bid = b.block.id; const G = b.block.grading;
  const items = G.groups.flatMap((g) => g.items);
  // Parts that come out as one mark out of a fixed total: PBL (all sessions, 12 points each), theme (sessions attended)
  const fullOf = (it) => it.total || (it.kind === 'pbl' ? (b.events.filter((e) => e.type === 'PBL').length || 14) * 12 : 0);
  // An excused PBL absence is not a zero: its 12 points are shared over the other sessions, so the total drops by 12
  const excMax = (it) => fullOf(it) / 12 - 1;
  const excOf = (it) => (it.kind === 'pbl' ? Math.min(excMax(it), Math.max(0, Math.floor(Number(st[it.id].x) || 0))) : 0);
  const totalOf = (it) => fullOf(it) - 12 * excOf(it);
  const key = `grades:${bid}`;
  const st = store.get(key, {});
  // CRE / OSCE and OSPE were one line each before: a percentage typed then counts for both halves, so the grade stays the same
  for (const [id, was] of [['osce', 'cre'], ['ospes', 'ospe'], ['ospea', 'ospe']]) if (!st[id] && st[was] && items.some((i) => i.id === id)) st[id] = { ...st[was] };
  for (const it of items) {
    st[it.id] ||= {};
    if (it.kind === 'mcq') st[it.id].n ??= it.n;
  }
  st.target ??= 60;
  const save = () => store.set(key, st);

  /** Returns { earned, done } for one item, or done=false when nothing entered. */
  function score(it) {
    const v = st[it.id];
    if (it.kind === 'mcq') {
      const n = Number(v.n) || it.n; const c = v.c;
      if (c === '' || c == null || isNaN(c)) return { done: false };
      const cc = Math.min(Math.max(0, Number(c)), n);
      return { done: true, earned: (cc / n) * it.weight, per: it.weight / n, frac: cc / n };
    }
    const T = totalOf(it);
    if (T) {
      if (v.t !== '' && v.t != null && !isNaN(v.t)) {
        const t = Math.min(T, Math.max(0, Number(v.t)));
        return { done: true, earned: (t / T) * it.weight, frac: t / T };
      }
      // Session scores (/12) typed before the total came out: used as an estimate until the total is entered
      const filled = (Array.isArray(v.s) ? v.s : []).filter((x) => x !== '' && x != null && !isNaN(x));
      if (!filled.length) return v.p === '' || v.p == null || isNaN(v.p) ? { done: false } : { done: false, partial: true, ...ofPct(it, v.p), est: 'percentage' };
      const avg = filled.reduce((a, x) => a + Math.min(12, Math.max(0, Number(x))), 0) / filled.length;
      return { done: false, partial: true, earned: (avg / 12) * it.weight, frac: avg / 12, est: filled.length > 1 ? `${filled.length} session scores` : 'session score' };
    }
    const p = v.p;
    if (p === '' || p == null || isNaN(p)) return { done: false };
    return { done: true, ...ofPct(it, p) };
  }
  function ofPct(it, p) { const f = Math.min(100, Math.max(0, Number(p))) / 100; return { earned: f * it.weight, frac: f }; }

  function itemHTML(it) {
    const v = st[it.id];
    let inputs;
    if (it.kind === 'mcq') {
      inputs = html`<div class="row" style="align-items:end">
        <label class="field" style="width:120px">Correct<input type="number" inputmode="numeric" min="0" max="${v.n}" step="1" data-k="c" data-id="${it.id}" value="${v.c ?? ''}" placeholder="—"></label>
        <span style="padding-bottom:12px">out of</span>
        <label class="field" style="width:110px">Questions<input type="number" inputmode="numeric" min="1" max="300" step="1" data-k="n" data-id="${it.id}" value="${v.n}"></label>
        <span class="muted small" style="padding-bottom:12px" data-per="${it.id}"></span>
      </div>`;
    } else if (totalOf(it)) {
      inputs = html`<div class="row" style="align-items:end">
        <label class="field" style="width:120px">${it.ask || 'Your total'}<input type="number" inputmode="decimal" min="0" max="${totalOf(it)}" step="any" data-k="t" data-id="${it.id}" value="${v.t ?? ''}" placeholder="—"></label>
        <span style="padding-bottom:12px" data-of="${it.id}">out of ${totalOf(it)}</span>
        ${it.kind === 'pbl' ? html`<label class="field" style="width:160px">Excused absences<input type="number" inputmode="numeric" min="0" max="${excMax(it)}" step="1" data-k="x" data-id="${it.id}" value="${v.x ?? ''}" placeholder="optional"></label>` : ''}
      </div>`;
    } else {
      inputs = html`<label class="field" style="width:140px">Your score (%)<input type="number" inputmode="decimal" min="0" max="100" step="0.5" data-k="p" data-id="${it.id}" value="${v.p ?? ''}" placeholder="—"></label>`;
    }
    return html`<div class="card" style="margin-bottom:12px" id="it-${it.id}">
      <div class="spread"><h3 style="margin:0">${it.name}</h3><span class="pill block">${it.weight}%</span></div>
      ${it.hint ? html`<p class="muted small" style="margin:4px 0 10px">${it.hint}</p>` : html`<div style="height:8px"></div>`}
      ${inputs}
      <p class="small" style="margin:10px 0 0" data-out="${it.id}"></p>
    </div>`;
  }

  mount(el, html`
    <div class="spread"><div><h1>Grade calculator</h1><p class="muted">${b.block.code} weights from the block book. Type what you know; leave the rest empty to see what you need.</p></div>
      <div class="row"><button class="btn sm" id="share">${icon('share')} Share</button><button class="btn sm" id="reset">${icon('refresh')} Clear</button></div></div>
    <div class="grid wide" style="align-items:start">
      <div>${G.groups.map((g) => html`<section class="section" style="margin-top:8px"><h2>${g.name} · ${g.weight}%</h2>${g.items.map(itemHTML)}</section>`)}</div>
      <aside style="position:sticky;top:76px">
        <section class="card" aria-live="polite">
          <h2 style="margin-top:0">Your block grade</h2>
          <div class="row" style="gap:18px;align-items:center"><div class="ring" id="ring" style="--p:0"><div id="tot">0</div></div>
            <div><div class="small muted">Earned so far</div><b id="earned" style="font-size:1.3rem"></b><div class="small muted" id="of"></div></div></div>
          <div class="bar" style="margin-top:14px" aria-hidden="true"><i id="barE" style="width:0%"></i></div>
          <p class="small muted" style="margin-top:6px" id="maxp"></p>
          <hr style="border:0;border-top:1px solid var(--line);margin:14px 0">
          <label class="field">Target block grade (%)<input type="number" id="target" min="0" max="100" step="1" value="${st.target}"></label>
          <div id="plan" style="margin-top:10px"></div>
          <p class="small muted" style="margin-top:12px">${G.note} The block book gives the weights but not the letter-grade cut-offs, so set the target you want; ask the block coordinator for the official cut-offs.</p>
        </section>
        <section class="card" style="margin-top:12px"><h3 style="margin-top:0">How it is counted</h3>
          <table><tbody>${items.map((it) => html`<tr><td>${it.name}</td><td style="text-align:right">${it.weight}%</td><td class="muted small" style="text-align:right">${it.kind === 'mcq' ? `${fmt(it.weight / it.n)}% / Q` : totalOf(it) ? `out of ${fullOf(it)}` : '%'}</td></tr>`)}</tbody></table>
          <p class="small muted" style="margin-top:8px">${b.block.attendance}</p>
        </section>
      </aside>
    </div>`);

  function refresh() {
    let earned = 0, doneW = 0, partialW = 0;
    for (const it of items) {
      const s = score(it); const out = $(`[data-out="${it.id}"]`, el);
      const per = $(`[data-per="${it.id}"]`, el);
      if (per) per.textContent = `= ${fmt(it.weight / (Number(st[it.id].n) || it.n))}% per question`;
      if (s.done || s.partial) {
        earned += s.earned; s.done ? (doneW += it.weight) : (partialW += it.weight);
        out.innerHTML = '';
        out.append(Object.assign(document.createElement('b'), { textContent: `${fmt(s.earned)} / ${it.weight}%` }),
          document.createTextNode(` · ${Math.round(s.frac * 100)}%${excOf(it) ? ` (${excOf(it)} excused, counted over the other ${totalOf(it) / 12} sessions)` : ''}${s.est ? ` (estimate from the ${s.est} you typed before; enter your mark out of ${totalOf(it)})` : ''}`));
      } else out.textContent = 'Not entered yet';
    }
    const known = doneW + partialW; const remaining = 100 - doneW - partialW;
    $('#tot', el).textContent = fmt(earned);
    $('#ring', el).style.setProperty('--p', Math.min(100, earned));
    $('#earned', el).textContent = `${fmt(earned)}%`;
    $('#of', el).textContent = known ? `from ${known}% of the block entered (${Math.round((earned / known) * 100)}% average)` : 'Nothing entered yet';
    $('#barE', el).style.width = Math.min(100, earned) + '%';
    $('#maxp', el).textContent = remaining > 0 ? `Highest still possible: ${fmt(earned + remaining)}% · ${remaining}% not entered yet` : 'All parts entered.';
    const t = Number(st.target) || 0; const need = t - earned; const plan = $('#plan', el);
    if (remaining <= 0) plan.innerHTML = earned >= t ? '<div class="note ok">You reached your target.</div>' : '<div class="note warn">Below your target.</div>';
    else if (need <= 0) plan.innerHTML = '<div class="note ok"><b>Target already reached</b> with what you entered, even with zero in the rest.</div>';
    else if (need > remaining) plan.innerHTML = `<div class="note bad">Even full marks in the rest give ${fmt(earned + remaining)}%, below ${t}%.</div>`;
    else {
      const avg = need / remaining;
      const rows = items.filter((it) => { const s = score(it); return !s.done && !s.partial; }).map((it) => {
        const pts = avg * it.weight;
        const extra = it.kind === 'mcq' ? ` ≈ ${Math.ceil(avg * (Number(st[it.id].n) || it.n))}/${Number(st[it.id].n) || it.n} correct` : totalOf(it) ? ` ≈ ${Math.ceil(avg * totalOf(it))}/${totalOf(it)}` : '';
        return `<li>${esc2(it.name)}: <b>${fmt(pts)}/${it.weight}%</b>${extra}</li>`;
      }).join('');
      plan.innerHTML = `<div class="note info">You need <b>${fmt(need)}%</b> more from the remaining ${remaining}%, an average of <b>${Math.round(avg * 100)}%</b> in each part:<ul style="margin:6px 0 0;padding-left:18px">${rows}</ul></div>`;
    }
    return earned;
  }
  const esc2 = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

  on(el, 'input', 'input[data-id]', (e, t) => {
    const it = st[t.dataset.id]; const v = t.value === '' ? '' : Number(t.value);
    it[t.dataset.k] = v;
    if (t.dataset.k === 'n') { const c = $(`input[data-id="${t.dataset.id}"][data-k="c"]`, el); if (c) c.max = v; }
    if (t.dataset.k === 'x') {
      const T = totalOf(items.find((i) => i.id === t.dataset.id)); const tot = $(`input[data-id="${t.dataset.id}"][data-k="t"]`, el);
      $(`[data-of="${t.dataset.id}"]`, el).textContent = `out of ${T}`; tot.max = T; tot.setAttribute('aria-invalid', String(tot.value !== '' && Number(tot.value) > T));
    }
    t.setAttribute('aria-invalid', String(t.value !== '' && (Number(t.value) < Number(t.min) || (t.max && Number(t.value) > Number(t.max)))));
    save(); refresh();
  });
  $('#target', el).addEventListener('input', (e) => { st.target = e.target.value; save(); refresh(); });
  $('#reset', el).addEventListener('click', () => { store.del(key); toast('Cleared'); ctx.route(); });
  $('#share', el).addEventListener('click', () => {
    const e = refresh();
    const lines = items.map((it) => { const s = score(it); return `${it.name} (${it.weight}%): ${s.done || s.partial ? fmt(s.earned) : '—'}`; });
    shareOrCopy({ title: 'My grade', text: `${b.block.code} grade so far: ${fmt(e)}%\n${lines.join('\n')}\n— B15 Study` });
  });
  refresh();
}
