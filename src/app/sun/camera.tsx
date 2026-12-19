import { CameraIcon } from 'lucide-react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, G, Polyline, Rect, Text as Label } from 'react-native-svg';
import SunSensors, { type Orientation } from '../../../modules/sun-sensors';
import { Banner, Button, Heading, Screen } from '../../core/ui';
import { explain, offerSettings } from '../../site/data/device';
import { compassName, compassState, facing, guide, labelX, previewSize, project, type CompassState } from '../../sun/domain/overlay';
import { sunPosition, type SunPosition } from '../../sun/domain/solar';
import { dayPath, formatOffset, seasonDate, toUtc } from '../../sun/domain/study';
import { TimeControls } from '../../sun/ui/TimeControls';

/** Typical main camera, used only when the phone does not report its lens. */
const USUAL_FOCAL_RATIO = 0.75;

const MESSAGE: Record<CompassState, string | null> = {
  waiting: 'Starting the compass…',
  unusable: 'The compass needs calibrating, so the sun path is hidden. Move the phone in a figure 8 a few times.',
  disturbed: 'Something magnetic or metal is nearby, so the path may be far off. Step away from cars, steel and magnets.',
  weak: 'The compass is not accurate right now, so the path may be well off. Move the phone in a figure 8.',
  good: null,
};

const SUN = '#FFB020';

/** A line with a dark edge, so it shows against bright sky as well as dark walls. */
function Trace({ points, color, width, dashed }: { points: string; color: string; width: number; dashed?: boolean }) {
  return (
    <>
      <Polyline points={points} stroke="black" strokeOpacity={0.45} strokeWidth={width + 3} fill="none" />
      <Polyline points={points} stroke={color} strokeWidth={width} strokeDasharray={dashed ? '6 6' : undefined} fill="none" />
    </>
  );
}

function HourMark({ x, y, hour, width }: { x: number; y: number; hour: number; width: number }) {
  const text = `${hour}:00`;
  const box = text.length * 9 + 10;
  const left = labelX(x, box, width);
  return (
    <G>
      <Circle cx={x} cy={y} r={5} fill={SUN} stroke="black" strokeWidth={1} />
      <Rect x={left} y={y - 12} width={box} height={24} rx={4} fill="black" fillOpacity={0.75} />
      <Label x={left + box / 2} y={y + 5} fontSize={15} fontFamily="SpaceMono_400Regular" textAnchor="middle" fill="white">{text}</Label>
    </G>
  );
}

export default function SunCamera() {
  const params = useLocalSearchParams<{ lat: string; lng: string; date: string; time: string; offset: string }>();
  const [lat, lng, offset] = [Number(params.lat), Number(params.lng), Number(params.offset)];
  const [when, setWhen] = useState({ date: params.date, time: params.time });
  const [permission, request] = useCameraPermissions();
  const [reading, setReading] = useState<Orientation | null>(null);
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const upright = reading?.upright ?? window.height >= window.width;
  // Leaves room for the title bar and the time controls.
  const { width, height } = previewSize(
    window.width - insets.left - insets.right,
    window.height - insets.top - insets.bottom - 230,
    upright,
  );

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
        <Button icon={CameraIcon} label="Allow the camera" onPress={allow} />
      </Screen>
    );
  }

  const state = compassState(reading);
  const visible = reading && state !== 'unusable' ? reading : null;
  const lens = { focal: (phone.focal ?? USUAL_FOCAL_RATIO) * Math.max(width, height), width, height };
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
  // At night, lead to the day's highest point instead of a sun below the horizon.
  const target = sun.altitude > 0 ? sun : paths.day.reduce((a, b) => (b.altitude > a.altitude ? b : a));
  const targetAt = spot(target);
  const inView = targetAt && targetAt.x >= 0 && targetAt.x <= width && targetAt.y >= 0 && targetAt.y <= height;
  const tip = !looking
    ? ' '
    : !inView
      ? guide(looking, target)
      : sun.altitude > 0
        ? `The large circle is the sun at ${when.time}.`
        : 'The orange line is the path of the sun.';

  return (
    <Screen>
      {MESSAGE[state] ? <Banner text={MESSAGE[state]} /> : null}
      <Text accessibilityLiveRegion="polite" className="mb-2 text-center font-sansmed text-ink">{tip}</Text>
      <View className="self-center overflow-hidden" style={{ width, height }}>
        <CameraView style={{ width, height }} facing="back" ratio="4:3" zoom={0} />
        <Svg width={width} height={height} style={{ position: 'absolute' }} pointerEvents="none">
          {lines(paths.horizon).map((points, i) => <Trace key={`h${i}`} points={points} color="white" width={1} />)}
          {paths.seasons.flatMap((path, s) =>
            lines(path).map((points, i) => <Trace key={`${s}-${i}`} points={points} color="white" width={2} dashed />),
          )}
          {lines(paths.day).map((points, i) => <Trace key={`d${i}`} points={points} color={SUN} width={4} />)}
          {paths.day.map((p) => {
            const at = p.hour !== null && p.hour < 24 && p.altitude >= 0 ? spot(p) : null;
            return at ? <HourMark key={p.hour} {...at} hour={p.hour!} width={width} /> : null;
          })}
          {sunAt ? <Circle cx={sunAt.x} cy={sunAt.y} r={18} fill={SUN} fillOpacity={0.6} stroke="white" strokeWidth={2} /> : null}
        </Svg>
      </View>
      <View className="mt-3">
        <TimeControls {...when} onChange={setWhen} />
      </View>
      <Text className="mt-3 font-sans text-ink">
        {sun.altitude > 0
          ? `Sun: ${compassName(sun.azimuth)} (${Math.round(sun.azimuth) % 360}°), ${Math.round(sun.altitude)}° above the horizon.`
          : `The sun is down at ${when.time}.`}
      </Text>
      <Text className="font-sans text-muted">
        {when.date}, {formatOffset(offset)}.{looking ? ` You are facing ${compassName(looking.azimuth)} (${Math.round(looking.azimuth) % 360}°).` : ''}
      </Text>
      <Text className="mt-2 font-sans text-xs text-muted">
        Orange line: the sun on this day, with the hours. Dashed white lines: the June and December solstices and the equinox. Thin white line: the horizon. Stand at the site for this to match.
        {phone.focal ? '' : ' This phone does not report its lens, so the path may be slightly off.'} Do not look straight at the sun.
      </Text>
    </Screen>
  );
}
