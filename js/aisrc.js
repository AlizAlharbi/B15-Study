// What B15 AI may read: everything the study site holds for the block, cut into small pieces ("sources").
// Lecture slides, past exam questions with their keys, study notes, the summaries, PBL cases, OSCE checklists,
// CRE and OSPE stations, the schedule, the exams and grade weights, the news and the list of files.
// A question gets the pieces that match it best (and the dates, exams or news when it asks about those).
// The student's own work is never in here: no notes, no answers, no progress, no name.
import * as D from './data.js';
import * as S from './slides.js';
import { todayLine } from './aiprompt.js';
import { sittings, hours } from './exams.js';
import { SUBJECTS, subjectsOf, examsOf } from './lecfilter.js';
const subjNames = (b, code) => { const n = subjectsOf(b, code).map((d) => SUBJECTS.find((x) => x.id === d)?.t).filter(Boolean); return n.length ? ` · discipline: ${n.join(', ')}` : ''; };
const examNames = (b, code) => { const x = examsOf(b, code); return x.size ? ` · exams: ${[x.has('mid') ? 'midterm' : '', x.has('final') ? 'final' : ''].filter(Boolean).join(' and ')}` : ''; };

const ONE = 11500;      // the longest single source (the relay refuses more than 12,000 characters in one)
const BUDGET = 48000;   // source text for a question about everything
const plain = (s) => String(s ?? '').replace(/\*\*/g, '').trim();
const clip = (t, n) => (t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t);
const z = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getUTCFullYear()}-${z(d.getUTCMonth() + 1)}-${z(d.getUTCDate())}`;
const WD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MO = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const utc = (s) => { const [y, m, d] = String(s).split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const longDay = (s) => { const d = utc(s); return isNaN(d) ? String(s) : `${WD[d.getUTCDay()]} ${d.getUTCDate()} ${MO[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
const eventLine = (e) => `${e.start}–${e.end} ${e.type}: ${e.title || e.type}${e.who ? ` · ${e.who}` : ''}${e.room ? ` · room ${e.room}` : ''}`;
// one sitting of an exam: "OSPE dissection, Tuesday 5 January 2027, 09:30–16:00, Anatomy Lab"
const sitLine = (x, s) => [s.name === x.name ? '' : s.name, longDay(s.date), hours(s) || (x.done ? '' : 'time to be announced'), s.room].filter(Boolean).join(', ');

// what a file category is called when one of its pages is handed to the AI
const DOCKIND = { '01': 'Daily summary', '02': 'Weekly summary', '03': 'High-yield', '04': 'PBL summary', '06': 'Lab guide', '08': 'One-page summary', '09': 'Revision tool', 17: 'Block book' };

const GUIDE = `The study site's pages, as they are named in its menu, and what each one is for.
Home: what is on now and coming up, the countdown to the final written exam, and the latest news.
News: every new file and every question that was added or changed.
Search: one box for lectures, the words inside every slide, past questions, study notes, files and photos.
B15 AI: this assistant.
Study plan: a day-by-day plan up to the exam, built from the lecture checklist. Everything in it can be changed: drag a lecture to another day or use its ⋯ button, days off, how many lectures a day holds, own tasks, left-out lectures, filters by subject, exam and week.
Schedule: the block's calendar, week by week, with times, rooms and lecturers.
Lecture checklist: tick each lecture as Studied and Revised.
Lectures & notes: every lecture with its study notes, slides, margins file, past questions and the student's own doctor's notes.
Files: every PDF by category (summaries, test banks, lab guides, margins, lecture slides, block book), with preview, download and several files as one ZIP.
High-yield: what past exams asked most.
PBL cases: each case with its objectives and summary.
Flashcards: cards for each lecture.
3D models: bones, the brachial plexus and a virtual dissection of four limb regions.
Question bank: the past exam questions by lecture, with the answer, an explanation and "More explanation" (the slide it comes from).
Exam simulator: a timed exam from the past questions, and the real past papers by batch.
My mistakes: the questions the student got wrong, to repeat.
OSPE anatomy: the anatomy lab stations as questions, with a simulator.
Lab model atlas: photos of the lab models.
OSPE slides gallery: the histology and pathology photos and the past computer stations.
OSCE trainer: each examination as a step-by-step checklist.
Clinical skills slides: the clinical skills session slides.
CRE past papers: the past CRE stations as questions.
My progress: a readiness estimate and results by subject.
Grade calculator: the block grade worked out from the block book's weights.
Doctor's notes: the student's own notes for each lecture.
My account: log in on another device; progress follows the account.
Settings: theme, text size, use without internet, updates. Privacy & security. About.`;

const cache = new Map(); // block id -> Promise<corpus>
export const forget = () => cache.clear();
/** Every source of the block, with a word index. */
export function corpus(bid = D.currentBlockId()) {
  if (!cache.has(bid)) cache.set(bid, build(bid).catch((e) => { cache.delete(bid); throw e; }));
  return cache.get(bid);
}

async function build(bid) {
  const get = (name) => Promise.resolve().then(() => D.data(name, bid)).catch(() => null);
  const [b, qs, notes, pbl, osce, cre, labs, oslides, explain, news, slideDecks, docDecks] = await Promise.all([
    get('block'), get('questions'), get('notes'), get('pbl'), get('osce'), get('cre_q'), get('ospe_labs'), get('ospe_slides'), get('explain'), get('news'),
    S.decks(bid).catch(() => []), S.decks(bid, 'docs').catch(() => [])]);
  const docs = [];
  const add = (o) => { o.text = clip(String(o.text || '').trim(), ONE); if (o.text.length >= 12) { o.n = docs.length; docs.push(o); } return o; };
  const lecTitle = new Map((b?.lectures || []).map((l) => [l.code, l.title]));
  const short = D.blockMeta(bid)?.short || '';

  // 1. slides
  for (const d of slideDecks) for (let p = 0; p < d.pages.length; p++) {
    if (d.pages[p].length < 25) continue;
    const name = `${d.lec ? d.lec + ' ' : ''}${d.title}`;
    add({ kind: 'slide', k: `${d.cat}: ${name}, slide ${p + 1}`, chip: `${d.lec || d.title.split(/\s+/).slice(0, 3).join(' ')} · ${p + 1}`, title: `${name}, slide ${p + 1}`, text: d.pages[p], ocr: d.ocr.has(p + 1), f: d.f, page: p + 1, deck: d.i, lec: d.lec, boost: d.lec ? 1.15 : 1, head: d.title });
  }
  // 2. the summaries, lab guides and the block book, page by page
  for (const d of docDecks) {
    const kind = /schedule/i.test(d.f.name) && d.f.order.startsWith('17') ? 'Schedule file' : DOCKIND[d.f.order.slice(0, 2)] || 'Study file';
    for (let p = 0; p < d.pages.length; p++) {
      if (d.pages[p].length < 60) continue;
      add({ kind: 'doc', k: `${kind}: ${d.title}, page ${p + 1}`, chip: `${clip(d.title.replace(new RegExp('^' + short + '\\s+', 'i'), ''), 24)} · p${p + 1}`, title: `${kind}: ${d.title}, page ${p + 1}`, text: d.pages[p], ocr: d.ocr.has(p + 1), f: d.f, page: p + 1, unit: 'Page', boost: d.f.order.startsWith('17') ? 0.5 : 0.85, sub: kind });
    }
  }
  // 3. past exam questions
  for (const q of qs || []) {
    const key = q.ch.find((c) => c[0] === q.key); const ex = explain?.[q.id];
    const where = ex && ex.how === 'margin' && ex.s ? `\nIn the lecture: slide ${ex.s} of "${String(ex.file).replace(/\.pdf$/i, '')}"${ex.t ? ` (${plain(ex.t)})` : ''}.` : '';
    const asked = (q.papers || []).slice(0, 5).join('; ') + ((q.papers || []).length > 5 ? '; and more' : '');
    const isLec = lecTitle.has(q.lec);
    add({ kind: 'q', k: `Past exam question${isLec ? ` on lecture ${q.lec} ${lecTitle.get(q.lec)}` : q.lecture ? ` (${q.lecture})` : ''}${asked ? `, asked in ${asked}` : ''}`, chip: `Past Q${isLec ? ' · ' + q.lec : ''}`, title: `Past exam question${asked ? `, asked in ${asked}` : ''}`,
      text: `${q.stem}\n${q.ch.map((c) => `${c[0]}. ${c[1]}`).join('\n')}\nKeyed answer: ${q.key}${key ? `. ${key[1]}` : ''}${q.why ? `\nExplanation: ${plain(q.why)}` : ''}${where}`,
      lec: isLec ? q.lec : null, asked: q.n || 1, href: isLec ? `#/practice/${encodeURIComponent(q.lec)}` : '#/practice', go: isLec ? `Practise the questions of ${q.lec}` : 'Open the question bank', boost: 1 + Math.min(4, (q.n || 1) - 1) * 0.03 });
  }
  // 4. the site's study notes, slide by slide
  for (const [code, n] of Object.entries(notes || {})) for (const s of n.slides || []) {
    const rows = s.table ? [s.table[0].join(' | '), ...s.table[1].map((r) => r.join(' | '))] : [];
    const text = [...(s.b || []), s.one && `In one line: ${s.one}`, s.hack && `Memory aid: ${s.hack}`, s.clin && `Clinical: ${s.clin}`, ...rows, ...(s.self || []).map(([q, a]) => `Self-check: ${q} Answer: ${a}`)].filter(Boolean).map(plain).join('\n');
    add({ kind: 'note', k: `Study notes: lecture ${code}${lecTitle.get(code) ? ' ' + lecTitle.get(code) : ''}, slide ${s.s}, ${plain(s.t)}`, chip: `Notes ${code} · ${s.s}`, title: `Study notes for ${code}, slide ${s.s}: ${plain(s.t)}`, text, lec: code, href: `#/lecture/${encodeURIComponent(code)}`, go: `Open lecture ${code}`, boost: 0.9, head: plain(s.t) });
  }
  // 5. PBL, OSCE, CRE, OSPE
  for (const c of pbl || []) if (c.title) add({ kind: 'prac', pbl: c.n, k: `PBL case ${c.n}: ${c.title} (week ${c.week})`, chip: `PBL ${c.n}`, title: `PBL case ${c.n}: ${c.title}`, text: [...(c.frame || []).map((x) => `${x.h}: ${x.t}`), 'Objectives:', ...(c.objectives || []).map((o) => `${o.n}. ${[o.t, ...(o.more || [])].join('; ')}`), ...(c.sessions || []).map((s) => `${s.t}: ${longDay(s.date)}, ${s.start}–${s.end}`)].map(plain).join('\n'), href: `#/pbl/${c.n}`, go: `Open PBL case ${c.n}`, head: c.title });
  for (const x of osce || []) add({ kind: 'prac', k: `OSCE checklist: ${x.name} examination`, chip: `OSCE ${x.name}`, title: `OSCE checklist: ${x.name} examination`, text: x.sections.map((sec) => `${sec.h}\n${sec.items.map((it) => `${'  '.repeat((it.l || 0) + 1)}- ${it.t}`).join('\n')}`).join('\n'), href: '#/osce', go: 'Open the OSCE trainer', head: `${x.name} examination OSCE` });
  for (const s of cre?.stations || []) add({ kind: 'prac', k: `CRE station: ${s.title}${s.batches?.length ? `, seen by ${s.batches.join(', ')}` : ''}`, chip: `CRE ${clip(s.title.split(':')[0], 20)}`, title: `CRE past station: ${s.title}`, text: [s.case, ...s.qs.map((q, i) => { const key = q.ch.find((c) => c[0] === q.key); return `Question ${i + 1}: ${q.stem}\n${q.ch.map((c) => `${c[0]}. ${c[1]}`).join('\n')}\nKeyed answer: ${q.key}${key ? `. ${key[1]}` : ''}${q.why ? `\nExplanation: ${plain(q.why)}` : ''}`; })].filter(Boolean).join('\n'), href: '#/cre', go: 'Open CRE past papers', head: s.title });
  if (cre?.manned?.length) add({ kind: 'prac', k: 'CRE station: the manned (examiner) stations earlier batches met', chip: 'CRE manned', title: 'CRE manned stations earlier batches met', text: cre.manned.map((m) => `${m.t}${m.b?.length ? ` (${m.b.join(', ')})` : ''}${m.tip ? `. ${m.tip}` : ''}`).join('\n'), href: '#/cre', go: 'Open CRE past papers', head: 'CRE OSCE manned stations past exam' });
  for (const l of labs || []) for (const st of l.stations || []) add({ kind: 'prac', k: `OSPE station: anatomy lab ${l.lab} (${l.title}), ${st.name}${st.src ? `, ${st.src}` : ''}`, chip: `OSPE lab ${l.lab}`, title: `OSPE anatomy lab ${l.lab}, ${st.name}`, text: [st.note, ...(st.qs || []).map((q) => `Q: ${q.q}\nA: ${q.a}${q.why ? `\nWhy: ${plain(q.why)}` : ''}`)].filter(Boolean).join('\n'), href: '#/ospe', go: 'Open OSPE anatomy', head: l.title });
  for (const st of oslides?.stations || []) add({ kind: 'prac', k: `OSPE station: computer slide station${st.src ? `, ${st.src}` : ''}`, chip: 'OSPE slide', title: `OSPE computer slide station${st.src ? ` (${st.src})` : ''}`, text: [st.stem, ...(st.qs || []).map((q) => `Q: ${q.q}\nA: ${q.a}${q.why ? `\nWhy: ${plain(q.why)}` : ''}`)].filter(Boolean).join('\n'), href: '#/slides', go: 'Open the OSPE slides gallery' });

  // 6. facts about the block and the site (given only when a question asks about dates, exams, news or the site)
  const info = (o) => add({ kind: 'info', ...o });
  const byWeek = new Map();
  for (const e of b?.events || []) { if (!byWeek.has(e.week)) byWeek.set(e.week, []); byWeek.get(e.week).push(e); }
  for (const [w, evs] of [...byWeek].sort((a, b) => a[0] - b[0])) {
    const days = new Map(); for (const e of evs) { if (!days.has(e.date)) days.set(e.date, []); days.get(e.date).push(e); }
    info({ k: `Schedule: week ${w} of ${short} (${longDay(evs[0].date)} to ${longDay(evs[evs.length - 1].date)})`, chip: `Schedule W${w}`, title: `Schedule, week ${w}`, sub: 'week', text: [...days].map(([d, l]) => `${longDay(d)}\n${l.map((e) => '  ' + eventLine(e)).join('\n')}`).join('\n'), href: '#/schedule', go: 'Open the schedule', head: `week ${w} schedule` });
  }
  if (b?.lectures?.length) info({ k: `Lectures list: every ${short} lecture with its code, week, date and lecturer`, chip: 'Lectures list', title: `The ${short} lectures`, text: b.lectures.map((l) => `${l.code} ${l.title}${l.week ? ` · week ${l.week}` : ''}${l.date ? ` · ${longDay(l.date)}` : ''}${l.who ? ` · ${l.who}` : ''}${l.subject ? ` · ${l.subject}` : ''}${subjNames(b, l.code)}${examNames(b, l.code)}`).join('\n'), href: '#/lectures', go: 'Open Lectures & notes', sub: 'lectures' });
  if (b?.block) {
    const B = b.block; const L = [`${B.name} (${B.code}), ${B.batch || ''}. ${longDay(B.start)} to ${longDay(B.end)}.${B.credits ? ` ${B.credits} credits.` : ''}${B.coordinator ? ` Coordinator: ${B.coordinator}.` : ''}`];
    for (const x of B.exams || []) L.push(`${x.name}: ${sittings(x).length ? sittings(x).map((s) => sitLine(x, s)).join('; ') : x.window ? `between ${longDay(x.window[0])} and ${longDay(x.window[1])}, date to be announced` : 'date to be announced'}. ${x.detail || ''}${x.done ? ' (already done)' : ''}`);
    if (B.grading) { L.push(`Grades (${B.grading.note || ''})`); for (const g of B.grading.groups || []) { L.push(`${g.name}: ${g.weight}% of the block grade`); for (const it of g.items || []) L.push(`  ${it.name}: ${it.weight}%${it.n ? `, ${it.n} MCQs` : ''}${it.hint ? `. ${it.hint}` : ''}`); } }
    if (B.attendance) L.push(`Attendance: ${B.attendance}`);
    info({ k: `Exams and grades: the ${short} exams, their format and the grade weights (from the block book)`, chip: 'Exams & grades', title: 'Exams and grade weights', text: L.join('\n'), href: '#/grades', go: 'Open the grade calculator', sub: 'exams', exams: B.exams || [] });
  }
  // how often each lecture was examined, counted from the whole bank (the AI only ever sees a few questions, so it cannot count them itself)
  if (qs?.length && b?.lectures?.length) {
    const rows = b.lectures.map((l) => { const mine = qs.filter((q) => String(q.lec || '').split(' + ').includes(l.code)); return { l, nq: mine.length, occ: mine.reduce((a, q) => a + (q.n || 1), 0) }; });
    const real = (r) => !!r.l.date; const by = (x, y) => y.occ - x.occ || y.nq - x.nq;
    const line = (r, i) => `${i + 1}. ${r.l.code} ${r.l.title}${r.l.subject ? ` (${r.l.subject})` : ''}: ${r.nq} question${r.nq === 1 ? '' : 's'}, seen ${r.occ} time${r.occ === 1 ? '' : 's'} in past papers`;
    const top = rows.filter((r) => real(r) && r.nq).sort(by); const none = rows.filter((r) => real(r) && !r.nq); const other = rows.filter((r) => !real(r) && r.nq).sort(by);
    info({ k: `Question bank counts: how many past exam questions each ${short} lecture has, most examined first, counted from the site's whole bank of ${qs.length} questions`, chip: 'Question counts', title: 'Past exam questions per lecture', sub: 'counts', head: 'most asked examined lectures ranking counts',
      text: [`Lectures of this block, most examined first. "Questions" is how many different past questions the bank holds on the lecture; "seen" adds up how many past papers each of them appeared in.`, ...top.map(line), none.length ? `No past question in the bank: ${none.map((r) => `${r.l.code} ${r.l.title}`).join('; ')}.` : '', other.length ? `Not tied to one lecture of this year's schedule: ${other.map((r) => `${r.l.title}: ${r.nq} questions, seen ${r.occ} times`).join('; ')}.` : ''].filter(Boolean).join('\n'), href: '#/plan', go: 'Open the study plan' });
  }
  const ann = (D.site().announcements || []).filter((a) => a?.text);
  const items = [...(news?.items || [])].sort((x, y) => String(y.at).localeCompare(String(x.at))).slice(0, 40);
  if (ann.length || items.length) info({ k: 'Site news: announcements and what changed on the study site, newest first', chip: 'News', title: 'News and announcements', text: [...ann.map((a) => `Announcement${a.date ? ` (${longDay(a.date)})` : ''}: ${a.text}`), ...items.map((n) => `${longDay(String(n.at).slice(0, 10))}: ${n.title || n.kind || ''}${n.text ? `. ${n.text}` : ''}`)].join('\n'), href: '#/news', go: 'Open News', sub: 'news' });
  const cats = new Map(); for (const f of D.files(bid)) { const c = f.cat.replace(/_/g, ' '); if (!cats.has(c)) cats.set(c, []); cats.get(c).push(f); }
  for (const [c, l] of cats) info({ k: `Files on the site: ${c} (${l.length} files)`, chip: `Files · ${clip(c, 18)}`, title: `Files: ${c}`, text: l.map((f) => `${f.lec && f.note ? f.note : f.name.replace(/\.[^.]+$/, '').replace(/_/g, ' ')}${f.pages ? ` (${f.pages} pages)` : ''}`).join('\n'), href: '#/files', go: 'Open Files', sub: 'files', head: c });
  for (const t of oslides?.gallery || []) info({ k: `Files on the site: OSPE slides gallery, ${t.title} (the photo captions)`, chip: 'Gallery', title: `OSPE slides gallery: ${t.title}`, text: t.items.map((it) => it.cap).join('\n'), href: '#/slides', go: 'Open the OSPE slides gallery', sub: 'files', head: t.title });
  info({ k: 'Site guide: the pages of the study site and what each one is for', chip: 'Site guide', title: 'The pages of the study site', text: GUIDE, sub: 'guide' });

  // word index (BM25)
  const df = new Map(); let total = 0;
  for (const d of docs) {
    const ws = toks(d.text + ' ' + (d.head || '')); const tf = new Map();
    for (const w of ws) tf.set(w, (tf.get(w) || 0) + 1);
    for (const w of tf.keys()) df.set(w, (df.get(w) || 0) + 1);
    d.tf = tf; d.len = ws.length; total += ws.length;
  }
  return { bid, docs, df, avg: total / Math.max(1, docs.length), block: b, slideDecks };
}

// Words that say what kind of answer is wanted, not what it is about ("when", "exam", "quiz", "summarise"). They
// choose the kinds of source (see ASK below); they are left out when the sources are ranked, or "past exams" would
// drag in every slide that happens to say "past".
const META = new Set(`when time date dates schedule timetable today tomorrow tonight yesterday week next upcoming coming day days left until countdown room rooms teach teaches teaching taught gives lecturer
  exam exams final finals midterm mid term grade grades graded grading mark marks pass fail weight weights percent percentage many much attendance credit credits coordinator block book
  news new newly update updates updated added latest recent recently changed announcement announcements site website page pages feature features find see get download file files pdf pdfs offline account password sync log login simulator calculator app
  past paper papers question questions mcq mcqs test bank banks previous year years batch batches asked ask came repeated quiz
  summarise summarize summary summaries summarised high yield revise revision overview one
  osce ospe cre checklist station stations pbl case cases
  we have has had did does do can could should would will please know want need help me us our study studying lecture lectures slide slides say says said mention mentioned show tell make write using use there any some all also just like
  متى موعد جدول اليوم بكره بكرة غدا الاسبوع اختبار امتحان درجة درجات جديد اخبار الموقع ملف ملفات اسئلة سؤال ملخص لخص هي ما في عن من على هل كم`.split(/\s+/));
// "muscles" and "muscle" are one word here (a plain trailing s; "plexus", "arthritis" and "process" keep theirs)
const stem = (w) => (w.length > 4 && w.endsWith('s') && !/(ss|us|is)$/.test(w) ? w.slice(0, -1) : w);
const toks = (text) => S.toks(text).map(stem);
const words = (text) => [...new Set(S.toks(text))].filter((w) => !META.has(w) && !/^\d+$/.test(w)).map(stem);

function score(C, text, lift = {}) {
  const q = words(text); if (!q.length) return [];
  const N = C.docs.length; const out = [];
  for (const d of C.docs) {
    let s = 0;
    for (const w of q) { const f = d.tf.get(w); if (!f) continue; const n = C.df.get(w); s += Math.log(1 + (N - n + 0.5) / (n + 0.5)) * (f * 2.2) / (f + 1.2 * (0.25 + 0.75 * d.len / C.avg)); }
    if (s <= 0) continue;
    // a piece that holds only one of three or more asked-for words is rarely about the question
    if (q.length >= 3) { let hit = 0; for (const w of q) if (d.tf.has(w)) hit++; if (hit < 2) s *= 0.45; }
    out.push({ d, s: s * (d.boost || 1) * (lift[d.kind] || 1) });
  }
  return out.sort((a, b) => b.s - a.s);
}

// what a question is about, read from its words (English and the common Arabic ones)
const ASK = {
  when: /\b(when|what time|dates?|schedule|timetable|today|tomorrow|tonight|yesterday|this week|next week|next lecture|upcoming|coming up|rooms?|who (teaches|gives|is teaching|taught)|lecturer|how many days|days left|days until|countdown|what do we have)\b|متى|موعد|مواعيد|جدول|اليوم|بكره|بكرة|غدا|الاسبوع|الأسبوع/,
  exam: /\b(exams?|final|finals|midterm|mid-term|grades?|grading|marks?|pass|fail|weights?|percent|percentage|how many (questions|mcqs?|stations)|attendance|absent|absence|block book|credits?|coordinator)\b|%|اختبار|امتحان|درجة|درجات|فاينل|الميد|نسبة|حضور|غياب/,
  news: /\b(news|whats new|what's new|what is new|newly|updates?|updated|added|latest|recent|recently|changed|announcements?)\b|جديد|اخبار|أخبار|تحديث/,
  site: /\b(site|website|pages?|features?|where (can|do|could) i|how (do|can) i|download|files?|pdfs?|offline|account|password|sync|log ?in|simulator|calculator|app)\b|الموقع|ملف|ملفات|تحميل/,
  quiz: /\b(past (exams?|papers?|questions?)|test ?banks?|previous (exams?|years?|batch(es)?)|asked|came (in|up)|repeated|quiz|test me|mcqs?|questions?)\b|اسئلة|أسئلة|سؤال|تست ?بانك|اختبرني/,
  summ: /\bsummar|high.?yield|\brevis|\boverview|one.?page|ملخص|تلخيص|لخص/,
  prac: /\b(osce|ospe|cre|examination|examine|checklist|stations?|lab|labs|pbl|case)\b|اوسكي|أوسكي|عملي/,
  rank: /\b(most|least|more|top|commonly|frequently|often|rarely|never|highest|lowest) (\w+ )?(asked|examined|tested|repeated|common|frequent|important|questions?|high.?yield)\b|\bhigh(est)?.?yield lectures?\b|\b(which|what) (lectures?|topics?|subjects?)\b.*\b(important|focus|asked|examined|tested|exams?|questions?|first|priorit)|\bhow many (past |exam |bank )*questions\b|\bimportant lectures?\b|\b(prioriti[sz]e|ranking|ranked)\b|\bwhat (should|do) i (study|focus|start)\b|اكثر|أكثر|اهم|أهم|مكرر|تكرار|تكرر/,
};
export const intents = (q) => { const t = S.norm(q); const o = {}; for (const [k, re] of Object.entries(ASK)) o[k] = re.test(t); return o; };

/** A fresh source: today, what is on in the coming days, and how far away each exam is. */
function nowDoc(C, now) {
  const b = C.block; if (!b) return null;
  const t = new Date(now.getTime() + 3 * 3600e3); const today = iso(t); const hm = `${z(t.getUTCHours())}:${z(t.getUTCMinutes())}`;
  const day = (n) => iso(new Date(utc(today).getTime() + n * 86400e3));
  const L = [`Today is ${todayLine(now)}; the time in Riyadh is ${hm}.`];
  const wk = [...(b.block?.weeks || [])].reverse().find((w) => w.start <= today); if (wk) L.push(`This is week ${wk.n} of the block.`);
  for (const x of b.block?.exams || []) for (const s of sittings(x).length ? sittings(x) : [{ date: null }]) { const d = s.date || x.window?.[0]; if (!d) continue; const n = Math.round((utc(d) - utc(today)) / 86400e3); L.push(`${x.name}: ${s.date ? sitLine(x, s) : `from ${longDay(d)}, date to be announced`}${x.done || n < 0 ? ' (already done)' : n === 0 ? ' (today)' : `, ${n} day${n === 1 ? '' : 's'} from today`}.`); }
  const from = day(-1); const to = day(10); const days = new Map();
  for (const e of b.events || []) if (e.date >= from && e.date <= to) { if (!days.has(e.date)) days.set(e.date, []); days.get(e.date).push(e); }
  if (!days.size) L.push('Nothing is on the schedule from yesterday to ten days from now.');
  for (const [d, l] of [...days].sort()) L.push(`${longDay(d)}${d === today ? ' (today)' : d === day(1) ? ' (tomorrow)' : d === from ? ' (yesterday)' : ''}\n${l.map((e) => '  ' + eventLine(e)).join('\n')}`);
  return { kind: 'info', sub: 'now', k: 'Schedule: today, and what is on from yesterday to ten days from now', chip: 'Schedule now', title: 'Today and the coming days', text: L.join('\n'), href: '#/schedule', go: 'Open the schedule' };
}

/** One lecture in full: its slides, its past questions (most asked first), its study notes and its line in the
 *  lecture list. deck = the slide file to read (none: the lecture has no slides on the site yet). */
function lectureSet(C, lec, deck, { questionsFirst = false } = {}) {
  const take = (list, max) => { const out = []; let n = 0; for (const s of list) { if (n + s.text.length > max) break; n += s.text.length; out.push(s); } return out; };
  const mine = deck == null ? [] : C.docs.filter((s) => s.kind === 'slide' && s.deck === deck);
  if (!lec) return take(mine, 110000);
  const qs = C.docs.filter((s) => s.kind === 'q' && s.lec === lec).sort((a, b) => b.asked - a.asked);
  const nt = C.docs.filter((s) => s.kind === 'note' && s.lec === lec);
  const l = C.block?.lectures?.find((x) => x.code === lec);
  const when = l ? [{ kind: 'info', sub: 'lecture', k: `Lectures list: lecture ${l.code}`, chip: `Lecture ${l.code}`, title: `Lecture ${l.code}`, text: `${l.code} ${l.title}${l.week ? ` · week ${l.week}` : ''}${l.date ? ` · ${longDay(l.date)}` : ''}${l.who ? ` · ${l.who}` : ''}${l.subject ? ` · ${l.subject}` : ''}`, href: `#/lecture/${encodeURIComponent(l.code)}`, go: `Open lecture ${l.code}` }] : [];
  return questionsFirst ? [...when, ...take(qs, 30000), ...take(mine, 66000), ...take(nt, 18000)] : [...take(mine, 74000), ...take(qs, 22000), ...take(nt, 18000), ...when];
}

/** The sources for one question.
 *  scope = the index of a slide deck (that lecture's slides in full, with its past questions and notes), or null
 *  for everything on the site. -> [{ kind, k, chip, title, text, ocr?, f?, page?, href?, go? }] */
export async function pick(question, { scope = null, earlier = '', now = new Date(), bid = D.currentBlockId() } = {}) {
  const C = await corpus(bid);
  if (scope != null) { const d = C.slideDecks.find((x) => x.i === scope); return d ? lectureSet(C, d.lec, d.i) : []; }
  const want = intents(question);
  const facts = want.when || want.exam || want.news || want.site; // a question about dates, exams, news or the site itself
  const lecNamed = /\b\d\.\d{2}\b/.test(question);
  const cap = want.rank && !lecNamed ? { slide: 2, q: 6, note: 1, doc: want.summ ? 5 : 2, prac: want.prac ? 4 : 1, info: 2 } : { slide: want.quiz ? 6 : facts ? 7 : 10, q: want.quiz ? 14 : facts ? 3 : 5, note: facts ? 2 : 4, doc: want.summ ? 7 : 3, prac: want.prac ? 6 : facts ? 2 : 3, info: facts ? 3 : 0 };
  // which facts pages may come in by rank: the week pages and lecture list for "when", the file lists for "where"
  const subs = new Set([...(want.when ? ['week', 'lectures'] : []), ...(want.site ? ['files', 'guide'] : []), ...(want.exam ? ['exams'] : []), ...(want.news ? ['news'] : [])]);
  const fixed = [];
  const one = (sub) => C.docs.find((s) => s.kind === 'info' && s.sub === sub);
  if (want.when) { fixed.push(nowDoc(C, now)); if (/\b(lectures?|lecturer|who|dr|doctor)\b/.test(S.norm(question))) fixed.push(one('lectures')); }
  if (want.exam || want.when) fixed.push(one('exams'));
  if (want.news) fixed.push(one('news'));
  if (want.site) fixed.push(one('guide'));
  if (want.rank) fixed.unshift(one('counts'));
  // things named outright: "PBL case 3" (or PBL with no number: every case), "lecture 2.04"
  const t = S.norm(question); const pblN = t.match(/\bpbl\s*(?:case)?\s*#?(\d)\b|\bcase\s*#?(\d)\b/); const code = t.match(/\b(\d\.\d{2})\b/)?.[1];
  if (pblN) fixed.push(C.docs.find((s) => s.pbl === +(pblN[1] || pblN[2]))); else if (/\bpbl\b/.test(t)) fixed.push(...C.docs.filter((s) => s.pbl));
  // a lecture named by its code and nothing else to look for ("what did past exams ask from 5.04?"): that lecture, whole
  if (code && !words(question).length && C.block?.lectures?.some((x) => x.code === code)) {
    const d = C.slideDecks.find((x) => x.lec === code && x.f.order.startsWith('16')) || C.slideDecks.find((x) => x.lec === code);
    const set = lectureSet(C, code, d ? d.i : null, { questionsFirst: want.quiz });
    if (set.length > 1) return [...fixed.filter(Boolean), ...set];
  }
  if (code && !fixed.includes(one('lectures'))) { const l = C.block?.lectures?.find((x) => x.code === code); if (l) fixed.push({ kind: 'info', sub: 'lecture', k: `Lectures list: lecture ${l.code}`, chip: `Lecture ${l.code}`, title: `Lecture ${l.code}`, text: `${l.code} ${l.title}${l.week ? ` · week ${l.week}` : ''}${l.date ? ` · ${longDay(l.date)}` : ''}${l.who ? ` · ${l.who}` : ''}${l.subject ? ` · ${l.subject}` : ''}`, href: `#/lecture/${encodeURIComponent(l.code)}`, go: `Open lecture ${l.code}` }); }
  const out = fixed.filter(Boolean); let used = out.reduce((a, s) => a + s.text.length, 0);
  const have = new Set(out); const n = { slide: 0, q: 0, note: 0, doc: 0, prac: 0, info: 0 };
  const lift = { q: want.quiz ? 1.35 : 1, doc: want.summ ? 1.3 : 1, prac: want.prac ? 1.7 : 1 };
  let ranked = score(C, question, lift);
  if (code) { for (const r of ranked) if (r.d.lec === code) r.s *= 2.5; ranked.sort((a, b) => b.s - a.s); }
  // a follow-up ("and its nerve supply?") leans on the question before it
  if (earlier && words(question).length < 3) ranked = score(C, question + ' ' + earlier, lift);
  ranked = ranked.filter((r) => cap[r.d.kind] > 0 && (r.d.kind !== 'info' || subs.has(r.d.sub))); const top = ranked[0]?.s || 0;
  const same = (a, b) => { let hit = 0; for (const w of a.tf.keys()) if (b.tf.has(w)) hit++; return hit / Math.max(1, Math.min(a.tf.size, b.tf.size)) > 0.85; };
  for (const { d, s } of ranked) {
    if (out.length >= 44 || used > BUDGET) break;
    if (s < top * 0.33 && !(d.kind === 'slide' && n.slide < 3 && s > top * 0.2)) continue;
    if (have.has(d) || n[d.kind] >= cap[d.kind] || used + d.text.length > BUDGET + 4000) continue;
    // a weekly summary repeats its daily ones: two pages that say the same are sent once
    if (d.kind === 'doc' && out.some((o) => o.kind === 'doc' && same(o, d))) continue;
    have.add(d); n[d.kind]++; used += d.text.length; out.push(d);
  }
  // a slide rarely stands alone: add the slide after each of the best two
  for (const d of out.filter((s) => s.kind === 'slide').slice(0, 2)) { const nx = C.docs[d.n + 1]; if (nx && nx.kind === 'slide' && nx.deck === d.deck && !have.has(nx) && used + nx.text.length < BUDGET + 6000) { have.add(nx); used += nx.text.length; out.push(nx); } }
  return out;
}

/** What was read, in words: "12 slides, 5 past questions, 2 summary pages". */
export function tally(sources) {
  const n = { slide: 0, q: 0, note: 0, doc: 0, prac: 0, info: 0 }; for (const s of sources) n[s.kind] = (n[s.kind] || 0) + 1;
  const w = (k, one, many) => (n[k] ? `${n[k]} ${n[k] === 1 ? one : many}` : '');
  return [w('slide', 'slide', 'slides'), w('q', 'past question', 'past questions'), w('note', 'study note', 'study notes'), w('doc', 'summary page', 'summary pages'), w('prac', 'PBL, OSCE or OSPE piece', 'PBL, OSCE and OSPE pieces'), w('info', 'page of dates and site facts', 'pages of dates and site facts')].filter(Boolean).join(', ');
}
