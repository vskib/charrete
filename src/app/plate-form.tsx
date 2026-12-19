import { SaveIcon } from 'lucide-react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text } from 'react-native';
import { useApp } from '../core/app';
import { PLATE_TYPES, SHEET_SIZES, type PlateType } from '../core/models';
import { attempt, Button, Chips, Field, Screen } from '../core/ui';

export default function PlateForm() {
  const { id, submissionId } = useLocalSearchParams<{ id?: string; submissionId?: string }>();
  const { repo, changed } = useApp();
  const existing = id ? repo.plate(id) : undefined;
  const [name, setName] = useState(existing?.name ?? '');
  const [sheetSize, setSheetSize] = useState(existing?.sheetSize ?? 'A1');
  const [scale, setScale] = useState(existing?.scale ?? '1:100');
  const [type, setType] = useState<PlateType>(existing?.type ?? 'FLOOR_PLAN');

  const save = () =>
    attempt(() => {
      repo.savePlate({ id: existing?.id, submissionId: existing?.submissionId ?? submissionId!, name, sheetSize, scale, type });
      changed();
      router.back();
    });

  return (
    <Screen>
      <Stack.Screen options={{ title: existing ? 'Edit plate' : 'New plate' }} />
      <Field label="Plate name" value={name} onChangeText={setName} placeholder="Site development plan" />
      <Chips label="Sheet size" options={SHEET_SIZES} value={sheetSize} onChange={setSheetSize} />
      <Field label="Or type another size" value={sheetSize} onChangeText={setSheetSize} />
      <Field label="Scale" value={scale} onChangeText={setScale} />
      <Chips label="Kind of drawing" options={PLATE_TYPES} value={type} onChange={setType} />
      <Text className="font-sans text-xs text-muted">A site analysis plate also checks for site entries and a sun diagram.</Text>
      <Button icon={SaveIcon} label="Save plate" onPress={save} />
    </Screen>
  );
}
