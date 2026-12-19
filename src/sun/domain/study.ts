import { shadow, sunLongitude, sunPosition, type SunPosition } from './solar';

export const SEASONS = ['MARCH_EQUINOX', 'JUNE_SOLSTICE', 'SEPTEMBER_EQUINOX', 'DECEMBER_SOLSTICE'] as const;
export type Season = (typeof SEASONS)[number];

const MINUTE = 60_000;
const DAY = 1440 * MINUTE;
const two = (n: number) => String(n).padStart(2, '0');
const clock = (minutes: number) => `${two(Math.floor(minutes / 60))}:${two(minutes % 60)}`;

/** The instant shown as `date` and `time` on a clock that is `offset` minutes ahead of UTC. */
export function toUtc(date: string, time: string, offset: number): number {
  const [h, m] = time.split(':').map(Number);
  return Date.parse(`${date}T00:00Z`) + (h * 60 + m - offset) * MINUTE;
}

/** When the sun reaches each solstice and equinox, in UTC milliseconds. Good to about 15 minutes. */
export function seasons(year: number): Record<Season, number> {
  const find = (index: number) => {
    const target = index * 90;
    let at = Date.UTC(year, 2 + index * 3, 21);
    // The sun moves about 360 degrees in 365.25 days; a few corrections settle it.
    for (let i = 0; i < 6; i++) {
      at += ((((target - sunLongitude(at) + 540) % 360) + 360) % 360 - 180) * (365.2422 / 360) * DAY;
    }
    return at;
  };
  return Object.fromEntries(SEASONS.map((s, i) => [s, find(i)])) as Record<Season, number>;
}

/** The season's date on the site's clock, as YYYY-MM-DD. */
export const seasonDate = (season: Season, year: number, offset: number) =>
  new Date(seasons(year)[season] + offset * MINUTE).toISOString().slice(0, 10);

export type PathPoint = SunPosition & { time: string; hour: number | null };

/** The sun through one day on the site's clock, every 10 minutes. */
export function dayPath(date: string, offset: number, lat: number, lng: number): PathPoint[] {
  const start = toUtc(date, '00:00', offset);
  return Array.from({ length: 145 }, (_, i) => ({
    ...sunPosition(start + i * 10 * MINUTE, lat, lng),
    time: clock(i * 10),
    hour: i % 6 ? null : i / 6,
  }));
}

/** Upper edge on the horizon, with typical refraction: the usual definition of sunrise and sunset. */
const HORIZON = -0.833;

/** Sunrise and sunset on the site's clock to the minute; null when the sun does not cross the horizon. */
export function riseAndSet(date: string, offset: number, lat: number, lng: number): { rise: string | null; set: string | null } {
  const start = toUtc(date, '00:00', offset);
  const up = (minute: number) => sunPosition(start + minute * MINUTE, lat, lng).altitude > HORIZON;
  let rise: string | null = null;
  let set: string | null = null;
  let before = up(0);
  for (let minute = 1; minute <= 1440; minute++) {
    const now = up(minute);
    if (now && !before) rise ??= clock(minute);
    if (!now && before) set ??= clock(minute);
    before = now;
  }
  return { rise, set };
}

/** True when the clock is over 3 hours away from the sun at that longitude, so probably the wrong zone. */
export function clockDoubt(lng: number, offset: number): boolean {
  const gap = (((offset / 60 - lng / 15 + 12) % 24) + 24) % 24 - 12;
  return Math.abs(gap) > 3;
}

export const formatOffset = (offset: number) =>
  `UTC${offset < 0 ? '-' : '+'}${Math.floor(Math.abs(offset) / 60)}:${two(Math.abs(offset) % 60)}`;

/** Reads "13.6218, 123.1948"; null when it is not a clear latitude and longitude. */
export function parseCoordinates(text: string): { lat: number; lng: number } | null {
  const match = text.trim().match(/^(-?\d+(?:\.\d+)?)(?:\s*,\s*|\s+)(-?\d+(?:\.\d+)?)$/);
  if (!match) return null;
  const [lat, lng] = [Number(match[1]), Number(match[2])];
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

/** Moves the site's clock, changing the date when it passes midnight. */
export function shift(date: string, time: string, minutes: number): { date: string; time: string } {
  const moved = new Date(toUtc(date, time, 0) + minutes * MINUTE).toISOString();
  return { date: moved.slice(0, 10), time: moved.slice(11, 16) };
}

/** Shadow at each full hour of the day while the sun is up. */
export const hourlyShadows = (path: PathPoint[]) =>
  path.flatMap((p) => {
    const cast = p.hour === null || p.hour === 24 ? null : shadow(p);
    return cast ? [{ hour: p.hour as number, ...cast }] : [];
  });
