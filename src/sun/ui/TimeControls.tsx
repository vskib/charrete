import { Pressable, Text, View } from 'react-native';
import { shift } from '../domain/study';

const STEPS = [[-60, '−1 h'], [-10, '−10 m'], [10, '+10 m'], [60, '+1 h']] as const;

export function TimeControls({ date, time, onChange }: { date: string; time: string; onChange: (next: { date: string; time: string }) => void }) {
  return (
    <View className="flex-row items-center gap-2">
      {STEPS.slice(0, 2).map(([by, label]) => <Step key={by} label={label} onPress={() => onChange(shift(date, time, by))} />)}
      <Text className="flex-1 text-center font-sansbold text-xl text-ink">{time}</Text>
      {STEPS.slice(2).map(([by, label]) => <Step key={by} label={label} onPress={() => onChange(shift(date, time, by))} />)}
    </View>
  );
}

export function Step({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className="min-h-12 min-w-12 items-center justify-center rounded-md border border-line bg-card px-2 active:opacity-70">
      <Text className="font-mono text-xs text-ink">{label}</Text>
    </Pressable>
  );
}
