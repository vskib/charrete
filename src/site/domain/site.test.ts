import { captureFix, type LocationPort } from './location';
import { groupByTag, normalizeTags, paginate } from './sheet';
import { parseSketch } from './sketch';

const entry = (id: string, tags: string[]) => ({ id, tags });

test('tags are trimmed, lower-cased and unique', () => {
  expect(normalizeTags([' Noise ', 'noise', '', 'Sun  Path'])).toEqual(['noise', 'sun path']);
});

test('entries are grouped under each of their tags, untagged ones last', () => {
  const groups = groupByTag([entry('a', ['noise', 'access']), entry('b', []), entry('c', ['access'])]);
  expect(groups.map((g) => [g.tag, g.entries.map((e) => e.id)])).toEqual([
    ['access', ['a', 'c']],
    ['noise', ['a']],
    ['untagged', ['b']],
  ]);
});

test.each([
  [0, 0],
  [1, 1],
  [8, 1],
  [9, 2],
  [50, 7],
])('%i entries make %i sheet images, losing none', (n, pages) => {
  const entries = Array.from({ length: n }, (_, i) => entry(String(i), [i % 2 ? 'noise' : 'access']));
  const result = paginate(groupByTag(entries), 8);
  expect(result).toHaveLength(pages);
  expect(result.flatMap((p) => p.flatMap((g) => g.entries)).map((e) => e.id).sort()).toEqual(entries.map((e) => e.id).sort());
  for (const page of result) expect(page.reduce((s, g) => s + g.entries.length, 0)).toBeLessThanOrEqual(8);
});

test('a damaged or missing sketch reads as empty, bad shapes are dropped', () => {
  expect(parseSketch(null)).toEqual([]);
  expect(parseSketch('{oops')).toEqual([]);
  const good = { kind: 'arrow', from: [0, 0], to: [1, 1] };
  expect(parseSketch(JSON.stringify([good, { kind: 'arrow', from: [0] }, { kind: 'label', at: [0.5, 0.5] }, 7]))).toEqual([good]);
});

const port = (over: Partial<LocationPort>): LocationPort => ({
  granted: async () => true,
  request: async () => true,
  current: async () => ({ lat: 13.62, lng: 123.19, heading: null }),
  ...over,
});

test('location permission is requested only when not yet granted', async () => {
  let asked = 0;
  const request = async () => (asked++, true);
  await captureFix(port({ request }));
  expect(asked).toBe(0);
  expect(await captureFix(port({ granted: async () => false, request }))).toMatchObject({ lat: 13.62 });
  expect(asked).toBe(1);
});

test.each<[string, Partial<LocationPort>]>([
  ['permission denied', { granted: async () => false, request: async () => false }],
  ['no fix', { current: async () => null }],
  ['location service error', { current: async () => Promise.reject(new Error('off')) }],
])('with %s the entry simply has no coordinates', async (_n, over) => {
  expect(await captureFix(port(over))).toBeNull();
});

test('a fix that never arrives is abandoned', async () => {
  expect(await captureFix(port({ current: () => new Promise(() => {}) }), 20)).toBeNull();
});
