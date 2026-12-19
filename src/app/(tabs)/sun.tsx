import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { File, Paths } from 'expo-file-system';
import { router } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useRef, useState, type ComponentRef } from 'react';
import { Alert, Image, Text, useWindowDimensions, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { useApp } from '../../core/app';
import { attempt, Banner, Button, Card, Chips, confirm, Field, Heading, Screen } from '../../core/ui';
import { locationWith } from '../../site/data/device';
import { captureFix } from '../../site/domain/location';
import { clockDoubt, formatOffset, parseCoordinates, seasonDate, SEASONS } from '../../sun/domain/study';
import { SunDiagram } from '../../sun/ui/SunDiagram';
import { Step, TimeControls } from '../../sun/ui/TimeControls';

const siteLocation = locationWith(
  'Use your location for the sun study',
  'Charrette reads your location once and saves it as this project\'s site position. It stays on this phone.',
);

/** This phone's clock on that date, so daylight saving is right for the date being studied. */
const phoneOffset = (date: string) => {
  const [y, m, d] = date.split('-').map(Number);
  return -new Date(y, m - 1, d, 12).getTimezoneOffset();
};
const nowAt = (offset: number) => {
  const at = new Date(Date.now() + offset * 60_000).toISOString();
  return { date: at.slice(0, 10), time: at.slice(11, 16) };
};

export default function Sun() {
  const { project, sun, site, changed } = useApp();
  const { width } = useWindowDimensions();
  const view = useRef<ComponentRef<typeof View>>(null);
  const [when, setWhen] = useState(() => nowAt(-new Date().getTimezoneOffset()));
  /** Set only when the site is in another time zone than the phone. */
  const [ownOffset, setOwnOffset] = useState<number | null>(null);
  const [typed, setTyped] = useState('');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!project) {
    return (
      <Screen>
        <Heading eyebrow="Sun study" title="Sun" note="Create a project first." />
        <Button label="+ New project" onPress={() => router.push('/project-form')} />
      </Screen>
    );
  }

  const offset = ownOffset ?? phoneOffset(when.date);
  const entry = site.entries(project.id).find((e) => e.lat !== null && e.lng !== null);
  const saved = project.siteLat !== null && project.siteLng !== null;
  const place = saved ? { lat: project.siteLat!, lng: project.siteLng! } : entry ? { lat: entry.lat!, lng: entry.lng! } : null;

  const setSite = (at: { lat: number; lng: number }) => {
    sun.setSite(project.id, at.lat, at.lng);
    setEditing(false);
    setTyped('');
    changed();
  };
  const useHere = () =>
    attempt(async () => {
      setBusy(true);
      try {
        const fix = await captureFix(siteLocation, 20_000);
        if (fix) setSite(fix);
        else Alert.alert('No location', 'Charrette could not get your location. Check that location is on and allowed, or type the coordinates.');
      } finally {
        setBusy(false);
      }
    });
  const useTyped = () =>
    attempt(() => {
      const at = parseCoordinates(typed);
      if (!at) throw new Error('Type the latitude and longitude like this: 13.6218, 123.1948');
      setSite(at);
    });

  const position = (
    <View className="mb-3">
      <Button label={busy ? 'Finding your location…' : 'Use my location'} onPress={() => (busy ? undefined : useHere())} />
      <View className="mt-3">
        <Field label="Or type latitude, longitude" value={typed} onChangeText={setTyped} placeholder="13.6218, 123.1948" />
        <Button kind="ghost" label="Use these coordinates" onPress={useTyped} />
      </View>
    </View>
  );

  if (!place) {
    return (
      <Screen>
        <Heading eyebrow="Sun study" title="Sun" note="Where is the site? The sun's path depends on it." />
        {position}
      </Screen>
    );
  }

  const year = Number(when.date.slice(0, 4));
  const season = SEASONS.find((s) => seasonDate(s, year, offset) === when.date) ?? '';
  const study = { ...place, ...when, offset };

  const pickDate = () => {
    const [y, m, d] = when.date.split('-').map(Number);
    DateTimePickerAndroid.open({
      value: new Date(y, m - 1, d, 12),
      mode: 'date',
      onValueChange: (_event, value) => {
        const local = Date.UTC(value.getFullYear(), value.getMonth(), value.getDate());
        setWhen((w) => ({ ...w, date: new Date(local).toISOString().slice(0, 10) }));
      },
    });
  };

  const save = () =>
    attempt(async () => {
      const uri = await captureRef(view, { format: 'png', quality: 1, result: 'tmpfile' });
      sun.addSnapshot({ projectId: project.id, ...place, ...when, utcOffsetMinutes: offset, png: new File(uri).bytesSync() });
      changed();
      Alert.alert('Saved to the project', '"Sun diagram present" is now ticked on its Site Analysis plates.');
    });

  return (
    <Screen>
      <Heading eyebrow="Sun study" title="Sun" note={project.name} />

      <Card onPress={() => setEditing(!editing)}>
        <View className="p-3">
          <Text className="font-mono text-xs uppercase text-muted">Site position · tap to change</Text>
          <Text className="font-sans text-ink">{place.lat.toFixed(4)}, {place.lng.toFixed(4)}</Text>
          {saved ? null : <Text className="font-sans text-xs text-accent">From your latest site entry with a place</Text>}
        </View>
      </Card>
      {editing ? position : null}

      <Chips label={`Presets ${year}`} options={SEASONS} value={season} onChange={(s) => setWhen((w) => ({ ...w, date: seasonDate(s, year, offset) }))} />
      <View className="mb-3 flex-row gap-2">
        <View className="flex-1"><Button kind="ghost" label={when.date} onPress={pickDate} /></View>
        <View className="flex-1"><Button kind="ghost" label="Now" onPress={() => setWhen(nowAt(ownOffset ?? -new Date().getTimezoneOffset()))} /></View>
      </View>
      <TimeControls {...when} onChange={setWhen} />
      <View className="my-3 flex-row items-center gap-2">
        <Step label="−15" onPress={() => setOwnOffset(Math.max(-720, offset - 15))} />
        <Text className="flex-1 text-center font-mono text-xs text-muted">
          Site clock {formatOffset(offset)}{ownOffset === null ? ' (this phone)' : ' (set by you)'}
        </Text>
        <Step label="+15" onPress={() => setOwnOffset(Math.min(840, offset + 15))} />
        {ownOffset === null ? null : <Step label="Reset" onPress={() => setOwnOffset(null)} />}
      </View>
      {clockDoubt(place.lng, offset) ? (
        <Banner text="This clock does not fit the site's longitude. Set the site clock to the site's own time zone, or the sun will be wrong." />
      ) : null}

      <Button
        label="See it through the camera"
        onPress={() => router.push({ pathname: '/sun/camera', params: { lat: place.lat, lng: place.lng, date: when.date, time: when.time, offset } })}
      />
      <View className="my-4">
        <SunDiagram ref={view} study={study} title={project.name} place={project.locationLabel} width={width - 32} />
      </View>
      <Button label="Save diagram to project" onPress={save} />

      {sun.snapshots(project.id).map((s) => (
        <View key={s.id} className="mt-4">
          <Card>
            <View className="flex-row gap-3 p-3">
              <Image source={{ uri: new File(Paths.document, s.filePath).uri }} resizeMode="contain" className="h-32 w-20 bg-paper" />
              <View className="flex-1">
                <Text className="font-sans text-ink">{s.date} · {s.time}</Text>
                <Text className="font-mono text-xs text-muted">{formatOffset(s.utcOffsetMinutes)} · {s.lat.toFixed(4)}, {s.lng.toFixed(4)}</Text>
                <View className="flex-row gap-2">
                  <View className="flex-1">
                    <Button
                      kind="ghost"
                      label="Share"
                      onPress={() => attempt(() => Sharing.shareAsync(new File(Paths.document, s.filePath).uri, { mimeType: 'image/png', dialogTitle: 'Sun diagram' }))}
                    />
                  </View>
                  <View className="flex-1">
                    <Button
                      kind="danger"
                      label="Delete"
                      onPress={() =>
                        confirm('Delete this diagram?', 'It will be removed from the project.', 'Delete', () => {
                          sun.deleteSnapshot(s.id);
                          changed();
                        })
                      }
                    />
                  </View>
                </View>
              </View>
            </View>
          </Card>
        </View>
      ))}
    </Screen>
  );
}
