// All tools: every page of the site in one place, by group, with one line on what it is for, and a filter box.
import { html, mount, icon, on } from '../ui.js';
import { NAV_LIST, CATS, favs, favBtn, toggleFav } from '../app.js';

export const DESC = {
  home: 'Today at a glance: countdown, goal, next session.', continue: 'Back to the question you were on, from any page.', tools: 'This page.', news: 'Every new file, question and note.', search: 'Search notes, slides, questions and files.', ai: 'Ask anything; answers come from the site.',
  plan: 'Your study plan to the final: move lectures, set days off, add your own tasks.', countdown: 'A day-by-day plan from today to the final.', schedule: 'Every session of the block.', checklist: 'Tick lectures as studied and revised.', examday: 'Exam format, timing and a last-hour list.',
  lectures: 'Notes for every lecture, slide by slide.', teach: 'A lecture taught step by step: explain, check, then the next step.', files: 'All PDFs and slides, with a reader.', highyield: 'What comes up again and again.', inotes: 'What the doctors said in class, from the batch’s Important Notes group, with questions.', mindmap: 'One map per lecture.', compare: 'Look-alikes side by side, cover and check, then a quiz.', pathways: 'Step through the key pathways.', labvalues: 'Normal ranges and key numbers.', pbl: 'PBL case summaries.', flashcards: 'Spaced-repetition cards.', '3d': '3D bones, joints and nerves.',
  nerves: 'Nerve injuries: site, loss and sign.', muscles: 'Origin, insertion, nerve, action.', dermatomes: 'Tap a skin area, name its root.', bones: 'Every landmark and what attaches there.',
  practice: 'Past-paper questions by lecture.', aiq: 'Practice questions written from the slides.', qotd: 'One question a day for the whole batch.', exam: 'Timed exams like the real one.', adaptive: 'Questions that adapt to you, then a predicted score, range and weak subjects.', rapid: 'True or false, 10 seconds each.', cloze: 'Key sentences with a word missing.', odd: 'Which line is from another lecture?', cases: 'PBL cases step by step, patient questions.', challenge: 'Same 10 questions as a friend.', live: 'Quiz the batch together in class.',
  mistakes: 'Questions you missed, brought back to re-test.', flagged: 'Questions you flagged.', patterns: 'The kind of slip you make most.',
  pindrill: 'Name the structure at the arrow: every lab model and every past station.', ospe: 'Lab stations and the OSPE simulator.', ospeday: 'All stations back to back, timed.', models: 'The lab specimens in 3D: every label pinned, spot test, OSPE questions, atlas.', atlas: 'Lab model photos with labels.', xray: 'Every X-ray, CT, MRI and bone-scan question.', picards: 'Lab photos with the label hidden.', imgsearch: 'Find any picture by what it shows.', slides: 'Histology and pathology slides.',
  osce: 'Examination steps, timed stations.', 'osce/tests': 'Every special test of the 8 OSCE examinations, with clips and a quiz.', cds: 'Clinical skills slides.', cre: 'Clinical reasoning past papers.',
  progress: 'Your scores and readiness.', report: 'Your week in numbers.', badges: 'Streaks and milestones.', grades: 'Work out your block grade.', 'my-notes': 'Notes from the doctors and the batch, written together.', highlights: 'Everything you highlighted in the PDFs.', listen: 'Notes and self-tests read aloud.', changes: 'What the papers asked over the years.', read: 'Read a PDF and highlight it.', booklet: 'Print or save a PDF of chosen notes and questions.',
  polls: 'Quick questions to the batch.', calendar: 'Changes to sessions, labs and exams.', health: 'What each lecture has on the site.', suggest: 'Send a question for the bank.',
  sync: 'Your account and password.', settings: 'Look, goals, offline use.', privacy: 'What is kept and where.', about: 'About the site.',
};
export async function render(el, rest) {
  const nav = NAV_LIST().filter((n) => n.r && n.r !== 'tools' && (!n.when || n.when()));
  const groups = [...new Set(nav.map((n) => n.cat))];
  const tile = (n) => html`<div class="toolw"><a class="tool ${n.more ? '' : 'main-pick'}" href="#/${n.r}">${icon(n.i)}<span><b>${n.t}</b><span>${DESC[n.r] || ''}</span></span></a>${favBtn(n.r, n.t)}</div>`;
  const favSec = () => { const f = favs().map((r) => nav.find((n) => n.r === r)).filter(Boolean); return html`<section class="tools-sec favsec" id="tg-fav"><h2>${icon('star')} Favorites <small>${f.length}</small></h2>${f.length ? html`<div class="tools-grid">${f.map(tile)}</div>` : html`<p class="muted small" style="margin:0">Tap the ${icon('star')} on any tool below. It then sits in Favorites here and at the top of the side menu, on every device you log in on.</p>`}</section>`; };
  const draw = (f = '') => {
    const m = (n) => !f || (n.t + ' ' + (DESC[n.r] || '') + ' ' + CATS[n.cat]).toLowerCase().includes(f);
    const secs = groups.map((g) => { const items = nav.filter((n) => n.cat === g && m(n)); return items.length ? html`<section class="tools-sec" id="tg-${g}" data-cat="${g}"><h2><i></i>${CATS[g]} <small>${items.length}</small></h2><div class="tools-grid">${items.map((n) => tile(n))}</div></section>` : ''; });
    return secs.some((x) => x) ? html`${f ? '' : favSec()}${secs}` : html`<p class="muted section">Nothing matches. Try another word, or use <a href="#/search">Search</a> to look inside the notes and questions.</p>`;
  };
  mount(el, html`<div class="phead"><h1>All tools</h1><p class="muted">Every page of B15 Study, grouped by what you want to do. Star the ones you use most to keep them at the top of the side menu.</p></div>
    <nav class="tools-jump" aria-label="Groups">${groups.map((g) => html`<a href="#/tools/${g}" data-cat="${g}" data-jump="${g}"><i></i>${CATS[g]}</a>`)}</nav>
    <label class="field tools-find"><span class="sr">Find a tool</span><input id="tf" type="search" placeholder="Find a tool… e.g. nerve, timer, PDF" autocomplete="off"></label><div id="tl">${draw()}</div>`);
  const jump = (g, smooth) => { const s = el.querySelector('#tg-' + g); if (!s) return; s.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' }); s.classList.remove('hit'); void s.offsetWidth; s.classList.add('hit'); };
  on(el, 'click', '[data-jump]', (e, t) => { e.preventDefault(); history.replaceState(null, '', '#/tools/' + t.dataset.jump); jump(t.dataset.jump, true); });
  let q = '';
  on(el, 'input', '#tf', (e) => { q = e.target.value.trim().toLowerCase(); mount(el.querySelector('#tl'), draw(q)); });
  on(el, 'click', '[data-fav]', (e, t) => { e.preventDefault(); const n = nav.find((x) => x.r === t.dataset.fav); toggleFav(t.dataset.fav); });
  const re = () => { if (el.isConnected) mount(el.querySelector('#tl'), draw(q)); };
  document.addEventListener('b15:fav', re);
  if (rest?.[0]) requestAnimationFrame(() => jump(rest[0], false));
  return () => document.removeEventListener('b15:fav', re);
}
