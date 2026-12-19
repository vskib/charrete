import { Check, EyeIcon, EyeOffIcon, TriangleAlert, type LucideIcon } from 'lucide-react-native';
import { BottomTabBarHeightContext } from 'expo-router/js-tabs';
import { Children, useContext, useEffect, useState, type ReactNode } from 'react';
import { Alert, Keyboard, Pressable, ScrollView, Text, TextInput, useWindowDimensions, View, type TextInputProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import { words } from './words';

export const colors = { paper: '#F6F4EE', card: '#FBFAF6', ink: '#222624', muted: '#6B6F6A', line: '#DEDBD0', accent: '#B04125' };

/** Current time, refreshed so countdowns stay honest. */
export function useNow(everyMs = 30_000) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTick((t) => t + 1), everyMs);
    return () => clearInterval(timer);
  }, [everyMs]);
  return Date.now();
}

const MAX_CONTENT = 640;
const MARGIN = 16;

/** Width available inside a Screen: the whole phone, or a readable column on tablets and foldables. */
export function useContentWidth() {
  const { width } = useWindowDimensions();
  const { left, right } = useSafeAreaInsets();
  return Math.min(width - left - right, MAX_CONTENT) - 2 * MARGIN;
}

function useKeyboardHeight() {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const subs = [
      Keyboard.addListener('keyboardDidShow', (e) => setHeight(e.endCoordinates.height)),
      Keyboard.addListener('keyboardDidHide', () => setHeight(0)),
    ];
    return () => subs.forEach((s) => s.remove());
  }, []);
  return height;
}

/** Scrolling page that keeps clear of notches, gesture bars and the keyboard on any screen size. */
export function Screen({ children }: { children: ReactNode }) {
  const { bottom, left, right } = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  // The tab bar already sits above the phone's own buttons; other pages must stop there themselves.
  const inTabs = useContext(BottomTabBarHeightContext) !== undefined;
  return (
    <View className="flex-1 bg-paper" style={{ paddingLeft: left, paddingRight: right, paddingBottom: inTabs ? 0 : bottom }}>
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ width: '100%', maxWidth: MAX_CONTENT, alignSelf: 'center', padding: MARGIN, paddingBottom: 32 + keyboard }}
        keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
    </View>
  );
}

/** Side-by-side controls that share the width, and wrap when the screen is narrow or the text is large. */
export function Row({ children }: { children: ReactNode }) {
  return (
    <View className="flex-row flex-wrap gap-2">
      {Children.toArray(children).map((child, i) => <View key={i} className="grow">{child}</View>)}
    </View>
  );
}

export function Heading({ eyebrow, title, note }: { eyebrow: string; title: string; note?: string }) {
  return (
    <View className="mb-4">
      <View className="flex-row items-center gap-3">
        <Text className="font-mono text-xs uppercase text-muted">{eyebrow}</Text>
        <View className="h-px flex-1 bg-line" />
      </View>
      <Text className="mt-2 font-sansbold text-3xl text-ink">{title}</Text>
      {note ? <Text className="font-sans text-muted">{note}</Text> : null}
    </View>
  );
}

export function Card({ children, onPress }: { children: ReactNode; onPress?: () => void }) {
  const className = 'mb-3 overflow-hidden rounded-md border border-line bg-card';
  return onPress ? (
    <Pressable accessibilityRole="button" onPress={onPress} className={`${className} active:opacity-70`}>
      {children}
    </Pressable>
  ) : (
    <View className={className}>{children}</View>
  );
}

/** `stacked` puts the icon above the label, for narrow buttons side by side. */
export function Button({ label, icon: Icon, stacked, onPress, kind = 'primary' }: { label: string; icon?: LucideIcon; stacked?: boolean; onPress: () => void; kind?: 'primary' | 'ghost' | 'danger' }) {
  const box = { primary: 'bg-accent border-accent', ghost: 'border-line bg-card', danger: 'border-accent' }[kind];
  const text = kind === 'primary' ? 'text-white' : kind === 'danger' ? 'text-accent' : 'text-ink';
  const tint = { primary: 'white', ghost: colors.ink, danger: colors.accent }[kind];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      className={`mt-2 min-h-12 items-center justify-center rounded-lg border px-3 active:opacity-70 ${stacked ? 'gap-1 py-2' : 'flex-row gap-2'} ${box}`}>
      {Icon ? <Icon size={stacked ? 22 : 18} color={tint} /> : null}
      <Text className={`shrink text-center font-sansbold ${text}`}>{label}</Text>
    </Pressable>
  );
}

