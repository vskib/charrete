import { CameraView, useCameraPermissions } from 'expo-camera';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Text, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, G, Polyline, Text as Label } from 'react-native-svg';
import SunSensors, { type Orientation } from '../../../modules/sun-sensors';
import { Banner, Button, Heading, Screen } from '../../core/ui';
import { explain, offerSettings } from '../../site/data/device';
import { compassState, facing, project, type CompassState } from '../../sun/domain/overlay';
import { sunPosition, type SunPosition } from '../../sun/domain/solar';
import { dayPath, formatOffset, seasonDate, toUtc } from '../../sun/domain/study';
import { TimeControls } from '../../sun/ui/TimeControls';

/** Typical main camera, used only when the phone does not report its lens. */
const USUAL_FOCAL_RATIO = 0.75;

const MESSAGE: Record<CompassState, string | null> = {
  waiting: 'Starting the compass…',
  unusable: 'The compass needs calibrating, so the sun path is hidden. Move the phone in a figure 8 a few times.',
  disturbed: 'Something magnetic or metal is nearby, so the path may be far off. Step away from cars, steel and magnets.',
  weak: 'Compass accuracy is low, so the path may be off by 10° or more. Move the phone in a figure 8.',
  good: null,
};

export default function SunCamera() {
  const params = useLocalSearchParams<{ lat: string; lng: string; date: string; time: string; offset: string }>();
  const [lat, lng, offset] = [Number(params.lat), Number(params.lng), Number(params.offset)];
  const [when, setWhen] = useState({ date: params.date, time: params.time });
  const [permission, request] = useCameraPermissions();
  const [reading, setReading] = useState<Orientation | null>(null);
  const { width } = useWindowDimensions();
  const height = (width * 4) / 3;

  const [phone] = useState(() => ({ compass: SunSensors.hasCompass(), focal: SunSensors.focalRatio() }));
  const utc = toUtc(when.date, when.time, offset);
  const declination = useMemo(() => SunSensors.declination(lat, lng, Date.now()), [lat, lng]);

  useEffect(() => {
    if (!phone.compass || !permission?.granted) return;
    const sub = SunSensors.addListener('onOrientation', setReading);
    return () => sub.remove();
  }, [phone, permission?.granted]);

  const year = Number(when.date.slice(0, 4));
  const paths = useMemo(
    () => ({
      day: dayPath(when.date, offset, lat, lng),
      seasons: (['JUNE_SOLSTICE', 'MARCH_EQUINOX', 'DECEMBER_SOLSTICE'] as const).map((s) => dayPath(seasonDate(s, year, offset), offset, lat, lng)),
      horizon: Array.from({ length: 73 }, (_, i) => ({ azimuth: i * 5, altitude: 0 })),
    }),
    [when.date, year, offset, lat, lng],
  );

  if (!phone.compass) {
    return (
      <Screen>
        <Heading eyebrow="Sun path" title="No compass" note="This phone has no compass, so the path cannot be lined up with the camera. The diagram in the Sun tab still works." />
      </Screen>
    );
  }
  if (!permission?.granted) {
    const allow = async () => {
      if (permission && !permission.canAskAgain) {
        offerSettings('Camera is off', 'Allow the camera to see the sun path over your site.');
      } else if (await explain('Show the sun path over your site', 'Charrette uses the camera only to show the view behind the sun path. Nothing is recorded or saved.')) {
        await request();
      }
    };
    return (
      <Screen>
        <Heading eyebrow="Sun path" title="Camera view" note="Point your phone at the sky to see where the sun goes. The diagram in the Sun tab works without the camera." />
        <Button label="Allow the camera" onPress={allow} />
      </Screen>
    );
  }

  const state = compassState(reading);
  const visible = reading && state !== 'unusable' ? reading : null;
  const lens = { focal: (phone.focal ?? USUAL_FOCAL_RATIO) * height, width, height };
  const spot = (sun: SunPosition) => (visible ? project(sun, visible.matrix, declination, lens) : null);
  /** Splits a path where it passes behind the camera or below the horizon. */
  const lines = (points: SunPosition[]) => {
    const out: string[][] = [[]];
    for (const p of points) {
      const at = p.altitude >= 0 ? spot(p) : null;
      if (at) out[out.length - 1].push(`${at.x.toFixed(0)},${at.y.toFixed(0)}`);
      else if (out[out.length - 1].length) out.push([]);
    }
    return out.filter((l) => l.length > 1).map((l) => l.join(' '));
  };
  const sun = sunPosition(utc, lat, lng);
  const sunAt = sun.altitude >= 0 ? spot(sun) : null;
  const looking = visible ? facing(visible.matrix, declination) : null;

  return (
    <Screen>
      {MESSAGE[state] ? <Banner text={MESSAGE[state]} /> : null}
      <View className="-mx-4 overflow-hidden" style={{ width, height }}>
        <CameraView style={{ width, height }} facing="back" ratio="4:3" zoom={0} />
        <Svg width={width} height={height} style={{ position: 'absolute' }} pointerEvents="none">
          {lines(paths.horizon).map((points, i) => <Polyline key={`h${i}`} points={points} stroke="white" strokeWidth={1} fill="none" />)}
          {paths.seasons.flatMap((path, s) =>
            lines(path).map((points, i) => <Polyline key={`${s}-${i}`} points={points} stroke="white" strokeWidth={2} strokeDasharray="6 6" fill="none" />),
          )}
          {lines(paths.day).map((points, i) => <Polyline key={`d${i}`} points={points} stroke="#FFB020" strokeWidth={4} fill="none" />)}
          {paths.day.map((p) => {
            const at = p.hour !== null && p.hour < 24 && p.altitude >= 0 ? spot(p) : null;
            return at ? (
              <G key={p.hour}>
                <Circle cx={at.x} cy={at.y} r={5} fill="#FFB020" />
                <Label x={at.x + 8} y={at.y - 6} fontSize={14} fontFamily="SpaceMono_400Regular" fill="white" stroke="black" strokeWidth={0.4}>{p.hour}:00</Label>
              </G>
            ) : null;
          })}
          {sunAt ? <Circle cx={sunAt.x} cy={sunAt.y} r={18} fill="#FFB020" fillOpacity={0.6} stroke="white" strokeWidth={2} /> : null}
        </Svg>
      </View>
      <View className="mt-3">
        <TimeControls {...when} onChange={setWhen} />
      </View>
      <Text className="mt-3 font-mono text-xs text-ink">
        {when.date} {formatOffset(offset)} · sun {Math.round(sun.azimuth) % 360}°, {Math.round(sun.altitude)}° {sun.altitude < 0 ? '(down)' : 'up'}
      </Text>
      <Text className="font-mono text-xs text-muted">
        {looking ? `camera ${Math.round(looking.azimuth) % 360}°, ${Math.round(looking.altitude)}° · ` : ''}
        declination {declination.toFixed(1)}°{phone.focal ? '' : ' · lens size guessed'}
      </Text>
      <Text className="mt-2 font-sans text-xs text-muted">
        Orange is the chosen day. Dashed white lines are the solstices and the equinox. The thin line is the horizon. Stand at the site: the path is worked out for its saved position. Never look at the sun through optics or directly.
      </Text>
    </Screen>
  );
}
