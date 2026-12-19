const HOUR = 3_600_000;

export type ReminderKind = 'HEADS_UP' | 'DAY_BEFORE' | 'LAST_CALL' | 'PRINT';
export type PlannedReminder = { kind: ReminderKind; fireAt: number };
export type ReminderPlan = {
  /** The print deadline has passed but the work is not due yet: say so now. */
  immediate: boolean;
  scheduled: PlannedReminder[];
};

export function printDeadline(dueAt: number, printLeadHours: number): number {
  return dueAt - printLeadHours * HOUR;
}

/** 18:00 local time on the calendar day before `time`. */
function eveningBefore(time: number): number {
  const d = new Date(time);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1, 18).getTime();
}

/** When each reminder falls, whether or not that moment has passed. */
export function reminderTimes(s: { dueAt: number; printLeadHours: number }): PlannedReminder[] {
  const p = printDeadline(s.dueAt, s.printLeadHours);
  return [
    { kind: 'HEADS_UP', fireAt: p - 72 * HOUR },
    { kind: 'DAY_BEFORE', fireAt: eveningBefore(p) },
    { kind: 'LAST_CALL', fireAt: p - 3 * HOUR },
    { kind: 'PRINT', fireAt: p },
  ];
}

export function planReminders(
  s: { dueAt: number; printLeadHours: number; completedAt: number | null },
  now: number,
): ReminderPlan {
  if (s.completedAt !== null || now >= s.dueAt) return { immediate: false, scheduled: [] };
  const p = printDeadline(s.dueAt, s.printLeadHours);
  return { immediate: now >= p, scheduled: reminderTimes(s).filter((r) => r.fireAt > now) };
}
