import { MAX_TILES, planDownload, tileCount } from './tiles';

// About 2 km around Naga City.
const town: [number, number, number, number] = [123.18, 13.61, 123.2, 13.63];
const province: [number, number, number, number] = [122.5, 13.0, 124.0, 14.2];

test('the whole world is one tile at zoom 0 and four at zoom 1', () => {
  expect(tileCount([-180, -85, 180, 85], 0, 0)).toBe(1);
  expect(tileCount([-180, -85, 180, 85], 1, 1)).toBe(4);
});

test('a neighbourhood downloads to street detail within the limit', () => {
  const plan = planDownload(town, 14)!;
  expect(plan.maxZoom).toBe(14);
  expect(plan.tiles).toBeLessThanOrEqual(MAX_TILES);
});

test('a large area gets less detail so it stays within the limit', () => {
  const plan = planDownload(province, 9)!;
  expect(plan.maxZoom).toBeLessThan(14);
  expect(plan.tiles).toBeLessThanOrEqual(MAX_TILES);
});

test('an area too large to show usefully is refused', () => {
  expect(planDownload([-180, -85, 180, 85], 10)).toBeNull();
});
