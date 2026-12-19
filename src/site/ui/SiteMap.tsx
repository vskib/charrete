import { DownloadIcon, Trash2Icon } from 'lucide-react-native';
import { Camera, Map, Marker, OfflineManager, TransformRequestManager, type MapRef } from '@maplibre/maplibre-react-native';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, Text, useWindowDimensions, View } from 'react-native';
import type { SiteEntry } from '../../core/models';
import { attempt, Button, confirm } from '../../core/ui';
import { ENTRY_ICON } from './entryIcon';
import { MAX_DOWNLOAD_BYTES, planDownload } from '../domain/tiles';

const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
const NAGA: [number, number] = [123.19, 13.62];

// The tile provider asks apps to identify themselves.
TransformRequestManager.addHeader({ name: 'User-Agent', value: 'Charrette/0.3 (studio site journal for Android)' });

export function SiteMap({ entries }: { entries: SiteEntry[] }) {
  // Never the whole height, so there is always room to scroll past the map.
  const height = Math.max(220, Math.min(useWindowDimensions().height * 0.5, 560));
  const map = useRef<MapRef>(null);
  const [saved, setSaved] = useState(0);
  const [progress, setProgress] = useState<string | null>(null);
  const placed = entries.filter((e) => e.lat !== null && e.lng !== null);
  const center: [number, number] = placed.length ? [placed[0].lng!, placed[0].lat!] : NAGA;
  const refresh = () => OfflineManager.getPacks().then((packs) => setSaved(packs.length), () => {});
  useEffect(() => void refresh(), []);

  const saveArea = () =>
    attempt(async () => {
      const bounds = await map.current!.getBounds();
      const plan = planDownload(bounds, await map.current!.getZoom());
      if (!plan) {
        Alert.alert('Area too large', 'Zoom in closer to your site, then save again.');
        return;
      }
      setProgress('Starting…');
      await OfflineManager.createPack(
        { mapStyle: STYLE_URL, bounds, minZoom: plan.minZoom, maxZoom: plan.maxZoom },
        (pack, status) => {
          if (status.completedResourceSize > MAX_DOWNLOAD_BYTES) {
            OfflineManager.deletePack(pack.id).then(refresh);
            setProgress(null);
            Alert.alert('Area too large', 'This download passed 50 MB and was removed. Zoom in and try again.');
            return;
          }
          const done = status.state === 'complete';
          setProgress(done ? null : `Saving map: ${Math.round(status.percentage)}%`);
          if (done) refresh();
        },
        (_pack, error) => setProgress(`Map download problem: ${error.message}`),
      );
    });

  const clear = () =>
    confirm('Delete saved map areas?', 'The map will need a connection again. Your entries are not affected.', 'Delete', () =>
      attempt(async () => {
        for (const pack of await OfflineManager.getPacks()) await OfflineManager.deletePack(pack.id);
        setProgress(null);
        await refresh();
      }),
    );

  return (
    <View>
      <View className="overflow-hidden rounded-md border border-line" style={{ height }}>
        <Map ref={map} style={{ flex: 1 }} mapStyle={STYLE_URL}>
          <Camera initialViewState={{ center, zoom: placed.length ? 15 : 12 }} />
          {placed.map((e) => {
            const Icon = ENTRY_ICON[e.type];
            return (
            <Marker key={e.id} id={e.id} lngLat={[e.lng!, e.lat!]}>
              <Pressable accessibilityLabel={`${e.type} entry`} onPress={() => router.push(`/site/${e.id}`)} className="h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-accent">
                <Icon size={16} color="white" />
              </Pressable>
            </Marker>
            );
          })}
        </Map>
      </View>
      <Text className="mt-1 font-sans text-xs text-muted">
        Map: OpenFreeMap, © OpenMapTiles, data from OpenStreetMap. {entries.length - placed.length} without a location.
      </Text>
      {progress ? <Text className="mt-1 font-mono text-xs text-accent">{progress}</Text> : null}
      <Button kind="ghost" icon={DownloadIcon} label="Save this area for offline" onPress={saveArea} />
      {saved ? <Button kind="ghost" icon={Trash2Icon} label={`Delete saved areas (${saved})`} onPress={clear} /> : null}
    </View>
  );
}