/** A password box (secureTextEntry) gets an eye button that shows or hides what was typed. */
export function Field({ label, hint, secureTextEntry, ...input }: { label: string; hint?: string } & TextInputProps) {
  const [shown, setShown] = useState(false);
  const Eye = shown ? EyeOffIcon : EyeIcon;
  return (
    <View className="mb-3">
      <Text className="mb-1 font-mono text-xs uppercase text-muted">{label}</Text>
      <View>
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={colors.muted}
          className={`min-h-12 rounded-md border border-line bg-card pl-3 font-sans text-ink ${secureTextEntry ? 'pr-12' : 'pr-3'}`}
          {...(secureTextEntry ? { autoCapitalize: 'none', autoCorrect: false } : null)}
          secureTextEntry={secureTextEntry && !shown}
          {...input}
        />
        {secureTextEntry ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={shown ? 'Hide password' : 'Show password'}
            onPress={() => setShown(!shown)}
            className="absolute bottom-0 right-0 top-0 w-12 items-center justify-center active:opacity-70">
            <Eye size={20} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>
      {hint ? <Text className="mt-1 font-sans text-xs text-muted">{hint}</Text> : null}
    </View>
  );
}

export function Chips<T extends string>({ label, options, value, onChange }: { label: string; options: readonly T[]; value: string; onChange: (v: T) => void }) {
  return (
    <View className="mb-3">
      <Text className="mb-1 font-mono text-xs uppercase text-muted">{label}</Text>
      <View className="flex-row flex-wrap gap-2">
        {options.map((option) => (
          <Pressable
            key={option}
            accessibilityRole="radio"
            accessibilityState={{ selected: option === value }}
            onPress={() => onChange(option)}
            className={`min-h-10 justify-center rounded-md border px-3 ${option === value ? 'border-accent bg-accent' : 'border-line bg-card'}`}>
            <Text className={`font-mono text-xs ${option === value ? 'text-white' : 'text-ink'}`}>{words(option)}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export function CheckRow({ label, hint, done, onToggle, right }: { label: string; hint?: string; done: boolean; onToggle: () => void; right?: ReactNode }) {
  return (
    <View className="min-h-12 flex-row items-center border-b border-line">
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: done }} onPress={onToggle} className="min-h-12 flex-1 flex-row items-center gap-3">
        <View className={`h-6 w-6 items-center justify-center rounded border ${done ? 'border-accent bg-accent' : 'border-muted'}`}>
          {done ? <Check size={16} color="white" /> : null}
        </View>
        <View className="flex-1">
          <Text className={`font-sans ${done ? 'text-muted line-through' : 'text-ink'}`}>{label}</Text>
          {hint ? <Text className="font-sans text-xs text-muted">{hint}</Text> : null}
        </View>
      </Pressable>
      {right}
    </View>
  );
}

export function Banner({ text, onPress }: { text: string; onPress?: () => void }) {
  return (
    <Pressable accessibilityRole="alert" onPress={onPress} className="mb-3 flex-row items-center gap-2 rounded-md border border-accent bg-card p-3">
      <TriangleAlert size={18} color={colors.accent} />
      <Text className="flex-1 font-sans text-accent">{text}</Text>
    </Pressable>
  );
}

export function ProgressRing({ done, total }: { done: number; total: number }) {
  const r = 24;
  const length = 2 * Math.PI * r;
  return (
    <View accessibilityLabel={`${done} of ${total} plates done`} className="h-14 w-14 items-center justify-center">
      <Svg width={56} height={56} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={28} cy={28} r={r} stroke={colors.line} strokeWidth={2} fill="none" />
        <Circle cx={28} cy={28} r={r} stroke={colors.accent} strokeWidth={2} fill="none" strokeDasharray={`${total ? (done / total) * length : 0} ${length}`} />
      </Svg>
      <Text maxFontSizeMultiplier={1.2} className="font-mono text-xs text-ink">{done}/{total}</Text>
    </View>
  );
}

/** Decorative line drawings for project cards: an axonometric block and a house elevation. */
export function Drawing({ variant }: { variant: number }) {
  const stroke = { stroke: colors.muted, strokeWidth: 1, fill: 'none' } as const;
  return (
    <View className={variant % 2 ? 'bg-paper' : 'bg-wash'}>
      <Svg width="100%" height={90} viewBox="0 0 300 90">
        {[30, 90, 150, 210, 270].map((x) => (
          <Line key={x} x1={x} y1={0} x2={x} y2={90} stroke={colors.line} strokeWidth={0.5} />
        ))}
        {variant % 2 ? (
          <>
            <Path d="M110 72 V42 L150 18 L190 42 V72" {...stroke} />
            <Path d="M100 48 L150 14 L200 48" {...stroke} />
            <Rect x={141} y={50} width={18} height={22} {...stroke} />
            <Rect x={118} y={48} width={14} height={13} {...stroke} />
            <Rect x={168} y={48} width={14} height={13} {...stroke} />
          </>
        ) : (
          <>
            <Path d="M90 40 L150 14 L215 34 L155 62 Z" {...stroke} />
            <Path d="M90 40 V54 L155 78 L215 48 V34 M155 62 V78" {...stroke} />
            <Path d="M102 45 V58 M114 49 V63 M126 54 V67 M138 58 V72 M170 58 V71 M185 51 V64 M200 44 V56" {...stroke} />
          </>
        )}
        <Line x1={40} y1={74} x2={260} y2={74} stroke={colors.muted} strokeWidth={1} strokeDasharray="4 3" />
        <Path d="M60 72 V60 M52 62 L60 46 L68 62 Z M242 72 V62 M235 64 L242 50 L249 64 Z" {...stroke} />
      </Svg>
    </View>
  );
}

export function confirm(title: string, message: string, action: string, onConfirm: () => void) {
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: action, style: 'destructive', onPress: onConfirm },
  ]);
}

/** Runs an action and shows its error instead of failing silently. */
export async function attempt(work: () => unknown) {
  try {
    await work();
    return true;
  } catch (e) {
    Alert.alert('That did not work', e instanceof Error ? e.message : String(e));
    return false;
  }
}
