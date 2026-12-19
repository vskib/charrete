import type { SunPosition } from './solar';

/** Preview size on screen, and the camera's focal length in the same units. */
export type Lens = { focal: number; width: number; height: number };

const RAD = Math.PI / 180;

/**
 * Where a direction in the sky falls on the camera preview, or null when it is behind the camera.
 * `matrix` is Android's rotation matrix (row-major, device to east/north/up). Its north is magnetic,
 * so the true azimuth is turned by the declination (east positive) here, and nowhere else.
 */
export function project(sun: SunPosition, matrix: readonly number[], declination: number, lens: Lens): { x: number; y: number } | null {
  const azimuth = (sun.azimuth - declination) * RAD;
  const level = Math.cos(sun.altitude * RAD);
  const world = [Math.sin(azimuth) * level, Math.cos(azimuth) * level, Math.sin(sun.altitude * RAD)];
  const [x, y, z] = [0, 1, 2].map((i) => matrix[i] * world[0] + matrix[i + 3] * world[1] + matrix[i + 6] * world[2]);
  // The back camera looks along the device's -z axis.
  if (z > -0.05) return null;
  return { x: lens.width / 2 + (lens.focal * x) / -z, y: lens.height / 2 - (lens.focal * y) / -z };
}

/** The true direction the back camera looks in. */
export function facing(matrix: readonly number[], declination: number): SunPosition {
  const [east, north, up] = [-matrix[2], -matrix[5], -matrix[8]];
  return {
    azimuth: (Math.atan2(east, north) / RAD + declination + 720) % 360,
    altitude: Math.atan2(up, Math.hypot(east, north)) / RAD,
  };
}

/** `accuracy` is Android's sensor status (-1 no contact, 0 unreliable to 3 high); `field` is in microtesla. */
export type CompassReading = { accuracy: number; field: number };
export type CompassState = 'waiting' | 'unusable' | 'weak' | 'disturbed' | 'good';

/** Earth's field is about 22 to 67 microtesla; well outside that, something magnetic is close. */
export function compassState(reading: CompassReading | null): CompassState {
  if (!reading) return 'waiting';
  if (reading.accuracy <= 0) return 'unusable';
  if (reading.field < 18 || reading.field > 75) return 'disturbed';
  return reading.accuracy === 1 ? 'weak' : 'good';
}

/** Largest 4:3 preview that fits; `upright` when the camera's long side runs up the screen. */
export function previewSize(width: number, height: number, upright: boolean): { width: number; height: number } {
  const aspect = upright ? 3 / 4 : 4 / 3;
  const fit = Math.min(width, Math.max(height, 240) * aspect);
  return { width: fit, height: fit / aspect };
}

/** Left edge of a label beside a point, moved to the other side near the right edge. */
export const labelX = (x: number, labelWidth: number, width: number) => (x + 10 + labelWidth > width ? x - 10 - labelWidth : x + 10);

const DIRECTIONS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
export const compassName = (azimuth: number) => DIRECTIONS[Math.round(azimuth / 45) % 8];

/** What to do with the phone when the sun is not in the picture. */
export function guide(look: SunPosition, sun: SunPosition): string {
  if (look.altitude < -45) return 'Hold the phone up, as if taking a photo.';
  const turn = ((sun.azimuth - look.azimuth + 540) % 360) - 180;
  if (Math.abs(turn) > 25) return `Turn ${turn > 0 ? 'right' : 'left'} to find the sun.`;
  return `Tilt ${sun.altitude > look.altitude ? 'up' : 'down'} to find the sun.`;
}
