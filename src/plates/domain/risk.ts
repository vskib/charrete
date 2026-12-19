import type { PlateStatus } from '../../core/models';
import { printDeadline } from './reminders';

export type SubmissionState = 'SUBMITTED' | 'OVERDUE' | 'AT_RISK' | 'ON_TRACK';

export function submissionState(
  s: { dueAt: number; printLeadHours: number; completedAt: number | null },
  plates: readonly { status: PlateStatus }[],
  now: number,
): SubmissionState {
  if (s.completedAt !== null) return 'SUBMITTED';
  if (now >= s.dueAt) return 'OVERDUE';
  const incomplete = plates.length === 0 || plates.some((p) => p.status !== 'DONE');
  return incomplete && now >= printDeadline(s.dueAt, s.printLeadHours) ? 'AT_RISK' : 'ON_TRACK';
}

export function formatCountdown(ms: number): string {
  const minutes = Math.max(0, Math.floor(ms / 60_000));
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  return days > 0 ? `${days}d ${pad(hours)}h` : `${hours}h ${pad(minutes % 60)}m`;
}
