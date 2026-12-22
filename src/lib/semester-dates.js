// BIT Mesra's academic calendar for all UG students, Spring 2027, from the
// Dean (UGS)'s notice APO/2026-27/31 of 6 Nov 2026. Rows that only concern
// staff (locking marks on the ERP, sending shortage lists to the COE) are left
// out. When the next notice comes, replace SEMESTER, NO_CLASSES and EVENTS.
export const SEMESTER = 'Spring 2027';

// [first day, last day, name]. One-day events repeat the date.
const EVENTS = [
  ['2026-12-15', '2027-01-03', 'Course registration on ERP (all except 2nd semester)'],
  ['2026-12-26', '2027-01-03', 'Course registration on ERP (2nd semester B.Tech, IMSc, B.Pharm)'],
  ['2027-01-05', '2027-01-05', 'Classes start'],
  ['2027-01-30', '2027-02-01', 'Annual Sports Meet'],
  ['2027-02-02', '2027-02-09', 'First quiz'],
  ['2027-02-11', '2027-02-15', 'Chetan Devraj Memorial Cricket Tournament'],
  ['2027-02-23', '2027-03-02', 'Mid semester exams'],
  ['2027-03-26', '2027-03-28', 'Bitotsav'],
  ['2027-04-01', '2027-04-08', 'Assignment / second quiz'],
  ['2027-04-22', '2027-04-22', 'Last day of classes'],
  ['2027-04-23', '2027-04-23', 'Attendance shortage list on notice boards'],
  ['2027-04-23', '2027-04-26', 'Preparatory leave'],
  ['2027-04-27', '2027-05-06', 'End semester exams'],
  ['2027-05-10', '2027-05-10', 'Last day to see answer scripts'],
  ['2027-05-17', '2027-05-17', 'End semester result'],
  ['2027-05-19', '2027-05-21', 'Make-up exam registration'],
  ['2027-05-24', '2027-05-28', 'Make-up exams'],
  ['2027-06-01', '2027-06-01', 'Last day to see make-up answer scripts'],
  ['2027-06-05', '2027-06-05', 'Make-up exam result'],
].map(([start, end, name]) => ({ start, end, name }));

// Stretches with no classes, so no attendance to mark. The last one stops at
// the end of this notice: a new semester must never be blocked by an old one.
const NO_CLASSES = [
  { start: '0000-01-01', end: '2026-07-26', reason: 'The session had not started on this date.' },
  // Monsoon 2026 classes ended on 12 Nov, but on 8 Dec for the 1st semester of
  // B.Tech, B.Pharm and IMSc. We don't know a student's semester, so the break
  // starts after the later one.
  { start: '2026-12-09', end: '2027-01-04', reason: 'Semester break. Spring classes start on 5 January 2027.' },
  { start: '2027-04-23', end: '2027-06-05', reason: 'Spring classes end on 22 April 2027.' },
];

const covers = (dateKey) => ({ start, end }) => start <= dateKey && dateKey <= end;

/** Everything on the academic calendar for a day (YYYY-MM-DD). */
export const eventsOn = (dateKey) => EVENTS.filter(covers(dateKey));

/** Why a day has no classes, or null when classes run as usual. */
export const noClassesReason = (dateKey) => NO_CLASSES.find(covers(dateKey))?.reason ?? null;

/** Events still running or yet to come, in date order. */
export const upcomingEvents = (dateKey) => EVENTS.filter((event) => event.end >= dateKey);

export const allEvents = () => EVENTS;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "5 Jan", "2 to 9 Feb", "23 Feb to 2 Mar". */
export function eventDates({ start, end }) {
  const [, startMonth, startDay] = start.split('-').map(Number);
  const [, endMonth, endDay] = end.split('-').map(Number);
  const last = `${endDay} ${MONTHS[endMonth - 1]}`;
  if (start === end) return last;
  return startMonth === endMonth ? `${startDay} to ${last}` : `${startDay} ${MONTHS[startMonth - 1]} to ${last}`;
}
