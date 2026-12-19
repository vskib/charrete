/** Degrees. Azimuth is clockwise from true north; altitude is above the horizon. */
export type SunPosition = { azimuth: number; altitude: number };

const RAD = Math.PI / 180;
const sin = (deg: number) => Math.sin(deg * RAD);
const cos = (deg: number) => Math.cos(deg * RAD);
const wrap = (deg: number) => ((deg % 360) + 360) % 360;

/** Apparent place of the sun on the ecliptic (Meeus, chapters 22 and 25). */
function ecliptic(utcMs: number) {
  const days = utcMs / 86_400_000 + 2440587.5 - 2451545; // since J2000.0, UTC taken as UT1
  const t = (days + 69 / 86_400) / 36525; // Terrestrial Time runs about 69 s ahead of UTC

  const meanLongitude = 280.46646 + t * (36000.76983 + t * 0.0003032);
  const anomaly = 357.52911 + t * (35999.05029 - t * 0.0001537);
  const centre =
    sin(anomaly) * (1.914602 - t * (0.004817 + t * 0.000014)) +
    sin(2 * anomaly) * (0.019993 - t * 0.000101) +
    sin(3 * anomaly) * 0.000289;
  const node = 125.04 - 1934.136 * t;
  return {
    days,
    t,
    node,
    longitude: meanLongitude + centre - 0.00569 - 0.00478 * sin(node),
    obliquity: 23.4392911 - t * (0.0130042 + t * (0.00000016 - t * 0.0000005)) + 0.00256 * cos(node),
  };
}

/** 0 at the March equinox, 90 at the June solstice, and so on. */
export const sunLongitude = (utcMs: number) => wrap(ecliptic(utcMs).longitude);

/**
 * Where the sun is, worked out on the phone with the low-accuracy method in Meeus, Astronomical
 * Algorithms, chapters 12, 22 and 25 (the one the NOAA solar calculator is based on).
 * Geometric position: atmospheric refraction is not added. It lifts the sun by about half a
 * degree at the horizon and by under 0.1 degrees once the sun is 10 degrees up.
 */
export function sunPosition(utcMs: number, lat: number, lng: number): SunPosition {
  const { days, t, node, longitude, obliquity } = ecliptic(utcMs);
  const rightAscension = Math.atan2(cos(obliquity) * sin(longitude), cos(longitude)) / RAD;
  const declination = Math.asin(sin(obliquity) * sin(longitude)) / RAD;
  const siderealTime = 280.46061837 + 360.98564736629 * days + 0.000387933 * t * t - 0.00478 * sin(node) * cos(obliquity);
  const hourAngle = siderealTime + lng - rightAscension;

  const up = sin(lat) * sin(declination) + cos(lat) * cos(declination) * cos(hourAngle);
  const east = -cos(declination) * sin(hourAngle);
  const north = cos(lat) * sin(declination) - sin(lat) * cos(declination) * cos(hourAngle);
  return {
    azimuth: wrap(Math.atan2(east, north) / RAD),
    altitude: Math.atan2(up, Math.hypot(east, north)) / RAD,
  };
}

/** Shadow of an upright object on level ground, or null when the sun is not up. */
export function shadow(sun: SunPosition): { bearing: number; lengthPerHeight: number } | null {
  if (sun.altitude <= 0) return null;
  return { bearing: wrap(sun.azimuth + 180), lengthPerHeight: 1 / Math.tan(sun.altitude * RAD) };
}
