import { MicIcon, SquareIcon } from 'lucide-react-native';
import { RecordingPresets, requestRecordingPermissionsAsync, getRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import { File } from 'expo-file-system';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Text } from 'react-native';
import { useApp } from '../../core/app';
import { attempt, Button, Heading, Screen } from '../../core/ui';
import { deviceLocation, explain, offerSettings } from '../../site/data/device';
import { captureFix, type Fix } from '../../site/domain/location';

const MAX_MS = 10 * 60_000;

export default function Record() {
  const { projectId } = useLocalSearchParams<{ projectId: string }>();
  const { site, changed } = useApp();
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const state = useAudioRecorderState(recorder, 500);
  const [recording, setRecording] = useState(false);
  const active = useRef(false);
  const fix = useRef<Promise<Fix | null>>(Promise.resolve(null));

  const start = () =>
    attempt(async () => {
      let permission = await getRecordingPermissionsAsync();
      if (!permission.granted && permission.canAskAgain) {
        if (!(await explain('Record voice notes', 'Charrette uses the microphone only while you record a site note. Recordings stay on this phone.'))) return;
        permission = await requestRecordingPermissionsAsync();
      }
      if (!permission.granted) {
        offerSettings('Microphone is off', 'Allow the microphone to record voice notes. You can still add text notes.');
        return;
      }
      fix.current = captureFix(deviceLocation);
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      active.current = true;
      setRecording(true);
    });

  const stop = useCallback(
    () =>
      attempt(async () => {
        if (!active.current) return;
        active.current = false;
        await recorder.stop();
        setRecording(false);
        if (!recorder.uri) throw new Error('Nothing was recorded.');
        const id = site.addEntry({
          projectId,
          type: 'VOICE',
          note: '',
          tags: [],
          media: { bytes: new File(recorder.uri).bytesSync(), extension: recorder.uri.split('.').pop() ?? 'm4a' },
        });
        changed();
        router.replace(`/site/${id}`);
        fix.current.then((found) => {
          if (!found) return;
          site.setFix(id, found);
          changed();
        });
      }),
    [recorder, site, projectId, changed],
  );

  // Leaving the app ends the recording and saves it, rather than risking losing it.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => next === 'background' && stop());
    return () => sub.remove();
  }, [stop]);

  useEffect(() => {
    if (recording && state.durationMillis >= MAX_MS) stop();
  }, [recording, state.durationMillis, stop]);

  const seconds = Math.floor((state.durationMillis ?? 0) / 1000);
  return (
    <Screen>
      <Heading eyebrow="Voice note" title={recording ? 'Recording' : 'Ready'} note="Up to 10 minutes. Stop to save." />
      {recording ? (
        <Text className="my-6 text-center font-mono text-3xl text-accent">
          {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
        </Text>
      ) : null}
      {recording ? <Button icon={SquareIcon} label="Stop and save" onPress={stop} /> : <Button icon={MicIcon} label="Start recording" onPress={start} />}
      {recording ? <Text className="mt-3 font-sans text-muted">Stop before going back, or this recording is lost.</Text> : null}
    </Screen>
  );
}
