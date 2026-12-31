// When the exams are. An exam holds its sittings in block.json as `sessions` (the OSPE has two on one day, the
// OSCE two on different days); one without them is a single sitting on its own date. No page code here.

/** The sittings of an exam, in order: [{ name, date, start, end, room }]. Empty while no date is known. */
export const sittings = (x) => (x.sessions?.length ? x.sessions : x.date ? [{ name: x.name, date: x.date, start: x.start || null, end: x.end || null, room: x.room || null }] : []);
/** "09:00–11:15", or '' while the time is not announced. */
export const hours = (s) => (s.start ? `${s.start}${s.end ? `–${s.end}` : ''}` : '');
/** The lines of the grading table that belong to an exam: a line names its exam (`exam`) when the exam is marked in parts. */
export const gradeItems = (b, id) => (b.block.grading?.groups || []).flatMap((g) => g.items).filter((i) => (i.exam || i.id) === id || (i.id === 'cre' && !i.exam && id === 'osce'));
/** What an exam is worth in % of the block grade, all its parts together; null when the table does not say. */
export const examWeight = (b, id) => gradeItems(b, id).reduce((a, i) => a + i.weight, 0) || null;
/** The block's exams as they stand on `today`: `next` is the sitting still to come; past its last day an exam is done. */
export function examsAt(b, today) {
  return (b.block.exams || []).map((x) => { const s = sittings(x); const next = s.find((y) => y.date >= today) || null; return { ...x, sits: s, next, done: x.done || (s.length > 0 && !next) }; });
}
/** The moment a schedule entry starts or ends: the timetable's hours are Riyadh time, whatever the device is set to. */
export const moment = (date, time) => new Date(`${date}T${time}:00+03:00`).getTime();
/** The final exams one by one, as the schedule lists them, for the countdown on Home. */
export function finalSittings(b) {
  const fw = (b.block.exams || []).find((e) => e.id === 'final' && e.date); if (!fw) return [];
  const ev = (b.events || []).filter((e) => e.type === 'Exam' && e.date >= fw.date && e.start && e.end).sort((x, y) => (x.date + x.start).localeCompare(y.date + y.start));
  return ev.length ? ev : [{ title: fw.name, date: fw.date, start: '00:00', end: '23:59', room: null, noTime: true }];
}
