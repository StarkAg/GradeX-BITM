// BIT Mesra's academic calendar, checked against the printed notice.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { allEvents, eventDates, eventsOn, noClassesReason, upcomingEvents } from '../src/lib/semester-dates.js';
import { OFFICIAL_HOLIDAYS } from '../src/lib/official-holidays.js';

// [name, first weekday, last weekday] as printed in the notice's Day(s) column.
const PRINTED = [
  ['Course registration on ERP (all except 2nd semester)', 'Tue', 'Sun'],
  ['Course registration on ERP (2nd semester B.Tech, IMSc, B.Pharm)', 'Sat', 'Sun'],
  ['Classes start', 'Tue', 'Tue'],
  ['Annual Sports Meet', 'Sat', 'Mon'],
  ['First quiz', 'Tue', 'Tue'],
  ['Chetan Devraj Memorial Cricket Tournament', 'Thu', 'Mon'],
  ['Mid semester exams', 'Tue', 'Tue'],
  ['Bitotsav', 'Fri', 'Sun'],
  ['Assignment / second quiz', 'Thu', 'Thu'],
  ['Last day of classes', 'Thu', 'Thu'],
  ['Attendance shortage list on notice boards', 'Fri', 'Fri'],
  ['Preparatory leave', 'Fri', 'Mon'],
  ['End semester exams', 'Tue', 'Thu'],
  ['Last day to see answer scripts', 'Mon', 'Mon'],
  ['End semester result', 'Mon', 'Mon'],
  ['Make-up exam registration', 'Wed', 'Fri'],
  ['Make-up exams', 'Mon', 'Fri'],
  ['Last day to see make-up answer scripts', 'Tue', 'Tue'],
  ['Make-up exam result', 'Sat', 'Sat'],
];
const weekday = (key) => new Date(`${key}T00:00:00Z`).toUTCString().slice(0, 3);

test('every date falls on the weekday the notice prints', () => {
  assert.deepEqual(allEvents().map((e) => [e.name, weekday(e.start), weekday(e.end)]), PRINTED);
});

test('events are in date order and never end before they start', () => {
  allEvents().forEach((e, i, all) => {
    assert.ok(e.start <= e.end, e.name);
    if (i) assert.ok(all[i - 1].start <= e.start, e.name);
  });
});

test('attendance is open on class days only', () => {
  for (const open of ['2026-07-27', '2026-12-08', '2027-01-05', '2027-02-23', '2027-04-22', '2027-06-06', '2027-08-02'])
    assert.equal(noClassesReason(open), null, open);
  for (const shut of ['2026-07-26', '2026-12-09', '2026-12-30', '2027-01-04', '2027-04-23', '2027-05-06', '2027-06-05'])
    assert.ok(noClassesReason(shut), shut);
});

test('looking up a day, what comes next, and how dates read', () => {
  assert.deepEqual(eventsOn('2027-04-23').map((e) => e.name), ['Attendance shortage list on notice boards', 'Preparatory leave']);
  assert.deepEqual(eventsOn('2027-01-10'), []);
  assert.equal(upcomingEvents('2027-01-04')[0].name, 'Classes start');
  assert.equal(upcomingEvents('2027-06-06').length, 0);
  assert.deepEqual(['2027-01-05', '2027-02-02', '2027-02-23'].map((d) => eventDates(eventsOn(d)[0])), ['5 Jan', '2 to 9 Feb', '23 Feb to 2 Mar']);
});

test('2027 holidays fall on the weekdays the Registrar\'s notice prints', () => {
  const days = Object.keys(OFFICIAL_HOLIDAYS).filter((d) => d.startsWith('2027')).map(weekday).join(' ');
  assert.equal(days, 'Fri Thu Tue Thu Sat Wed Mon Tue Fri Fri Wed Thu Mon Mon Thu Wed Mon Sun Wed Sat Sat Wed Thu Fri Sat Fri Thu Fri Sun Mon Sat');
  for (const classDay of ['2027-01-12', '2027-08-17', '2027-09-17', '2027-10-30']) assert.equal(OFFICIAL_HOLIDAYS[classDay], undefined);
});
