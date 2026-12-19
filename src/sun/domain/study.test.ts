import { clockDoubt, dayPath, formatOffset, hourlyShadows, parseCoordinates, riseAndSet, seasonDate, seasons, shift, toUtc } from './study';

const NAGA = { lat: 13.6218, lng: 123.1948 };
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

// Reference: US Naval Observatory, https://aa.usno.navy.mil/api/seasons?year=2026, fetched 2026-12-19 (UTC).
test.each([
  ['MARCH_EQUINOX', '2026-03-20T14:46Z'],
  ['JUNE_SOLSTICE', '2026-06-21T08:24Z'],
  ['SEPTEMBER_EQUINOX', '2026-09-23T00:05Z'],
  ['DECEMBER_SOLSTICE', '2026-12-21T20:50Z'],
] as const)('%s 2026 is within 20 minutes of the USNO time', (season, utc) => {
  expect(Math.abs(seasons(2026)[season] - Date.parse(utc))).toBeLessThan(20 * 60_000);
});

test('a season falls on the date shown by the site clock, not the UTC date', () => {
  expect(seasonDate('DECEMBER_SOLSTICE', 2026, 480)).toBe('2026-12-22');
  expect(seasonDate('DECEMBER_SOLSTICE', 2026, 0)).toBe('2026-12-21');
});

// Reference: USNO https://aa.usno.navy.mil/api/rstt/oneday (coords 13.6218,123.1948, tz 8), fetched 2026-12-19.
test.each([
  ['2026-06-21', '05:21', '18:17'],
  ['2026-12-21', '06:05', '17:25'],
])('sunrise and sunset in Naga City on %s match USNO to about a minute', (date, rise, set) => {
  const day = riseAndSet(date, 480, NAGA.lat, NAGA.lng);
  expect(Math.abs(minutes(day.rise!) - minutes(rise))).toBeLessThanOrEqual(1);
  expect(Math.abs(minutes(day.set!) - minutes(set))).toBeLessThanOrEqual(1);
});

test('midnight sun and polar night have no rise or set', () => {
  expect(riseAndSet('2026-06-21', 120, 69.65, 18.96)).toEqual({ rise: null, set: null });
  expect(riseAndSet('2026-12-21', 60, 69.65, 18.96)).toEqual({ rise: null, set: null });
});

test('the site clock is converted with its own offset, across midnight too', () => {
  expect(toUtc('2026-06-21', '07:00', 480)).toBe(Date.parse('2026-06-20T23:00Z'));
  expect(toUtc('2026-06-21', '23:30', -330)).toBe(Date.parse('2026-06-22T05:00Z'));
});

test('the day path covers the whole local day in order and includes the hours', () => {
  const path = dayPath('2026-06-21', 480, NAGA.lat, NAGA.lng);
  expect(path[0].time).toBe('00:00');
  expect(path[path.length - 1].time).toBe('24:00');
  expect(path.filter((p) => p.hour !== null)).toHaveLength(25);
  const noon = path.reduce((a, b) => (b.altitude > a.altitude ? b : a));
  expect(Math.abs(minutes(noon.time) - minutes('11:49'))).toBeLessThanOrEqual(10);
});

test('a clock far from the sun at that longitude is questioned', () => {
  expect(clockDoubt(123.19, 480)).toBe(false); // Naga
  expect(clockDoubt(-3.7, 120)).toBe(false); // Madrid in summer
  expect(clockDoubt(87.6, 480)).toBe(false); // Urumqi on Beijing time
  expect(clockDoubt(-74, 480)).toBe(true); // New York with a Philippine clock
  expect(clockDoubt(-175.2, 780)).toBe(false); // Tonga, east of the date line by clock
});

test('offsets are written the usual way', () => {
  expect([480, 0, -210, 345].map(formatOffset)).toEqual(['UTC+8:00', 'UTC+0:00', 'UTC-3:30', 'UTC+5:45']);
});

test('coordinates are read from text, and anything unclear is refused', () => {
  expect(parseCoordinates('13.6218, 123.1948')).toEqual({ lat: 13.6218, lng: 123.1948 });
  expect(parseCoordinates(' -33.87  151.2 ')).toEqual({ lat: -33.87, lng: 151.2 });
  for (const bad of ['', '13.6', 'abc, def', '95, 10', '10, 190', '1, 2, 3', '13,6218, 123,1948']) expect(parseCoordinates(bad)).toBeNull();
});

test('stepping the time rolls over midnight and month ends', () => {
  expect(shift('2026-06-30', '23:50', 10)).toEqual({ date: '2026-07-01', time: '00:00' });
  expect(shift('2026-01-01', '00:30', -60)).toEqual({ date: '2025-12-31', time: '23:30' });
});

test('hourly shadows exist only while the sun is up, west in the morning and east in the afternoon', () => {
  const shadows = hourlyShadows(dayPath('2026-12-21', 480, NAGA.lat, NAGA.lng));
  expect(shadows.map((s) => s.hour)).toEqual([7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17]);
  expect(shadows[0].bearing).toBeGreaterThan(270);
  expect(shadows[10].bearing).toBeLessThan(90);
  expect(hourlyShadows(dayPath('2026-12-21', 60, 69.65, 18.96))).toEqual([]);
});
