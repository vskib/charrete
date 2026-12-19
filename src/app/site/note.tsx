import { SaveIcon } from 'lucide-react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useApp } from '../../core/app';
import { attempt, Button, Field, Screen } from '../../core/ui';
import { deviceLocation } from '../../site/data/device';
import { captureFix, type Fix } from '../../site/domain/location';
import { TagPicker } from '../../site/ui/TagPicker';

export default function NewNote() {
  const { projectId } = useLocalSearchParams<{ projectId: string }>();
  const { site, changed } = useApp();
  const [note, setNote] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  // The location is looked up while you type.
  const fix = useRef<Promise<Fix | null>>(Promise.resolve(null));
  useEffect(() => {
    fix.current = captureFix(deviceLocation);
  }, []);
  const saved = useRef(false);

  const save = () =>
    attempt(() => {
      if (saved.current) return;
      const id = site.addEntry({ projectId, type: 'TEXT', note, tags });
      saved.current = true;
      changed();
      router.back();
      fix.current.then((found) => {
        if (!found) return;
        site.setFix(id, found);
        changed();
      });
    });

  return (
    <Screen>
      <Field label="Note" value={note} onChangeText={setNote} multiline autoFocus placeholder="What did you notice?" />
      <TagPicker value={tags} onChange={setTags} />
      <Button icon={SaveIcon} label="Save note" onPress={save} />
    </Screen>
  );
}
