import { ArrowRight, Clock } from 'lucide-react-native';
import { Text, View } from 'react-native';
import type { Submission } from '../../core/models';
import { colors } from '../../core/ui';
import type { Repo } from '../data/repo';
import { printDeadline } from '../domain/reminders';
import { formatCountdown, submissionState } from '../domain/risk';

/** Countdown to the print deadline; after it, to the due time. */
export function summarize(repo: Repo, s: Submission, now: number) {
  const plates = repo.plates(s.id);
  const state = submissionState(s, plates, now);
  const p = printDeadline(s.dueAt, s.printLeadHours);
  const countdown =
    state === 'SUBMITTED'
      ? 'Submitted'
      : state === 'OVERDUE'
        ? 'Overdue'
        : now < p
          ? `Print in ${formatCountdown(p - now)}`
          : `Due in ${formatCountdown(s.dueAt - now)}`;
  return { plates, done: plates.filter((x) => x.status === 'DONE').length, state, countdown };
}

export function CountdownRow({ title, countdown, atRisk }: { title: string; countdown: string; atRisk: boolean }) {
  return (
    <View className="mt-2 flex-row flex-wrap items-center gap-2 border-t border-line pt-2">
      <Clock size={14} color={colors.muted} />
      <Text numberOfLines={1} className="min-w-24 flex-1 font-sans text-muted">{title}</Text>
      {atRisk ? <Text className="font-mono text-xs text-accent">At risk</Text> : null}
      <Text className="font-mono text-xs text-accent">{countdown}</Text>
      <ArrowRight size={14} color={colors.ink} />
    </View>
  );
}
