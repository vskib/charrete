import { forwardRef, type ComponentRef } from 'react';
import { Text, View } from 'react-native';
import Svg, { Circle, G, Line, Polyline, Text as Label } from 'react-native-svg';
import { colors } from '../../core/ui';
import { compassName } from '../domain/overlay';
import { shadow, sunPosition, type SunPosition } from '../domain/solar';
import { dayPath, formatOffset, hourlyShadows, riseAndSet, seasonDate, toUtc, type Season } from '../domain/study';

export type Study = { lat: number; lng: number; date: string; time: string; offset: number };

const R = 120;
const C = 150;
/** The outer ring of the shadow plan, in heights of the object. */
const REACH = 4;
const mono = 'SpaceMono_400Regular';

const at = (bearing: number, radius: number) => ({
  x: C + radius * Math.sin((bearing * Math.PI) / 180),
  y: C - radius * Math.cos((bearing * Math.PI) / 180),
});
/** Sky dome seen from above: the edge is the horizon, the centre is overhead. */
const sky = (sun: SunPosition) => at(sun.azimuth, (R * (90 - sun.altitude)) / 90);

function Plan({ rings, children }: { rings: { radius: number; label: string }[]; children: React.ReactNode }) {
  return (
    <Svg width="100%" style={{ aspectRatio: 1 }} viewBox="0 0 300 300">
      {rings.map((r) => (
        <G key={r.label}>
          <Circle cx={C} cy={C} r={r.radius} stroke={colors.line} strokeWidth={1} fill="none" />
          <Label x={C + 3} y={C + r.radius - 3} fontSize={7} fontFamily={mono} fill={colors.muted}>{r.label}</Label>
        </G>
      ))}
      <Line x1={C} y1={C - R} x2={C} y2={C + R} stroke={colors.line} strokeWidth={1} />
      <Line x1={C - R} y1={C} x2={C + R} y2={C} stroke={colors.line} strokeWidth={1} />
      {(['N', 'E', 'S', 'W'] as const).map((name, i) => {
        const p = at(i * 90, R + 14);
        return <Label key={name} x={p.x} y={p.y + 4} fontSize={12} fontFamily={mono} textAnchor="middle" fill={colors.ink}>{name}</Label>;
      })}
      {children}
    </Svg>
  );
}

const SEASON_LINES: { season: Season; label: string }[] = [
  { season: 'JUNE_SOLSTICE', label: 'Jun' },
  { season: 'MARCH_EQUINOX', label: 'Equinox' },
  { season: 'DECEMBER_SOLSTICE', label: 'Dec' },
];

