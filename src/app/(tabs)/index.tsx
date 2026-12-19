import { router } from 'expo-router';
import { MapPin, PencilIcon, PlusIcon } from 'lucide-react-native';
import { Pressable, Text, View } from 'react-native';
import { useApp } from '../../core/app';
import { Button, Card, colors, Drawing, Heading, ProgressRing, Screen, useNow } from '../../core/ui';
import { CountdownRow, summarize } from '../../plates/ui/SubmissionSummary';

export default function Projects() {
  const { repo, project, selectProject } = useApp();
  const now = useNow();
  const projects = repo.projects();
  return (
    <Screen>
      <Heading
        eyebrow="Studio workspace"
        title="Projects"
        note={projects.length ? 'Tap a project to see its plates and deadlines.' : 'Start by adding the studio project you are working on now.'}
      />
      {projects.map((p, i) => {
        const open = repo.submissions(p.id).filter((s) => s.completedAt === null);
        // The next one still ahead; if all are past due, the most recent of those.
        const next = open.find((s) => s.dueAt > now) ?? open.at(-1);
        const info = next ? summarize(repo, next, now) : null;
        return (
          <Card
            key={p.id}
            onPress={() => {
              selectProject(p.id);
              router.navigate('/plates');
            }}>
            <Drawing variant={i} />
            <Text className="absolute left-3 top-2 bg-card px-2 font-mono text-xs text-muted">PRJ-{String(i + 1).padStart(2, '0')}</Text>
            {p.id === project?.id ? <Text className="absolute right-3 top-2 bg-card px-2 font-mono text-xs text-accent">Current</Text> : null}
            <View className="p-3">
              <View className="flex-row items-center gap-3">
                <View className="flex-1">
                  <Text className="font-sansbold text-lg text-ink">{p.name}</Text>
                  {p.subject ? <Text className="font-sans text-muted">{p.subject}</Text> : null}
                  {p.locationLabel ? (
                    <View className="flex-row items-center gap-1">
                      <MapPin size={12} color={colors.muted} />
                      <Text className="font-sans text-muted">{p.locationLabel}</Text>
                    </View>
                  ) : null}
                </View>
                {info ? <ProgressRing done={info.done} total={info.plates.length} /> : null}
              </View>
              {next && info ? <CountdownRow title={next.title} countdown={info.countdown} atRisk={info.state === 'AT_RISK'} /> : null}
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push({ pathname: '/project-form', params: { id: p.id } })}
                className="min-h-12 flex-row items-center gap-2 self-end">
                <PencilIcon size={14} color={colors.accent} />
                <Text className="font-sansmed text-accent">Edit project</Text>
              </Pressable>
            </View>
          </Card>
        );
      })}
      <Button icon={PlusIcon} label="New project" onPress={() => router.push('/project-form')} />
    </Screen>
  );
}
