import { SaveIcon, Undo2Icon } from 'lucide-react-native';
import { File, Paths } from 'expo-file-system';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useApp } from '../../../core/app';
import { attempt, Button, Chips, Field, Heading, Screen } from '../../../core/ui';
import { parseSketch, type Point, type SketchItem } from '../../../site/domain/sketch';
import { SketchView, useAspect } from '../../../site/ui/SketchView';

const TOOLS = ['ARROW', 'DIMENSION', 'LABEL'] as const;

function Editor({ id, uri, initial }: { id: string; uri: string; initial: SketchItem[] }) {
  const { site, changed } = useApp();
  const window = useWindowDimensions();
  const { bottom, left, right } = useSafeAreaInsets();
  const aspect = useAspect(uri);
  // Fits the photo on screen without scrolling, so dragging draws instead of scrolls.
  const width = Math.min(window.width - left - right - 16, Math.max(window.height - 320, 240) * aspect);
  const height = width / aspect;
  const [tool, setTool] = useState<(typeof TOOLS)[number]>('ARROW');
  const [text, setText] = useState('');
  const [items, setItems] = useState(initial);
  const [start, setStart] = useState<Point | null>(null);
  const [end, setEnd] = useState<Point | null>(null);

  const clamp = (n: number) => Math.min(1, Math.max(0, n));
  const point = (e: { nativeEvent: { locationX: number; locationY: number } }): Point => [
    clamp(e.nativeEvent.locationX / width),
    clamp(e.nativeEvent.locationY / height),
  ];

  const finish = (to: Point) => {
    setStart(null);
    setEnd(null);
    if (!start) return;
    const caption = text.trim();
    if (tool === 'LABEL') {
      if (caption) setItems([...items, { kind: 'label', at: to, text: caption }]);
      return;
    }
    if (Math.hypot((to[0] - start[0]) * width, (to[1] - start[1]) * height) < 20) return;
    setItems([...items, tool === 'ARROW' ? { kind: 'arrow', from: start, to } : { kind: 'dimension', from: start, to, text: caption || '?' }]);
  };

  const preview: SketchItem[] = start && end && tool !== 'LABEL' ? [{ kind: 'arrow', from: start, to: end }] : [];
  const hint = tool === 'LABEL' ? 'Type the label, then tap the photo.' : tool === 'DIMENSION' ? 'Type the measurement, then drag between the two ends.' : 'Drag on the photo to draw an arrow.';

  return (
    <View className="flex-1 bg-paper" style={{ paddingBottom: bottom }}>
    <ScrollView className="flex-1" scrollEnabled={!start} contentContainerStyle={{ paddingTop: 8, paddingLeft: left + 8, paddingRight: right + 8, paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
      <Chips label="Tool" options={TOOLS} value={tool} onChange={setTool} />
      {tool === 'ARROW' ? null : <Field label={tool === 'LABEL' ? 'Label text' : 'Measurement'} value={text} onChangeText={setText} placeholder={tool === 'LABEL' ? 'drainage' : '3.50 m'} />}
      <Text className="mb-2 font-sans text-muted">{hint}</Text>
      <View
        style={{ width, height, alignSelf: 'center' }}
        onStartShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(e) => {
          const at = point(e);
          setStart(at);
          setEnd(at);
        }}
        onResponderMove={(e) => setEnd(point(e))}
        onResponderRelease={(e) => finish(point(e))}>
        {/* Touches go to the wrapper, so positions are measured from the photo's corner. */}
        <View pointerEvents="none">
          <SketchView uri={uri} items={[...items, ...preview]} width={width} />
        </View>
      </View>
      <Button kind="ghost" icon={Undo2Icon} label="Undo" onPress={() => setItems(items.slice(0, -1))} />
      <Button
        icon={SaveIcon} label="Save sketch"
        onPress={() =>
          attempt(() => {
            site.setSketch(id, JSON.stringify(items));
            changed();
            router.replace(`/site/${id}`);
          })
        }
      />
    </ScrollView>
    </View>
  );
}

export default function Sketch() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { site } = useApp();
  const entry = site.entry(id);
  if (!entry?.filePath) {
    return (
      <Screen>
        <Heading eyebrow="Sketch" title="Not found" note="It may have been deleted." />
      </Screen>
    );
  }
  return <Editor id={id} uri={new File(Paths.document, entry.filePath).uri} initial={parseSketch(entry.sketch)} />;
}
