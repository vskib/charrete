import { PlusIcon } from 'lucide-react-native';
import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { useApp } from '../../core/app';
import { Button, Card, Heading, ProgressRing, Screen, useNow } from '../../core/ui';
import { CountdownRow, summarize } from '../../plates/ui/SubmissionSummary';

export default function Plates() {
  const { repo, project } = useApp();
  const now = useNow();
  if (!project) {
    return (
      <Screen>
        <Heading eyebrow="Plate pack" title="Plates" note="Create a project first." />
        <Button icon={PlusIcon} label="New project" onPress={() => router.push('/project-form')} />
      </Screen>
    );
  }
  const submissions = repo.submissions(project.id);
  return (
    <Screen>
      <Heading eyebrow="Plate pack" title="Plates" note={submissions.length ? 'Each submission is a deadline with its own plates. Tap one to open it.' : 'Add a submission for your next deadline, then the plates it needs. Charrette reminds you in time to print.'} />
      {submissions.map((s) => {
        const info = summarize(repo, s, now);
        return (
          <Card key={s.id} onPress={() => router.push(`/submission/${s.id}`)}>
            <View className="p-3">
              <View className="flex-row items-center gap-3">
                <View className="flex-1">
                  <Text className="font-sansbold text-lg text-ink">{s.title}</Text>
                  <Text className="font-sans text-muted">Due {new Date(s.dueAt).toLocaleString()}</Text>
                </View>
                <ProgressRing done={info.done} total={info.plates.length} />
              </View>
              <CountdownRow title={`Printing needs ${s.printLeadHours} h`} countdown={info.countdown} atRisk={info.state === 'AT_RISK'} />
            </View>
          </Card>
        );
      })}
      <Button icon={PlusIcon} label="New submission" onPress={() => router.push({ pathname: '/submission-form', params: { projectId: project.id } })} />
    </Screen>
  );
}
