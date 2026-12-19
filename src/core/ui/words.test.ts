import { words } from './words';

test('stored names are shown as plain words, and real names are left alone', () => {
  expect(words('SITE_ANALYSIS')).toBe('Site analysis');
  expect(words('DONE')).toBe('Done');
  expect(['A1', '20×30 in', 'noise', 'A0'].map(words)).toEqual(['A1', '20×30 in', 'noise', 'A0']);
});
