import type { Db } from '../../core/db/types';
import type { Submission } from '../../core/models';
import type { Repo } from '../data/repo';
import { planReminders, printDeadline, reminderTimes, type ReminderKind } from '../domain/reminders';

export type NotificationRequest = {
  id: string;
  title: string;
  body: string;
  /** null means show now. */
  at: number | null;
  /** Alarm-clock delivery, which battery savers are less likely to delay. */
  alarmClock: boolean;
  submissionId: string;
};

export interface NotificationPort {
  canNotify(): Promise<boolean>;
  /** What has been scheduled and not yet delivered, with its planned time. */
  scheduled(): Promise<{ id: string; at: number | null }[]>;
  /** Replaces any notification already scheduled under the same id. */
  schedule(request: NotificationRequest): Promise<void>;
  cancel(id: string): Promise<void>;
}

const TITLES: Record<ReminderKind | 'NOW', string> = {
  HEADS_UP: '3 days until print deadline',
  DAY_BEFORE: 'Print deadline is tomorrow',
  LAST_CALL: '3 hours until print deadline',
  PRINT: 'Send to print now',
  NOW: 'Print deadline passed: send to print now',
};

function request(s: Submission, projectName: string, kind: ReminderKind | 'NOW', at: number | null): NotificationRequest {
  const due = new Date(s.dueAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  return {
    id: `sub-${s.id}-${kind}`,
    title: TITLES[kind],
    body: `${s.title} (${projectName}) is due ${due}.`,
    at,
    alarmClock: kind === 'PRINT',
    submissionId: s.id,
  };
}

/**
 * Makes the phone's scheduled reminders match the database. Every wanted reminder is issued again
 * on each run: the phone can drop alarms (force stop, permission revoked) without telling us.
 */
export function createReconciler(db: Db, repo: Repo, port: NotificationPort, now: () => number) {
  async function run(): Promise<void> {
    const names = new Map(repo.projects().map((p) => [p.id, p.name]));
    const wanted: NotificationRequest[] = [];
    const immediate: { request: NotificationRequest; submissionId: string; deadline: number }[] = [];
    /** Past-time reminders of the current plan: the phone may still be holding them back. */
    const held = new Map<string, number>();
    /** Set when the send-to-print reminder for a deadline is scheduled, so it is not repeated. */
    const printIds = new Map<string, { submissionId: string; deadline: number }>();

    for (const s of repo.allSubmissions()) {
      const name = names.get(s.projectId) ?? '';
      const plan = planReminders(s, now());
      wanted.push(...plan.scheduled.map((r) => request(s, name, r.kind, r.fireAt)));
      const deadline = printDeadline(s.dueAt, s.printLeadHours);
      printIds.set(`sub-${s.id}-PRINT`, { submissionId: s.id, deadline });
      if (s.completedAt === null && now() < s.dueAt) {
        for (const r of reminderTimes(s)) if (r.fireAt <= now()) held.set(`sub-${s.id}-${r.kind}`, r.fireAt);
      }
      if (plan.immediate) {
        immediate.push({ request: request(s, name, 'NOW', null), submissionId: s.id, deadline });
      }
    }

    let failures = 0;
    const attempt = async (work: () => Promise<void>) => {
      try {
        await work();
      } catch {
        failures++;
      }
    };

    const keep = new Set(wanted.map((r) => r.id));
    for (const { id, at } of await port.scheduled()) {
      const stillHeld = at !== null && held.get(id) === at;
      if (id.startsWith('sub-') && !keep.has(id) && !stillHeld) await attempt(() => port.cancel(id));
    }
    const canNotify = await port.canNotify();
    const markSent = (submissionId: string, deadline: number) =>
      db.run('INSERT OR IGNORE INTO print_now_notice (submissionId, printDeadline) VALUES (?, ?)', [submissionId, deadline]);
    for (const r of wanted) {
      await attempt(async () => {
        await port.schedule(r);
        const print = printIds.get(r.id);
        if (print && canNotify) markSent(print.submissionId, print.deadline);
      });
    }

    if (immediate.length && canNotify) {
      for (const { request: r, submissionId, deadline } of immediate) {
        const sent = db.all('SELECT 1 FROM print_now_notice WHERE submissionId = ? AND printDeadline = ?', [submissionId, deadline]);
        if (sent.length) continue;
        await attempt(async () => {
          await port.schedule(r);
          markSent(submissionId, deadline);
        });
      }
    }
    if (failures) throw new Error(`${failures} reminder(s) could not be set.`);
  }

  // Runs never overlap: each waits for the one before.
  let queue: Promise<unknown> = Promise.resolve();
  return (): Promise<void> => {
    const next = queue.then(run, run);
    queue = next.catch(() => {});
    return next;
  };
}
