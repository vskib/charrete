import { File, Paths } from 'expo-file-system';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Image, Text, View } from 'react-native';
import { useApp } from '../../core/app';
import { setMeta } from '../../core/db/meta';
import { attempt, Button, Card, Heading, Screen } from '../../core/ui';
import { deviceLocation, pickImage } from '../../site/data/device';
import { captureFix } from '../../site/domain/location';
import { SiteMap } from '../../site/ui/SiteMap';
import { TagChip } from '../../site/ui/TagPicker';

export default function Site() {
  const { project, site, db, changed, savePhotoEntry } = useApp();
  const [tag, setTag] = useState<string | null>(null);
  const [view, setView] = useState<'list' | 'map'>('list');

  if (!project) {
    return (
      <Screen>
        <Heading eyebrow="Site journal" title="Site" note="Create a project first." />
        <Button label="+ New project" onPress={() => router.push('/project-form')} />
      </Screen>
    );
  }

  const all = site.entries(project.id);
  const tags = [...new Set(all.flatMap((e) => e.tags))].sort();
  const active = tag && tags.includes(tag) ? tag : null;
  const entries = active ? all.filter((e) => e.tags.includes(active)) : all;

  /** Takes or picks a picture and saves it at once, so nothing is lost if the app closes. */
  const addImage = (type: 'PHOTO' | 'SKETCH', source: 'camera' | 'gallery') =>
    attempt(async () => {
      setMeta(db, 'pendingSitePhoto', JSON.stringify({ projectId: project.id, type }));
      const uri = await pickImage(source);
      setMeta(db, 'pendingSitePhoto', null);
      if (!uri) return;
      const id = savePhotoEntry(project.id, type, uri);
      changed();
      router.push(type === 'SKETCH' ? `/site/sketch/${id}` : `/site/${id}`);
      // A gallery picture was not necessarily taken here, so it gets no location by default.
      if (source === 'camera') {
        const fix = await captureFix(deviceLocation);
        if (fix) {
          site.setFix(id, fix);
          changed();
        }
      }
    });

  const chooseSource = (type: 'PHOTO' | 'SKETCH') =>
    Alert.alert(type === 'PHOTO' ? 'Add a photo' : 'Sketch over a photo', undefined, [
      { text: 'Gallery', onPress: () => addImage(type, 'gallery') },
      { text: 'Camera', onPress: () => addImage(type, 'camera') },
    ], { cancelable: true });

  return (
    <Screen>
      <Heading eyebrow="Site journal" title="Site" note={all.length ? `${all.length} entries` : 'Record what you notice on site.'} />
      <View className="flex-row gap-2">
        <View className="flex-1"><Button label="Photo" onPress={() => chooseSource('PHOTO')} /></View>
        <View className="flex-1"><Button label="Voice" onPress={() => router.push({ pathname: '/site/record', params: { projectId: project.id } })} /></View>
        <View className="flex-1"><Button label="Note" onPress={() => router.push({ pathname: '/site/note', params: { projectId: project.id } })} /></View>
        <View className="flex-1"><Button label="Sketch" onPress={() => chooseSource('SKETCH')} /></View>
      </View>

      <View className="my-3 flex-row flex-wrap gap-2">
        <TagChip tag={view === 'list' ? 'Show map' : 'Show list'} selected={false} onPress={() => setView(view === 'list' ? 'map' : 'list')} />
        {tags.map((t) => (
          <TagChip key={t} tag={t} selected={t === active} onPress={() => setTag(t === active ? null : t)} />
        ))}
      </View>

      {view === 'map' ? (
        <SiteMap entries={entries} />
      ) : (
        entries.map((e) => (
          <Card key={e.id} onPress={() => router.push(`/site/${e.id}`)}>
            <View className="flex-row gap-3 p-3">
              {e.filePath && e.type !== 'VOICE' ? (
                <Image source={{ uri: new File(Paths.document, e.filePath).uri }} className="h-16 w-16 rounded" />
              ) : null}
              <View className="flex-1">
                <Text className="font-mono text-xs text-muted">
                  {e.type} · {new Date(e.createdAt).toLocaleString()}
                </Text>
                <Text numberOfLines={2} className="font-sans text-ink">{e.note || 'No note yet'}</Text>
                <Text className="font-mono text-xs text-accent">
                  {e.tags.join(' · ') || 'untagged'}
                  {e.lat === null ? ' · no place' : ''}
                </Text>
              </View>
            </View>
          </Card>
        ))
      )}
      {all.length ? (
        <Button kind="ghost" label="Export site sheet" onPress={() => router.push({ pathname: '/site/sheet', params: { projectId: project.id } })} />
      ) : null}
    </Screen>
  );
}
