import { PlusIcon } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, Field } from '../../core/ui';
import { normalizeTags, PRESET_TAGS } from '../domain/sheet';

export function TagChip({ tag, selected, onPress }: { tag: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      className={`min-h-10 justify-center rounded-md border px-3 ${selected ? 'border-accent bg-accent' : 'border-line bg-card'}`}>
      <Text className={`font-mono text-xs ${selected ? 'text-white' : 'text-ink'}`}>{tag}</Text>
    </Pressable>
  );
}

export function TagPicker({ value, onChange }: { value: string[]; onChange: (tags: string[]) => void }) {
  const [own, setOwn] = useState('');
  const all = normalizeTags([...PRESET_TAGS, ...value]);
  return (
    <View className="mb-3">
      <Text className="mb-1 font-mono text-xs uppercase text-muted">Themes</Text>
      <View className="mb-3 flex-row flex-wrap gap-2">
        {all.map((tag) => (
          <TagChip
            key={tag}
            tag={tag}
            selected={value.includes(tag)}
            onPress={() => onChange(value.includes(tag) ? value.filter((t) => t !== tag) : [...value, tag])}
          />
        ))}
      </View>
      <Field label="Own theme" value={own} onChangeText={setOwn} placeholder="flooding" />
      {own.trim() ? (
        <Button
          kind="ghost"
          icon={PlusIcon} label="Add theme"
          onPress={() => {
            onChange(normalizeTags([...value, own]));
            setOwn('');
          }}
        />
      ) : null}
    </View>
  );
}
