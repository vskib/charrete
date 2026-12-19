import { router, useLocalSearchParams } from 'expo-router';
import { Text, View } from 'react-native';
import { useApp } from '../../core/app';
import { Banner, Button, Card, confirm, Heading, Screen, useNow } from '../../core/ui';
import { words } from '../../core/ui/words';
import { printDeadline } from '../../plates/domain/reminders';
import { summarize } from '../../plates/ui/SubmissionSummary';

export default function SubmissionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { repo, changed } = useApp();
  const now = useNow();
  const submission = repo.submission(id);
  if (!submission) {
    return (
      <Screen>
        <Heading eyebrow="Submission" title="Not found" note="It may have been deleted." />
      </Screen>
    );
  }
  const info = summarize(repo, submission, now);
  return (
    <Screen>
      <Heading eyebrow={words(info.state)} title={submission.title} note={info.countdown} />
      <Text className="mb-3 font-sans text-muted">
        Due {new Date(submission.dueAt).toLocaleString()}
        {'\n'}Bring to the print shop by {new Date(printDeadline(submission.dueAt, submission.printLeadHours)).toLocaleString()}
      </Text>
      {info.state === 'AT_RISK' ? <Banner text="It is past the time to print, and some plates are not done." /> : null}
      {info.plates.length ? null : <Text className="mb-2 font-sans text-muted">No plates yet. Add each sheet you must submit.</Text>}
      {info.plates.map((plate) => (
        <Card key={plate.id} onPress={() => router.push(`/plate/${plate.id}`)}>
          <View className="flex-row items-center p-3">
            <View className="flex-1">
              <Text className="font-sansbold text-ink">{plate.name}</Text>
              <Text className="font-mono text-xs text-muted">
                {plate.sheetSize} · {plate.scale || 'no scale'} · {words(plate.type)}
              </Text>
            </View>
            <Text className={`font-mono text-xs ${plate.status === 'DONE' ? 'text-muted' : 'text-accent'}`}>{words(plate.status)}</Text>
          </View>
        </Card>
      ))}
      <Button label="+ Add plate" onPress={() => router.push({ pathname: '/plate-form', params: { submissionId: id } })} />
      <Button
        kind="ghost"
        label={submission.completedAt === null ? 'Mark as submitted' : 'Undo submitted'}
        onPress={() => {
          repo.setSubmitted(id, submission.completedAt === null);
          changed();
        }}
      />
      <Button kind="ghost" label="Edit deadline" onPress={() => router.push({ pathname: '/submission-form', params: { id } })} />
      <Button
        kind="danger"
        label="Delete submission"
        onPress={() =>
          confirm('Delete this submission?', `Its ${info.plates.length} plate(s) and their photos will be deleted.`, 'Delete', () => {
            router.back();
            repo.deleteSubmission(id);
            changed();
          })
        }
      />
    </Screen>
  );
}
