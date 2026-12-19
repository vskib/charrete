import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { nodeDb } from '../../test/nodeDb';
import { migrate, SCHEMA_VERSION } from './schema';

const tables = (db: ReturnType<typeof nodeDb>) =>
  db.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").map((r) => r.name);

test('builds schema version 3 from an empty database', () => {
  const db = nodeDb();
  migrate(db);
  expect(SCHEMA_VERSION).toBe(3);
  expect(db.all('PRAGMA user_version')).toEqual([{ user_version: 3 }]);
  expect(tables(db)).toEqual(['checklist_item', 'meta', 'plate', 'plate_attachment', 'print_now_notice', 'project', 'site_entry', 'submission', 'sun_snapshot']);
  expect(db.all('PRAGMA foreign_keys')).toEqual([{ foreign_keys: 1 }]);
  expect(db.all('PRAGMA foreign_key_check')).toEqual([]);
});

test('running migrations again keeps the data', () => {
  const db = nodeDb();
  migrate(db);
  db.run("INSERT INTO meta (key, value) VALUES ('a', 'b')");
  migrate(db);
  expect(db.all('SELECT value FROM meta')).toEqual([{ value: 'b' }]);
});

test('refuses a database written by a newer app and leaves it alone', () => {
  const db = nodeDb();
  db.exec('PRAGMA user_version = 99');
  expect(() => migrate(db)).toThrow(/newer version/);
  expect(tables(db)).toEqual([]);
});

test('a corrupt database file is reported, not deleted or overwritten', () => {
  const path = join(mkdtempSync(join(tmpdir(), 'charrette-')), 'bad.db');
  writeFileSync(path, 'this is not a database '.repeat(100));
  expect(() => migrate(nodeDb(path))).toThrow();
  expect(existsSync(path)).toBe(true);
  expect(readFileSync(path, 'utf8')).toContain('this is not a database');
});
