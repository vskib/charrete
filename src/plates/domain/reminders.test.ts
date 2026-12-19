import { planReminders, printDeadline } from './reminders';

const at = (y: number, mo: number, d: number, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();
const HOUR = 3_600_000;
const due = at(2027, 3, 20, 17); // P with 24 h lead = Mar 19 17:00
const base = { dueAt: due, printLeadHours: 24, completedAt: null as number | null };
const kinds = (now: number, over: Partial<typeof base> = {}) =>
  planReminders({ ...base, ...over }, now).scheduled.map((r) => r.kind);

test('print deadline is due time minus lead hours', () => {
  expect(printDeadline(due, 24)).toBe(at(2027, 3, 19, 17));
});

test('schedules all four reminders counting back from the print deadline', () => {
  expect(planReminders(base, at(2027, 3, 1))).toEqual({
    immediate: false,
    scheduled: [
      { kind: 'HEADS_UP', fireAt: at(2027, 3, 16, 17) },
      { kind: 'DAY_BEFORE', fireAt: at(2027, 3, 18, 18) },
      { kind: 'LAST_CALL', fireAt: at(2027, 3, 19, 14) },
      { kind: 'PRINT', fireAt: at(2027, 3, 19, 17) },
    ],
  });
});

test('moving the due date moves every reminder', () => {
  const later = planReminders({ ...base, dueAt: due + 48 * HOUR }, at(2027, 3, 1));
  expect(later.scheduled[3].fireAt).toBe(at(2027, 3, 21, 17));
});

test('times already past are skipped, including one exactly now', () => {
  expect(kinds(at(2027, 3, 17))).toEqual(['DAY_BEFORE', 'LAST_CALL', 'PRINT']);
  expect(kinds(at(2027, 3, 19, 14))).toEqual(['PRINT']);
});

test('lead time longer than the time left asks for an immediate notice', () => {
  const plan = planReminders({ ...base, printLeadHours: 100 }, at(2027, 3, 19, 9));
  expect(plan).toEqual({ immediate: true, scheduled: [] });
});

test('past due date schedules nothing and sends nothing', () => {
  expect(planReminders(base, due)).toEqual({ immediate: false, scheduled: [] });
  expect(planReminders(base, due + HOUR)).toEqual({ immediate: false, scheduled: [] });
});

test('a submitted submission has no reminders', () => {
  expect(planReminders({ ...base, completedAt: 1 }, at(2027, 3, 19, 20))).toEqual({ immediate: false, scheduled: [] });
});

test('zero lead time counts back from the due time', () => {
  expect(planReminders({ ...base, printLeadHours: 0 }, at(2027, 3, 1)).scheduled[3].fireAt).toBe(due);
});

test('day-before nudge is the previous calendar day at 18:00, across a month boundary', () => {
  const plan = planReminders({ ...base, dueAt: at(2027, 4, 2, 0, 30) }, at(2027, 3, 1));
  expect(plan.scheduled.find((r) => r.kind === 'DAY_BEFORE')?.fireAt).toBe(at(2027, 3, 31, 18));
});