export const SunDiagram = forwardRef<ComponentRef<typeof View>, { study: Study; title: string; place: string | null; width: number }>(
  function SunDiagram({ study, title, place, width }, ref) {
    const { lat, lng, date, time, offset } = study;
    const sun = sunPosition(toUtc(date, time, offset), lat, lng);
    const cast = shadow(sun);
    const day = riseAndSet(date, offset, lat, lng);
    const path = dayPath(date, offset, lat, lng);
    const line = (points: SunPosition[]) =>
      points.filter((p) => p.altitude >= 0).map(sky).map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    // Starts each line at its sunrise, so a path that is up at midnight is not joined across the plan.
    const ordered = (points: SunPosition[]) => {
      const first = points.findIndex((p, i) => p.altitude >= 0 && i > 0 && points[i - 1].altitude < 0);
      return first > 0 ? [...points.slice(first), ...points.slice(0, first)] : points;
    };
    const reach = (length: number) => (Math.min(length, REACH) / REACH) * R;

    return (
      <View ref={ref} collapsable={false} className="bg-card p-3" style={{ width }}>
        <Text className="font-mono text-xs uppercase text-muted">Sun study{place ? ` · ${place}` : ''}</Text>
        <Text className="font-sansbold text-xl text-ink">{title}</Text>
        <Text className="font-mono text-xs text-ink">{date} · {time} {formatOffset(offset)}</Text>
        <Text className="font-mono text-xs text-muted">
          {lat.toFixed(4)}, {lng.toFixed(4)} · sunrise {day.rise ?? 'none'} · sunset {day.set ?? 'none'}
        </Text>

        <Text className="mt-4 border-b border-accent font-mono text-xs uppercase text-accent">Shadow direction</Text>
        <Plan rings={[1, 2, 3, 4].map((h) => ({ radius: (h / REACH) * R, label: `${h}H` }))}>
          {hourlyShadows(path).map((s) => {
            const end = at(s.bearing, reach(s.lengthPerHeight));
            const text = at(s.bearing, reach(s.lengthPerHeight) + 8);
            return (
              <G key={s.hour}>
                <Line x1={C} y1={C} x2={end.x} y2={end.y} stroke={colors.muted} strokeWidth={1} strokeDasharray={s.lengthPerHeight > REACH ? '4 3' : undefined} />
                {s.lengthPerHeight > 0.5 ? (
                  <Label x={text.x} y={text.y + 3} fontSize={8} fontFamily={mono} textAnchor="middle" fill={colors.muted}>{s.hour}</Label>
                ) : null}
              </G>
            );
          })}
          {cast ? (
            <Line x1={C} y1={C} x2={at(cast.bearing, reach(cast.lengthPerHeight)).x} y2={at(cast.bearing, reach(cast.lengthPerHeight)).y} stroke={colors.accent} strokeWidth={4} />
          ) : null}
          <Circle cx={C} cy={C} r={4} fill={colors.ink} />
        </Plan>
        <Text className="font-sans text-sm text-ink">
          {cast
            ? `At ${time}, shadows point ${compassName(cast.bearing)} (${Math.round(cast.bearing) % 360}°) and are ${cast.lengthPerHeight.toFixed(1)} times as long as the object is tall.`
            : `At ${time} the sun is down, so there are no shadows.`}
        </Text>

        <Text className="mt-4 border-b border-accent font-mono text-xs uppercase text-accent">Sun path</Text>
        <Plan rings={[0, 30, 60].map((a) => ({ radius: (R * (90 - a)) / 90, label: `${a}°` }))}>
          {SEASON_LINES.map(({ season, label }) => {
            const points = ordered(dayPath(seasonDate(season, Number(date.slice(0, 4)), offset), offset, lat, lng));
            const up = points.filter((p) => p.altitude >= 0);
            const name = up.length ? sky(up[Math.floor(up.length / 4)]) : null;
            return (
              <G key={season}>
                <Polyline points={line(points)} stroke={colors.muted} strokeWidth={1} strokeDasharray="4 3" fill="none" />
                {name ? <Label x={name.x} y={name.y - 3} fontSize={7} fontFamily={mono} fill={colors.muted}>{label}</Label> : null}
              </G>
            );
          })}
          <Polyline points={line(ordered(path))} stroke={colors.accent} strokeWidth={2} fill="none" />
          {path.filter((p) => p.hour !== null && p.hour < 24 && p.altitude >= 0).map((p) => {
            const spot = sky(p);
            return (
              <G key={p.hour}>
                <Circle cx={spot.x} cy={spot.y} r={2} fill={colors.accent} />
                <Label x={spot.x + 4} y={spot.y + 9} fontSize={7} fontFamily={mono} fill={colors.accent}>{p.hour}</Label>
              </G>
            );
          })}
          {cast ? <Circle cx={sky(sun).x} cy={sky(sun).y} r={6} fill={colors.accent} /> : null}
        </Plan>
        <Text className="font-sans text-sm text-ink">
          {sun.altitude > 0
            ? `At ${time}, the sun is in the ${compassName(sun.azimuth)} (${Math.round(sun.azimuth) % 360}°), ${Math.round(sun.altitude)}° above the horizon.`
            : `At ${time}, the sun is below the horizon.`}
        </Text>
        <Text className="mt-2 font-sans text-xs text-muted">
          How to read it: the numbers along the lines are hours. In the shadow plan, 1H is a shadow as long as the object is tall, 2H is twice that. In the sun path, the outer ring is the horizon and the centre is straight up. North is true north. Shadows are for an upright object on level ground; nearby buildings and hills are not included.
        </Text>
      </View>
    );
  },
);
