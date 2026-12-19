import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import { exportBackup, restoreBackup, restoreData, type BackupDeps } from '../../core/backup/archive';
import { collectData, parseData, toCloudData } from '../../core/backup/data';
import { migrate } from '../../core/db/schema';
import { createRepo } from '../../plates/data/repo';
import { memoryFiles, testId } from '../../test/memoryFiles';
import { nodeDb } from '../../test/nodeDb';
import { createSiteRepo } from './repo';

const sha256 = async (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

function setup(version?: number) {
  const db = nodeDb();
  migrate(db, version);
  const files = memoryFiles().store;
  const deps = { db, files, sha256, newId: testId, now: () => 5000 } satisfies BackupDeps;
  return { db, files, deps, repo: createRepo(deps), site: createSiteRepo(deps) };
}

function seed(t: ReturnType<typeof setup>) {
  const project = t.repo.saveProject({ name: 'Studio', subject: '' });
  const submission = t.repo.saveSubmission({ projectId: project, title: 'Mid', dueAt: 9000, printLeadHours: 1 });
  const plate = t.repo.savePlate({ submissionId: submission, name: 'SA', sheetSize: 'A1', scale: '', type: 'SITE_ANALYSIS' });
  return { project, submission, plate };
}

const where = { lat: 13.62, lng: 123.19, heading: 90 };
const PHOTO = new Uint8Array([1, 2, 3, 4]);
const siteItem = (t: ReturnType<typeof setup>, plate: string) => t.repo.checklist(plate).find((i) => i.systemKey === 'SITE_ENTRIES');

test('the site analysis item is ticked by the app while the project has entries', () => {
  const t = setup();
  const { project, plate } = seed(t);
  expect(siteItem(t, plate)).toMatchObject({ label: 'Site entries present', done: false });
  const id = t.site.addEntry({ projectId: project, type: 'TEXT', note: 'Busy road', tags: ['Noise'] });
  expect(siteItem(t, plate)!.done).toBe(true);
  t.site.deleteEntry(id);
  expect(siteItem(t, plate)!.done).toBe(false);
});

test('the site item cannot be ticked or removed by hand', () => {
  const t = setup();
  const { plate } = seed(t);
  const item = siteItem(t, plate)!;
  t.repo.setItemDone(item.id, true);
  t.repo.removeChecklistItem(item.id);
  expect(siteItem(t, plate)).toMatchObject({ done: false });
});

test('the site item follows the plate type', () => {
  const t = setup();
  const { submission, plate } = seed(t);
  const base = { id: plate, submissionId: submission, name: 'SA', sheetSize: 'A1', scale: '' };
  t.repo.savePlate({ ...base, type: 'FLOOR_PLAN' });
  expect(siteItem(t, plate)).toBeUndefined();
  t.repo.savePlate({ ...base, type: 'SITE_ANALYSIS' });
  t.repo.savePlate({ ...base, type: 'SITE_ANALYSIS' });
  expect(t.repo.checklist(plate).filter((i) => i.systemKey === 'SITE_ENTRIES')).toHaveLength(1);
});

test('entries keep media, tags and place, newest first, and filter by tag', () => {
  const t = setup();
  const { project } = seed(t);
  t.site.addEntry({ projectId: project, type: 'PHOTO', note: '', tags: ['Access'], fix: where, media: { bytes: PHOTO, extension: 'jpg' } });
  t.site.addEntry({ projectId: project, type: 'TEXT', note: 'loud', tags: ['noise'] });
  const [text, photo] = t.site.entries(project);
  expect(text).toMatchObject({ type: 'TEXT', lat: null, filePath: null, tags: ['noise'] });
  expect(photo).toMatchObject({ type: 'PHOTO', lat: 13.62, lng: 123.19, heading: 90, tags: ['access'] });
  expect(t.files.read(photo.filePath!)).toEqual(PHOTO);
  expect(t.site.entries(project, 'access').map((e) => e.id)).toEqual([photo.id]);
});

test('an entry without the content its type needs is refused and leaves no file', () => {
  const t = setup();
  const { project } = seed(t);
  expect(() => t.site.addEntry({ projectId: project, type: 'PHOTO', note: '', tags: [] })).toThrow();
  expect(() => t.site.addEntry({ projectId: project, type: 'TEXT', note: '  ', tags: [] })).toThrow();
  expect(() => t.site.addEntry({ projectId: 'nope', type: 'VOICE', note: '', tags: [], media: { bytes: PHOTO, extension: 'm4a' } })).toThrow();
  expect(t.files.list('attachments')).toEqual([]);
});

test('the startup sweep keeps site files; deleting the project trashes them', () => {
  const t = setup();
  const { project } = seed(t);
  t.site.addEntry({ projectId: project, type: 'VOICE', note: '', tags: [], media: { bytes: PHOTO, extension: 'm4a' } });
  t.repo.sweepFiles();
  expect(t.files.list('attachments')).toHaveLength(1);
  t.repo.deleteProject(project);
  expect(t.files.list('attachments')).toEqual([]);
  expect(t.files.list('trash')).toHaveLength(1);
});

test('migrating filled version 1 data keeps it and adds the site item unticked', () => {
  const t = setup(1);
  t.db.exec(`
    INSERT INTO project (id, name, subject, createdAt) VALUES ('p', 'Old', '', 1);
    INSERT INTO submission (id, projectId, title, dueAt, printLeadHours) VALUES ('s', 'p', 'Mid', 9, 1);
    INSERT INTO plate VALUES ('pl', 's', 'SA', 'A1', '', 'SITE_ANALYSIS', 'DONE', 0);
    INSERT INTO plate VALUES ('pl2', 's', 'FP', 'A1', '', 'FLOOR_PLAN', 'DONE', 1);
    INSERT INTO checklist_item VALUES ('c', 'pl', 'Scale', 1, 0);
  `);
  migrate(t.db);
  expect(t.repo.checklist('pl').map((i) => [i.label, i.done, i.systemKey])).toEqual([
    ['Scale', true, null],
    ['Site entries present', false, 'SITE_ENTRIES'],
    ['Sun diagram present', false, 'SUN_DIAGRAM'],
  ]);
  expect(t.repo.checklist('pl').at(-1)!.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  expect(t.repo.checklist('pl2')).toEqual([]);
  expect(t.db.all('PRAGMA foreign_key_check')).toEqual([]);
});

test('a backup made by the Phase 1 app still restores', async () => {
  const t = setup();
  t.files.write('v1.charrette', new Uint8Array(readFileSync('src/test/fixtures/v1.charrette')));
  await restoreBackup(t.deps, 'v1.charrette');
  const [project] = t.repo.projects();
  expect(project.name).toBe('Studio 3: Community Library');
  const [submission] = t.repo.submissions(project.id);
  const [site, floor] = t.repo.plates(submission.id);
  expect(siteItem(t, site.id)).toMatchObject({ done: false });
  expect(t.repo.checklist(floor.id)).toHaveLength(6);
  expect(t.files.read(t.repo.attachments(site.id)[0].filePath)).toEqual(new Uint8Array([0xff, 0xd8, 1, 2, 3]));
});

test('export and restore carry site entries with their files and places', async () => {
  const a = setup();
  const { project } = seed(a);
  a.site.addEntry({ projectId: project, type: 'PHOTO', note: 'gate', tags: ['access'], fix: where, media: { bytes: PHOTO, extension: 'jpg' } });
  await exportBackup(a.deps, 'out.charrette');
  const b = setup();
  b.files.write('in.charrette', a.files.read('out.charrette'));
  await restoreBackup(b.deps, 'in.charrette');
  const [restored] = b.site.entries(project);
  expect(restored).toMatchObject({ note: 'gate', lat: 13.62, heading: 90, tags: ['access'] });
  expect(b.files.read(restored.filePath!)).toEqual(PHOTO);
});

test('cloud data holds only text entries, with no coordinates or file references anywhere', () => {
  const t = setup();
  const { project } = seed(t);
  t.db.run('UPDATE project SET siteLat = 13.62, siteLng = 123.19');
  t.site.addEntry({ projectId: project, type: 'PHOTO', note: 'secret', tags: [], fix: where, media: { bytes: PHOTO, extension: 'jpg' } });
  t.site.addEntry({ projectId: project, type: 'TEXT', note: 'loud', tags: ['noise'], fix: where });
  const cloud = toCloudData(collectData(t.db));
  expect(cloud.siteEntries.map((e) => e.note)).toEqual(['loud']);
  const json = JSON.stringify(cloud);
  expect(json).not.toMatch(/13\.62|123\.19|attachments\//);
  expect(json).not.toMatch(/"(siteLat|siteLng|lat|lng|heading|filePath|sketch)":(?!null)/);
});

test('a cloud restore keeps what exists only on the phone', async () => {
  const t = setup();
  const { project } = seed(t);
  t.site.addEntry({ projectId: project, type: 'PHOTO', note: 'keep', tags: [], fix: where, media: { bytes: PHOTO, extension: 'jpg' } });
  t.site.addEntry({ projectId: project, type: 'TEXT', note: 'loud', tags: [], fix: where });
  const before = t.site.entries(project);
  await restoreData(t.deps, parseData(JSON.parse(JSON.stringify(toCloudData(collectData(t.db))))));
  expect(t.site.entries(project)).toEqual(before);
  expect(t.files.list('attachments')).toHaveLength(1);
});
