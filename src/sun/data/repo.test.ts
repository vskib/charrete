import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import { exportBackup, restoreBackup, restoreData, type BackupDeps } from '../../core/backup/archive';
import { collectData, parseData, toCloudData } from '../../core/backup/data';
import { migrate, SCHEMA_VERSION } from '../../core/db/schema';
import { createRepo } from '../../plates/data/repo';
import { createSiteRepo } from '../../site/data/repo';
import { memoryFiles, testId } from '../../test/memoryFiles';
import { nodeDb } from '../../test/nodeDb';
import { createSunRepo } from './repo';

const sha256 = async (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
const study = { lat: 13.62, lng: 123.19, date: '2026-06-21', time: '09:00', utcOffsetMinutes: 480 };

function setup(version?: number) {
  const db = nodeDb();
  migrate(db, version);
  const files = memoryFiles().store;
  const deps = { db, files, sha256, newId: testId, now: () => 5000 } satisfies BackupDeps;
  return { db, files, deps, repo: createRepo(deps), site: createSiteRepo(deps), sun: createSunRepo(deps) };
}
type T = ReturnType<typeof setup>;

function seed(t: T) {
  const project = t.repo.saveProject({ name: 'Studio', subject: '' });
  const submission = t.repo.saveSubmission({ projectId: project, title: 'Mid', dueAt: 9000, printLeadHours: 1 });
  const plate = t.repo.savePlate({ submissionId: submission, name: 'SA', sheetSize: 'A1', scale: '', type: 'SITE_ANALYSIS' });
  return { project, submission, plate };
}
const sunItem = (t: T, plate: string) => t.repo.checklist(plate).find((i) => i.systemKey === 'SUN_DIAGRAM');

test('migrating from version 2 keeps the data and adds the sun item to site analysis plates only', () => {
  const t = setup(2);
  t.db.exec(`
    INSERT INTO project (id, name, subject, createdAt) VALUES ('p', 'Studio', '', 1);
    INSERT INTO submission (id, projectId, title, dueAt, printLeadHours) VALUES ('s', 'p', 'Mid', 9, 1);
    INSERT INTO plate VALUES ('a', 's', 'SA', 'A1', '', 'SITE_ANALYSIS', 'DONE', 0), ('b', 's', 'FP', 'A1', '', 'FLOOR_PLAN', 'DONE', 1);
    INSERT INTO checklist_item VALUES ('c', 'a', 'Scale', 1, 0, NULL), ('d', 'a', 'Site entries present', 0, 1, 'SITE_ENTRIES');
    INSERT INTO site_entry (id, projectId, type, tags, note, createdAt) VALUES ('e', 'p', 'TEXT', '[]', 'Breeze', 2);
  `);
  migrate(t.db);
  expect(SCHEMA_VERSION).toBe(3);
  expect(t.repo.checklist('a')).toMatchObject([
    { id: 'c', done: true },
    { id: 'd', done: true },
    { label: 'Sun diagram present', done: false, position: 2, systemKey: 'SUN_DIAGRAM' },
  ]);
  expect(t.repo.checklist('b')).toEqual([]);
  expect(t.site.entries('p')).toMatchObject([{ id: 'e', note: 'Breeze' }]);
  expect(t.db.all('PRAGMA foreign_key_check')).toEqual([]);
});

test('the sun item is ticked by the app while the project has a diagram', () => {
  const t = setup();
  const { project, plate } = seed(t);
  expect(sunItem(t, plate)).toMatchObject({ label: 'Sun diagram present', done: false });
  t.repo.setItemDone(sunItem(t, plate)!.id, true);
  expect(sunItem(t, plate)!.done).toBe(false);
  const id = t.sun.addSnapshot({ projectId: project, ...study, png: PNG });
  expect(sunItem(t, plate)!.done).toBe(true);
  expect(t.sun.snapshots(project)).toMatchObject([{ id, ...study }]);
  t.sun.deleteSnapshot(id);
  expect(sunItem(t, plate)!.done).toBe(false);
});

test("another project's diagram does not tick the item", () => {
  const t = setup();
  const { plate } = seed(t);
  t.sun.addSnapshot({ projectId: seed(t).project, ...study, png: PNG });
  expect(sunItem(t, plate)!.done).toBe(false);
});

test('both app-ticked items follow the plate type', () => {
  const t = setup();
  const { submission, plate } = seed(t);
  const base = { id: plate, submissionId: submission, name: 'SA', sheetSize: 'A1', scale: '' };
  t.repo.savePlate({ ...base, type: 'SECTION' });
  expect(t.repo.checklist(plate).filter((i) => i.systemKey)).toEqual([]);
  t.repo.savePlate({ ...base, type: 'SITE_ANALYSIS' });
  expect(t.repo.checklist(plate).flatMap((i) => i.systemKey ?? [])).toEqual(['SITE_ENTRIES', 'SUN_DIAGRAM']);
});

test('the startup sweep keeps diagram files; deleting a diagram or its project trashes them', () => {
  const t = setup();
  const { project } = seed(t);
  const first = t.sun.addSnapshot({ projectId: project, ...study, png: PNG });
  t.sun.addSnapshot({ projectId: project, ...study, png: PNG });
  t.repo.sweepFiles();
  expect(t.files.list('attachments')).toHaveLength(2);
  t.sun.deleteSnapshot(first);
  expect(t.files.list('attachments')).toHaveLength(1);
  t.repo.deleteProject(project);
  expect(t.files.list('attachments')).toHaveLength(0);
  expect(t.files.list('trash')).toHaveLength(2);
});

test('a diagram whose row cannot be saved leaves no file behind', () => {
  const t = setup();
  expect(() => t.sun.addSnapshot({ projectId: 'nope', ...study, png: PNG })).toThrow();
  expect(t.files.list('attachments')).toEqual([]);
});

test('the site position is saved on the project, and impossible ones are refused', () => {
  const t = setup();
  const { project } = seed(t);
  t.sun.setSite(project, 13.6218, 123.1948);
  expect(t.repo.project(project)).toMatchObject({ siteLat: 13.6218, siteLng: 123.1948 });
  for (const [lat, lng] of [[91, 0], [0, 181], [NaN, 0]]) expect(() => t.sun.setSite(project, lat, lng)).toThrow(/latitude/i);
  expect(t.repo.project(project)).toMatchObject({ siteLat: 13.6218 });
});

test('export and restore carry diagrams with their files', async () => {
  const a = setup();
  const { project } = seed(a);
  a.sun.addSnapshot({ projectId: project, ...study, png: PNG });
  await exportBackup(a.deps, 'out.charrette');
  const b = setup();
  b.files.write('in.charrette', a.files.read('out.charrette'));
  await restoreBackup(b.deps, 'in.charrette');
  const [restored] = b.sun.snapshots(project);
  expect(restored).toMatchObject(study);
  expect(b.files.read(restored.filePath)).toEqual(PNG);
  b.repo.sweepFiles();
  expect(b.files.exists(restored.filePath)).toBe(true);
});

test('a diagram whose file is gone does not block the export', async () => {
  const t = setup();
  const { project } = seed(t);
  t.sun.addSnapshot({ projectId: project, ...study, png: PNG });
  t.files.delete(t.sun.snapshots(project)[0].filePath);
  expect(await exportBackup(t.deps, 'out.charrette')).toEqual({ missing: 1 });
  await restoreBackup(t.deps, 'out.charrette');
  expect(t.sun.snapshots(project)).toEqual([]);
});

test.each(['v1', 'v2'])('a real %s backup file still restores and gains the sun item', async (version) => {
  const t = setup();
  t.files.write('old.charrette', new Uint8Array(readFileSync(`src/test/fixtures/${version}.charrette`)));
  await restoreBackup(t.deps, 'old.charrette');
  const [project] = t.repo.projects();
  const [submission] = t.repo.submissions(project.id);
  const [site, other] = t.repo.plates(submission.id);
  const keys = t.repo.checklist(site.id).flatMap((i) => i.systemKey ?? []);
  expect(keys).toEqual(['SITE_ENTRIES', 'SUN_DIAGRAM']);
  expect(t.repo.checklist(site.id).map((i) => i.position)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  expect(t.repo.checklist(other.id).filter((i) => i.systemKey)).toEqual([]);
  expect(t.site.entries(project.id)).toHaveLength(version === 'v2' ? 2 : 0);
});

test('diagrams stay on the phone: not sent to the cloud, and kept by a cloud restore', async () => {
  const t = setup();
  const { project, plate } = seed(t);
  t.sun.addSnapshot({ projectId: project, ...study, png: PNG });
  const cloud = toCloudData(collectData(t.db));
  expect(cloud.sunSnapshots).toEqual([]);
  expect(JSON.stringify(cloud)).not.toContain('13.62');
  // A copy made by the Phase 2 app has neither the list nor the checklist item.
  const { sunSnapshots: _, ...old } = JSON.parse(JSON.stringify(cloud));
  old.checklistItems = old.checklistItems.filter((i: any) => i.systemKey !== 'SUN_DIAGRAM');
  await restoreData(t.deps, parseData(old));
  expect(t.files.exists(t.sun.snapshots(project)[0].filePath)).toBe(true);
  expect(sunItem(t, plate)!.done).toBe(true);
});

test.each([
  ['date', '2026-6-1'], ['time', '9am'], ['utcOffsetMinutes', 1.5], ['filePath', '../evil.png'], ['projectId', '00000000-0000-4000-8000-999999999999'],
])('a backup with a bad diagram %s is rejected', (column, value) => {
  const t = setup();
  t.sun.addSnapshot({ projectId: seed(t).project, ...study, png: PNG });
  const data = JSON.parse(JSON.stringify(collectData(t.db)));
  parseData(data);
  data.sunSnapshots[0][column] = value;
  expect(() => parseData(data)).toThrow();
});
