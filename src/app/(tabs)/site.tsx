import { CameraIcon, LayoutGridIcon, ListIcon, MapIcon, MicIcon, NotebookPenIcon, PenLineIcon, PlusIcon } from 'lucide-react-native';
import { File, Paths } from 'expo-file-system';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Image, Text, View } from 'react-native';
import { useApp } from '../../core/app';
import { setMeta } from '../../core/db/meta';
import { attempt, Button, Card, colors, Heading, Row, Screen } from '../../core/ui';
import { words } from '../../core/ui/words';
import { deviceLocation, pickImage } from '../../site/data/device';
import { captureFix } from '../../site/domain/location';
import { ENTRY_ICON } from '../../site/ui/entryIcon';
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
        <Button icon={PlusIcon} label="New project" onPress={() => router.push('/project-form')} />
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
      <Heading eyebrow="Site journal" title="Site" note={all.length ? `${all.length} ${all.length === 1 ? 'entry' : 'entries'} from your site visits.` : 'Add a photo, voice note, written note or sketch of what you notice on site.'} />
      <Row>
        <Button icon={CameraIcon} stacked label="Photo" onPress={() => chooseSource('PHOTO')} />
        <Button icon={MicIcon} stacked label="Voice" onPress={() => router.push({ pathname: '/site/record', params: { projectId: project.id } })} />
        <Button icon={NotebookPenIcon} stacked label="Note" onPress={() => router.push({ pathname: '/site/note', params: { projectId: project.id } })} />
        <Button icon={PenLineIcon} stacked label="Sketch" onPress={() => chooseSource('SKETCH')} />
      </Row>

      <Button kind="ghost" icon={view === 'list' ? MapIcon : ListIcon} label={view === 'list' ? 'Show on a map' : 'Show as a list'} onPress={() => setView(view === 'list' ? 'map' : 'list')} />
      {tags.length ? (
        <View className="mt-4">
          <Text className="mb-1 font-mono text-xs uppercase text-muted">Show only</Text>
          <View className="flex-row flex-wrap gap-2">
            {tags.map((t) => (
              <TagChip key={t} tag={t} selected={t === active} onPress={() => setTag(t === active ? null : t)} />
            ))}
          </View>
        </View>
      ) : null}
      <View className="h-4" />

      {view === 'map' ? (
        <SiteMap entries={entries} />
      ) : (
        entries.map((e) => {
          const Icon = ENTRY_ICON[e.type];
          return (
          <Card key={e.id} onPress={() => router.push(`/site/${e.id}`)}>
            <View className="flex-row gap-3 p-3">
              {e.filePath && e.type !== 'VOICE' ? (
                <Image source={{ uri: new File(Paths.document, e.filePath).uri }} className="h-16 w-16 rounded" />
              ) : (
                <View className="h-16 w-16 items-center justify-center rounded bg-wash"><Icon size={24} color={colors.ink} /></View>
              )}
              <View className="flex-1">
                <Text className="font-mono text-xs text-muted">
                  {words(e.type)} · {new Date(e.createdAt).toLocaleString()}
                </Text>
                <Text numberOfLines={2} className="font-sans text-ink">{e.note || 'No note yet'}</Text>
                <Text className="font-mono text-xs text-accent">
                  {e.tags.join(' · ') || 'No theme'}
                  {e.lat === null ? ' · no location' : ''}
                </Text>
              </View>
            </View>
          </Card>
          );
        })
      )}
      {all.length ? (
        <Button kind="ghost" icon={LayoutGridIcon} label="Make a site analysis sheet" onPress={() => router.push({ pathname: '/site/sheet', params: { projectId: project.id } })} />
      ) : null}
    </Screen>
  );
}
