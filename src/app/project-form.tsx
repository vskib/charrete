import { SaveIcon, Trash2Icon } from 'lucide-react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useApp } from '../core/app';
import { attempt, Button, confirm, Field, Screen } from '../core/ui';

export default function ProjectForm() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { repo, changed, selectProject } = useApp();
  const existing = id ? repo.project(id) : undefined;
  const [name, setName] = useState(existing?.name ?? '');
  const [subject, setSubject] = useState(existing?.subject ?? '');
  const [location, setLocation] = useState(existing?.locationLabel ?? '');

  const save = () =>
    attempt(() => {
      const saved = repo.saveProject({ id: existing?.id, name, subject, locationLabel: location });
      if (!existing) selectProject(saved);
      changed();
      router.back();
    });

  return (
    <Screen>
      <Stack.Screen options={{ title: existing ? 'Edit project' : 'New project' }} />
      <Field label="Project name" value={name} onChangeText={setName} placeholder="Studio 3: Community Library" />
      <Field label="Subject" value={subject} onChangeText={setSubject} placeholder="Architectural Design 3" />
      <Field label="Site address or town (optional)" value={location} onChangeText={setLocation} placeholder="Naga City, Philippines" />
      <Button icon={SaveIcon} label="Save project" onPress={save} />
      {existing ? (
        <Button
          kind="danger"
          icon={Trash2Icon} label="Delete project"
          onPress={() =>
            confirm(
              'Delete this project?',
              `"${existing.name}", its ${repo.submissions(existing.id).length} submission(s), their plates and photos will be deleted.`,
              'Delete',
              () => {
                router.back();
                repo.deleteProject(existing.id);
                changed();
              },
            )
          }
        />
      ) : null}
    </Screen>
  );
}
