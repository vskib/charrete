import { createHash } from 'crypto';
import { unzipSync, zipSync } from 'fflate';
import { createRepo } from '../../plates/data/repo';
import { memoryFiles, testId } from '../../test/memoryFiles';
import { nodeDb } from '../../test/nodeDb';
import { migrate } from '../db/schema';
import { exportBackup, restoreBackup, restoreData, type BackupDeps } from './archive';
import { collectData, parseData, toCloudData } from './data';

const sha256 = async (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
// Contains zip signatures on purpose: file contents must never confuse the reader.
const PHOTO = new Uint8Array([0xff, 0xd8, 0x50, 0x4b, 0x07, 0x08, 0x50, 0x4b, 0x05, 0x06, 0, 0, 0, 1, 2, 3]);

function setup() {
  const db = nodeDb();
  migrate(db);
  const files = memoryFiles();
  const repo = createRepo({ db, files: files.store, newId: testId, now: () => 1000 });
  const deps: BackupDeps = { db, files: files.store, sha256, newId: testId, now: () => 2000 };
  return { db, files, repo, deps };
}

function seed(t: ReturnType<typeof setup>, name = 'Studio 3') {
  const project = t.repo.saveProject({ name, subject: 'Design', locationLabel: 'Naga City' });
  t.db.run('UPDATE project SET siteLat = 13.62, siteLng = 123.19 WHERE id = ?', [project]);
  const submission = t.repo.saveSubmission({ projectId: project, title: 'Midterm', dueAt: 9000, printLeadHours: 4 });
  const plate = t.repo.savePlate({ submissionId: submission, name: 'P1', sheetSize: 'A1', scale: '1:100', type: 'SITE_ANALYSIS' });
  t.repo.addAttachment(plate, PHOTO, 'jpg');
  return { project, submission, plate };
}

const snapshot = (t: ReturnType<typeof setup>) => {
  const d = collectData(t.db);
  return {
    ...d,
    attachments: d.attachments.map(({ filePath, ...a }) => ({ ...a, bytes: [...t.files.store.read(filePath)] })),
  };
};

async function backupBytes() {
  const t = setup();
  seed(t);
  await exportBackup(t.deps, 'out.charrette');
  return { t, bytes: t.files.store.read('out.charrette') };
}

test('round trip restores the same rows and the same file bytes', async () => {
  const { t, bytes } = await backupBytes();
  const other = setup();
  seed(other, 'Will be replaced');
  other.files.store.write('in.charrette', bytes);
  await restoreBackup(other.deps, 'in.charrette');
  expect(snapshot(other)).toEqual(snapshot(t));
});

test('the export is a standard zip another tool can open', async () => {
  const { bytes } = await backupBytes();
  const names = Object.keys(unzipSync(bytes)).sort();
  expect(names).toHaveLength(3);
  expect(names[0]).toBe('data.json');
  expect(names[1]).toMatch(/^files\/.+\.jpg$/);
  expect(names[2]).toBe('manifest.json');
});

test('restore first saves a copy of what it is about to replace', async () => {
  const { bytes } = await backupBytes();
  const other = setup();
  seed(other, 'Precious');
  const before = snapshot(other);
  other.files.store.write('in.charrette', bytes);
  await restoreBackup(other.deps, 'in.charrette');
  await restoreBackup(other.deps, 'backups/before-restore.charrette');
  expect(snapshot(other)).toEqual(before);
});

type Zip = Record<string, Uint8Array>;
const enc = (o: unknown) => new TextEncoder().encode(JSON.stringify(o));
const dec = (b: Uint8Array) => JSON.parse(new TextDecoder().decode(b));
const rezip = (bytes: Uint8Array, edit: (z: Zip) => void) => {
  const z = unzipSync(bytes);
  edit(z);
  return zipSync(z, { level: 0 });
};
/** Edits data.json and fixes its checksum, so only the content check can catch it. */
const editData = (bytes: Uint8Array, edit: (d: any) => void) =>
  rezip(bytes, (z) => {
    const data = dec(z['data.json']);
    edit(data);
    z['data.json'] = enc(data);
    const manifest = dec(z['manifest.json']);
    manifest.data = { size: z['data.json'].length, sha256: createHash('sha256').update(z['data.json']).digest('hex') };
    z['manifest.json'] = enc(manifest);
  });
const photoName = (z: Zip) => Object.keys(z).find((n) => n.startsWith('files/'))!;

const BAD: [string, (b: Uint8Array) => Uint8Array][] = [
  ['not a zip', () => new TextEncoder().encode('hello')],
  ['truncated', (b) => b.slice(0, b.length - 40)],
  ['a changed photo', (b) => rezip(b, (z) => (z[photoName(z)] = new Uint8Array(PHOTO.length)))],
  ['a missing photo', (b) => rezip(b, (z) => delete z[photoName(z)])],
  ['no manifest', (b) => rezip(b, (z) => delete z['manifest.json'])],
  ['a path outside the app folder', (b) => rezip(b, (z) => (z['../evil.txt'] = new Uint8Array([1])))],
  ['compressed entries', (b) => zipSync(unzipSync(b), { level: 9 })],
  ['a newer format', (b) => rezip(b, (z) => (z['manifest.json'] = enc({ ...dec(z['manifest.json']), formatVersion: 2 })))],
  ['a newer schema', (b) => rezip(b, (z) => (z['manifest.json'] = enc({ ...dec(z['manifest.json']), schemaVersion: 99 })))],
  ['a plate with no submission', (b) => editData(b, (d) => (d.plates[0].submissionId = '00000000-0000-4000-8000-999999999999'))],
  ['an unknown status', (b) => editData(b, (d) => (d.plates[0].status = 'LOST'))],
  ['a duplicate id', (b) => editData(b, (d) => d.projects.push(d.projects[0]))],
  ['a missing field', (b) => editData(b, (d) => delete d.projects[0].name)],
  ['a fractional lead time', (b) => editData(b, (d) => (d.submissions[0].printLeadHours = 1.5))],
];

test.each(BAD)('rejects a backup with %s and leaves existing data alone', async (_name, damage) => {
  const { bytes } = await backupBytes();
  const other = setup();
  seed(other, 'Keep me');
  const before = snapshot(other);
  const files = [...other.files.data.keys()];
  other.files.store.write('in.charrette', damage(bytes));
  await expect(restoreBackup(other.deps, 'in.charrette')).rejects.toThrow();
  expect(snapshot(other)).toEqual(before);
  expect([...other.files.data.keys()].filter((k) => k !== 'in.charrette')).toEqual(files);
});

test('a failure while writing rows leaves existing data and files as they were', async () => {
  const { bytes } = await backupBytes();
  const other = setup();
  seed(other, 'Keep me');
  const before = snapshot(other);
  const attachments = other.files.store.list('attachments');
  other.files.store.write('in.charrette', bytes);
  const failing = {
    ...other.db,
    run: (sql: string, params?: (string | number | null)[]) => {
      if (sql.startsWith('INSERT INTO plate (')) throw new Error('disk full');
      other.db.run(sql, params);
    },
  };
  await expect(restoreBackup({ ...other.deps, db: failing }, 'in.charrette')).rejects.toThrow('disk full');
  expect(snapshot(other)).toEqual(before);
  expect(other.files.store.list('attachments')).toEqual(attachments);
});

test('a photo already missing is reported, not fatal, and the export still restores', async () => {
  const t = setup();
  seed(t);
  t.files.store.delete(collectData(t.db).attachments[0].filePath);
  expect(await exportBackup(t.deps, 'out.charrette')).toEqual({ missing: 1 });
  await restoreBackup(t.deps, 'out.charrette');
  expect(collectData(t.db).attachments).toEqual([]);
});

test('cloud data carries no photos or coordinates', () => {
  const t = setup();
  seed(t);
  const cloud = toCloudData(collectData(t.db));
  expect(cloud.attachments).toEqual([]);
  expect(cloud.projects[0]).toMatchObject({ siteLat: null, siteLng: null, locationLabel: 'Naga City' });
});

test('restoring from the cloud keeps local photos and coordinates for things that still exist', async () => {
  const t = setup();
  seed(t);
  const cloud = parseData(JSON.parse(JSON.stringify(toCloudData(collectData(t.db)))));
  const before = snapshot(t);
  t.repo.saveProject({ id: before.projects[0].id, name: 'Changed locally', subject: '' });
  await restoreData(t.deps, cloud);
  expect(snapshot(t)).toEqual(before);
});

test('a cleanup failure after the restore has committed does not delete the restored photos', async () => {
  const { t, bytes } = await backupBytes();
  const other = setup();
  seed(other, 'Old');
  other.files.store.write('in.charrette', bytes);
  const files = {
    ...other.files.store,
    move: (from: string, to: string) => {
      if (to.startsWith('trash/')) throw new Error('cannot move');
      other.files.store.move(from, to);
    },
  };
  await restoreBackup({ ...other.deps, files }, 'in.charrette');
  expect(snapshot(other)).toEqual(snapshot(t));
});
