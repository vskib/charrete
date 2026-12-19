import { Pressable, Text, View } from 'react-native';
import { Row } from '../../core/ui';
import { shift } from '../domain/study';

const STEPS = [[-60, '−1 hour'], [-10, '−10 min'], [10, '+10 min'], [60, '+1 hour']] as const;

export function TimeControls({ date, time, onChange }: { date: string; time: string; onChange: (next: { date: string; time: string }) => void }) {
  return (
    <View>
      <Text className="mb-1 text-center font-sansbold text-2xl text-ink">{time}</Text>
      <Row>
        {STEPS.map(([by, label]) => <Step key={by} label={label} onPress={() => onChange(shift(date, time, by))} />)}
      </Row>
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
