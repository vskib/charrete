import { shadow, sunPosition } from './solar';

/**
 * Reference: NASA JPL Horizons (https://ssd.jpl.nasa.gov/api/horizons.api), fetched 2026-12-19.
 * Target 10 (Sun), observer table, quantity 4 (apparent azimuth and elevation), AIRLESS (no
 * refraction), geodetic site at 0 km. Times are UTC, azimuth is clockwise from true north.
 */
const REFERENCE: [place: string, lat: number, lng: number, utc: string, azimuth: number, altitude: number][] = [
  ['Naga City', 13.6218, 123.1948, '2026-03-20T01:00Z', 104.145939, 44.563358],
  ['Naga City', 13.6218, 123.1948, '2026-06-21T00:00Z', 70.737311, 35.187856],
  ['Naga City', 13.6218, 123.1948, '2026-06-21T04:00Z', 345.499206, 79.842146],
  ['Naga City', 13.6218, 123.1948, '2026-06-21T08:00Z', 289.42429, 30.127722],
  ['Naga City', 13.6218, 123.1948, '2026-12-21T00:00Z', 123.57982, 23.676828],
  ['Naga City', 13.6218, 123.1948, '2026-12-21T04:00Z', 185.644845, 52.763],
  ['Naga City', 13.6218, 123.1948, '2026-12-21T08:00Z', 239.614675, 17.541227],
  ['London', 51.5074, -0.1278, '2026-06-21T12:00Z', 178.865274, 61.925742],
  ['London', 51.5074, -0.1278, '2026-12-21T15:00Z', 220.940354, 5.166203],
  ['Sydney', -33.8688, 151.2093, '2026-06-21T02:00Z', 359.152118, 32.686708],
  ['Sydney', -33.8688, 151.2093, '2026-12-21T06:00Z', 263.783709, 35.62747],
  ['Quito', -0.1807, -78.4678, '2026-03-20T15:00Z', 89.738143, 54.680617],
  ['Quito', -0.1807, -78.4678, '2026-09-23T20:00Z', 269.721337, 46.530233],
  ['Tromsø', 69.6492, 18.9553, '2026-06-21T22:45Z', 359.749127, 3.083697],
  ['Tromsø', 69.6492, 18.9553, '2026-12-21T11:00Z', 184.082926, -3.143481],
];

const TOLERANCE = 0.05; // degrees; the sun's disc is about 0.53 degrees wide

test.each(REFERENCE)('%s (%d, %d) at %s matches JPL Horizons', (_place, lat, lng, utc, azimuth, altitude) => {
  const sun = sunPosition(Date.parse(utc), lat, lng);
  // Compared as a distance on the sky, because azimuth alone is stretched when the sun is high.
  const turn = ((sun.azimuth - azimuth + 540) % 360) - 180;
  expect(Math.abs(sun.altitude - altitude)).toBeLessThan(TOLERANCE);
  expect(Math.abs(turn * Math.cos((altitude * Math.PI) / 180))).toBeLessThan(TOLERANCE);
  expect(sun.azimuth).toBeGreaterThanOrEqual(0);
  expect(sun.azimuth).toBeLessThan(360);
});

test('a shadow points away from the sun, as long as the object at 45 degrees', () => {
  const cast = shadow({ azimuth: 90, altitude: 45 })!;
  expect(cast.bearing).toBe(270);
  expect(cast.lengthPerHeight).toBeCloseTo(1, 10);
  expect(shadow({ azimuth: 200, altitude: 30 })!.bearing).toBe(20);
});

test('there is no shadow when the sun is on or below the horizon', () => {
  expect(shadow({ azimuth: 90, altitude: 0 })).toBeNull();
  expect(shadow({ azimuth: 90, altitude: -5 })).toBeNull();
});

test('the poles give finite numbers', () => {
  for (const lat of [90, -90]) {
    const sun = sunPosition(Date.parse('2026-06-21T12:00Z'), lat, 0);
    expect(Number.isFinite(sun.azimuth)).toBe(true);
    expect(sun.altitude).toBeCloseTo(Math.sign(lat) * 23.44, 1);
  }
});
