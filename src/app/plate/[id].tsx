import { File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { CameraIcon, ImageIcon, PencilIcon, PlusIcon, Trash2, Trash2Icon } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, Image, Linking, Pressable, Text, View } from 'react-native';
import { attachImage, useApp } from '../../core/app';
import { setMeta } from '../../core/db/meta';
import { PLATE_STATUSES, type PlateStatus } from '../../core/models';
import { attempt, Button, CheckRow, Chips, colors, confirm, Field, Heading, Screen } from '../../core/ui';
import { words } from '../../core/ui/words';

export default function PlateScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { repo, db, changed, selectProject } = useApp();
  const [label, setLabel] = useState('');
  const plate = repo.plate(id);
  if (!plate) {
    return (
      <Screen>
        <Heading eyebrow="Plate" title="Not found" note="It may have been deleted." />
      </Screen>
    );
  }
  const items = repo.checklist(id);

  const apply = (work: () => void) =>
    attempt(() => {
      work();
      changed();
    });

  /** Items the app ticks itself lead to the tab where they get done. */
  const openSource = (key: string) => {
    const projectId = repo.submission(plate.submissionId)?.projectId;
    if (projectId) selectProject(projectId);
    router.navigate(key === 'SUN_DIAGRAM' ? '/sun' : '/site');
  };

  const setStatus = (status: PlateStatus) => {
    const open = items.filter((i) => !i.done).length;
    const save = () => apply(() => repo.setPlateStatus(id, status));
    if (status === 'DONE' && open) confirm('Mark as done?', `${open} checklist item(s) are still unticked.`, 'Mark done', save);
    else save();
  };

  const addPhoto = (source: 'camera' | 'gallery') =>
    attempt(async () => {
      if (source === 'camera' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) {
        Alert.alert('Camera is off', 'Allow the camera to photograph your plate, or choose a photo from the gallery.', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Open settings', onPress: () => Linking.openSettings() },
        ]);
        return;
      }
      setMeta(db, 'pendingPhotoPlate', id);
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1 };
      const result = source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      if (!result.canceled) await attachImage(repo, id, result.assets[0].uri);
      setMeta(db, 'pendingPhotoPlate', null);
      changed();
    });

  return (
    <Screen>
      <Heading eyebrow={words(plate.type)} title={plate.name} note={`${plate.sheetSize} · ${plate.scale || 'no scale'}`} />
      <Chips label="Status" options={PLATE_STATUSES} value={plate.status} onChange={setStatus} />

      <Text className="mt-2 font-mono text-xs uppercase text-muted">Checklist</Text>
      {items.map((item) => (
        <CheckRow
          key={item.id}
          label={item.label}
          done={item.done}
          hint={
            item.systemKey === 'SUN_DIAGRAM'
              ? 'Ticks by itself when you save a sun diagram. Tap to open Sun.'
              : item.systemKey === 'SITE_ENTRIES'
                ? 'Ticks by itself when you add a site entry. Tap to open Site.'
                : undefined
          }
          onToggle={() => (item.systemKey ? openSource(item.systemKey) : apply(() => repo.setItemDone(item.id, !item.done)))}
          right={item.systemKey ? null :
            <Pressable
              accessibilityLabel={`Remove ${item.label}`}
              onPress={() => apply(() => repo.removeChecklistItem(item.id))}
              className="h-12 w-12 items-center justify-center">
              <Trash2 size={16} color={colors.muted} />
            </Pressable>
          }
        />
      ))}
      <View className="mt-3">
        <Field label="Add your own item" value={label} onChangeText={setLabel} placeholder="Contour lines" />
        <Button
          kind="ghost"
          icon={PlusIcon} label="Add item"
          onPress={() =>
            apply(() => {
              repo.addChecklistItem(id, label);
              setLabel('');
            })
          }
        />
      </View>

      <Text className="mb-2 mt-5 font-mono text-xs uppercase text-muted">Photos of the finished plate</Text>
      {repo.attachments(id).map((a) => (
        <Pressable
          key={a.id}
          accessibilityLabel="Plate photo. Long press to delete."
          onLongPress={() => confirm('Delete this photo?', 'It will be removed from the plate.', 'Delete', () => apply(() => repo.deleteAttachment(a.id)))}>
          <Image source={{ uri: new File(Paths.document, a.filePath).uri }} resizeMode="contain" className="mb-2 h-56 w-full rounded-md border border-line bg-card" />
        </Pressable>
      ))}
      {repo.attachments(id).length ? <Text className="font-sans text-xs text-muted">Press and hold a photo to delete it.</Text> : null}
      <Button icon={CameraIcon} label="Take photo" onPress={() => addPhoto('camera')} />
      <Button kind="ghost" icon={ImageIcon} label="Choose from gallery" onPress={() => addPhoto('gallery')} />

      <Button kind="ghost" icon={PencilIcon} label="Edit plate details" onPress={() => router.push({ pathname: '/plate-form', params: { id } })} />
      <Button
        kind="danger"
        icon={Trash2Icon} label="Delete plate"
        onPress={() =>
          confirm('Delete this plate?', 'Its checklist and photos will be deleted.', 'Delete', () => {
            router.back();
            apply(() => repo.deletePlate(id));
          })
        }
      />
    </Screen>
  );
}
