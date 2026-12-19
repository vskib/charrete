import { compassName, compassState, facing, guide, labelX, previewSize, project, type Lens } from './overlay';

/** 90 degrees across, 400 wide and 600 tall: focal length is 200. */
const LENS: Lens = { focal: 200, width: 400, height: 600 };
// Row-major, device to (magnetic) east/north/up, as Android's getRotationMatrixFromVector gives it.
const UPRIGHT_FACING_EAST = [0, 0, -1, -1, 0, 0, 0, 1, 0];
const FLAT_TOP_NORTH = [1, 0, 0, 0, 1, 0, 0, 0, 1];

const at = (azimuth: number, altitude: number, declination = 0, matrix = UPRIGHT_FACING_EAST) =>
  project({ azimuth, altitude }, matrix, declination, LENS);

test('the sun straight ahead lands in the centre', () => {
  expect(at(90, 0)).toEqual({ x: expect.closeTo(200), y: expect.closeTo(300) });
});

test('facing east, south is to the right and up is up', () => {
  expect(at(135, 0)).toEqual({ x: expect.closeTo(400), y: expect.closeTo(300) });
  expect(at(45, 0)).toEqual({ x: expect.closeTo(0), y: expect.closeTo(300) });
  expect(at(90, 45)).toEqual({ x: expect.closeTo(200), y: expect.closeTo(100) });
});

test('a sun behind the camera is not drawn', () => {
  expect(at(270, 0)).toBeNull();
  expect(at(270, 45)).toBeNull();
});

test('declination is applied once, east positive', () => {
  // Magnetic north is 10 degrees east of true north, so a phone at magnetic 90 looks at true 100.
  expect(at(100, 0, 10)).toEqual({ x: expect.closeTo(200), y: expect.closeTo(300) });
  expect(facing(UPRIGHT_FACING_EAST, 10)).toEqual({ azimuth: expect.closeTo(100), altitude: expect.closeTo(0) });
  expect(facing(UPRIGHT_FACING_EAST, -2)).toEqual({ azimuth: expect.closeTo(88), altitude: expect.closeTo(0) });
});

test('the direction is where the back camera looks, not where the top edge points', () => {
  expect(facing(FLAT_TOP_NORTH, 0).altitude).toBeCloseTo(-90);
  // Tilted up 30 degrees from upright, still facing east.
  const c = Math.cos(Math.PI / 6);
  const s = 0.5;
  const tilted = [0, -s, -c, -1, 0, 0, 0, c, -s];
  expect(facing(tilted, 0)).toEqual({ azimuth: expect.closeTo(90), altitude: expect.closeTo(30) });
  expect(at(90, 30, 0, tilted)).toEqual({ x: expect.closeTo(200), y: expect.closeTo(300) });
});

test('the overlay is hidden until the compass is usable, and warned about when weak', () => {
  expect(compassState(null)).toBe('waiting');
  expect(compassState({ accuracy: -1, field: 40 })).toBe('unusable');
  expect(compassState({ accuracy: 0, field: 40 })).toBe('unusable');
  expect(compassState({ accuracy: 1, field: 40 })).toBe('weak');
  expect(compassState({ accuracy: 3, field: 40 })).toBe('good');
  expect(compassState({ accuracy: 3, field: 110 })).toBe('disturbed');
  expect(compassState({ accuracy: 3, field: 12 })).toBe('disturbed');
});

test('the preview keeps the camera shape and fits any screen', () => {
  expect(previewSize(360, 600, true)).toEqual({ width: 360, height: 480 }); // phone
  expect(previewSize(360, 300, true)).toEqual({ width: 225, height: 300 }); // split screen
  expect(previewSize(1200, 500, false)).toEqual({ width: 500 * (4 / 3), height: 500 }); // tablet on its side
  const tiny = previewSize(360, -50, true); // no room left: still usable, the screen scrolls
  expect(tiny.height).toBeGreaterThanOrEqual(240);
});

test('hour labels stay inside the picture', () => {
  expect(labelX(100, 46, 360)).toBe(110);
  expect(labelX(340, 46, 360)).toBe(340 - 10 - 46);
});

test('bearings are named by the nearest of eight directions', () => {
  expect([0, 22, 23, 90, 235, 337, 338, 360].map(compassName)).toEqual(['north', 'north', 'northeast', 'east', 'southwest', 'northwest', 'north', 'north']);
});

test('the guide says which way to turn to find the sun path', () => {
  const sun = { azimuth: 180, altitude: 50 };
  expect(guide({ azimuth: 180, altitude: -80 }, sun)).toBe('Hold the phone up, as if taking a photo.');
  expect(guide({ azimuth: 90, altitude: 0 }, sun)).toBe('Turn right to find the sun.');
  expect(guide({ azimuth: 270, altitude: 0 }, sun)).toBe('Turn left to find the sun.');
  expect(guide({ azimuth: 10, altitude: 0 }, { azimuth: 350, altitude: 50 })).toBe('Tilt up to find the sun.');
  expect(guide({ azimuth: 180, altitude: 80 }, { azimuth: 180, altitude: 10 })).toBe('Tilt down to find the sun.');
});
