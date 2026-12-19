import { formatCountdown, submissionState } from './risk';

const HOUR = 3_600_000;
const due = 1_000 * HOUR;
const sub = { dueAt: due, printLeadHours: 24, completedAt: null as number | null };
const done = [{ status: 'DONE' as const }];
const open = [{ status: 'DONE' as const }, { status: 'IN_PROGRESS' as const }];

test.each([
  ['well before the print deadline', sub, open, due - 25 * HOUR, 'ON_TRACK'],
  ['exactly at the print deadline with open plates', sub, open, due - 24 * HOUR, 'AT_RISK'],
  ['inside the window with every plate done', sub, done, due - HOUR, 'ON_TRACK'],
  ['inside the window with no plates', sub, [], due - HOUR, 'AT_RISK'],
  ['at the due time', sub, open, due, 'OVERDUE'],
  ['overdue even with plates done but not submitted', sub, done, due + HOUR, 'OVERDUE'],
  ['submitted wins over everything', { ...sub, completedAt: 5 }, open, due + HOUR, 'SUBMITTED'],
])('%s', (_name, s, plates, now, expected) => {
  expect(submissionState(s, plates, now as number)).toBe(expected);
});

test.each([
  [15 * HOUR + 41 * 60_000, '15h 41m'],
  [3 * 24 * HOUR + 6 * HOUR, '3d 06h'],
  [59_000, '0h 00m'],
  [-5, '0h 00m'],
])('countdown of %i ms reads %s', (ms, text) => {
  expect(formatCountdown(ms)).toBe(text);
});
