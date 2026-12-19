import { LocateFixedIcon, PauseIcon, PenLineIcon, PlayIcon, SaveIcon, Trash2Icon } from 'lucide-react-native';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { File, Paths } from 'expo-file-system';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { useApp } from '../../core/app';
import { attempt, Button, confirm, Field, Heading, Screen, useContentWidth } from '../../core/ui';
import { words } from '../../core/ui/words';
import { deviceLocation } from '../../site/data/device';
import { captureFix } from '../../site/domain/location';
import { parseSketch } from '../../site/domain/sketch';
import { SketchView } from '../../site/ui/SketchView';
import { TagPicker } from '../../site/ui/TagPicker';
import { compassName } from '../../sun/domain/overlay';

function Player({ uri }: { uri: string }) {
  const player = useAudioPlayer(uri);
  const status = useAudioPlayerStatus(player);
  return (
    <Button
      kind="ghost"
      icon={status.playing ? PauseIcon : PlayIcon} label={status.playing ? 'Pause' : `Play voice note (${Math.round(status.duration || 0)} s)`}
      onPress={() => {
        if (status.playing) return player.pause();
        if (status.duration && status.currentTime >= status.duration) player.seekTo(0);
        player.play();
      }}
    />
  );
}

export default function Entry() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { site, changed } = useApp();
  const width = useContentWidth();
  const entry = site.entry(id);
  const [note, setNote] = useState(entry?.note ?? '');
  const [tags, setTags] = useState(entry?.tags ?? []);
  if (!entry) {
    return (
      <Screen>
        <Heading eyebrow="Site entry" title="Not found" note="It may have been deleted." />
      </Screen>
    );
  }
  const uri = entry.filePath ? new File(Paths.document, entry.filePath).uri : null;

  const save = () =>
    attempt(() => {
      site.updateEntry(id, { note, tags });
      changed();
      router.back();
    });

  const locate = () =>
    attempt(async () => {
      const fix = await captureFix(deviceLocation);
      if (!fix) {
        Alert.alert('No location', 'Check that location is on and allowed for Charrette, then try outdoors.');
        return;
      }
      site.setFix(id, fix);
      changed();
    });

  return (
    <Screen>
      <Stack.Screen options={{ title: entry.type === 'TEXT' ? 'Site note' : entry.type === 'VOICE' ? 'Voice note' : `Site ${entry.type.toLowerCase()}` }} />
      <Heading eyebrow={words(entry.type)} title={new Date(entry.createdAt).toLocaleDateString()} note={new Date(entry.createdAt).toLocaleTimeString()} />
      {uri && entry.type === 'VOICE' ? <Player uri={uri} /> : null}
      {uri && entry.type !== 'VOICE' ? <SketchView uri={uri} items={parseSketch(entry.sketch)} width={width} /> : null}
      {uri && entry.type === 'SKETCH' ? <Button kind="ghost" icon={PenLineIcon} label="Edit sketch" onPress={() => router.push(`/site/sketch/${id}`)} /> : null}

      <View className="mt-3">
        <Field label="Note" value={note} onChangeText={setNote} multiline placeholder="What did you notice?" />
        <TagPicker value={tags} onChange={setTags} />
      </View>

      <Text className="font-mono text-xs text-muted">
        {entry.lat === null ? 'No location saved' : `${entry.lat.toFixed(5)}, ${entry.lng!.toFixed(5)}`}
        {entry.heading === null ? '' : ` · facing ${compassName(entry.heading)}`}
      </Text>
      {entry.lat === null ? <Button kind="ghost" icon={LocateFixedIcon} label="Add my current location" onPress={locate} /> : null}

      <Button icon={SaveIcon} label="Save" onPress={save} />
      <Button
        kind="danger"
        icon={Trash2Icon} label="Delete entry"
        onPress={() =>
          confirm('Delete this entry?', 'Its note and file will be deleted.', 'Delete', () => {
            router.back();
            attempt(() => {
              site.deleteEntry(id);
              changed();
            });
          })
        }
      />
    </Screen>
  );
}
