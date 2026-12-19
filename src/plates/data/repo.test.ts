import { migrate } from '../../core/db/schema';
import { memoryFiles, testId } from '../../test/memoryFiles';
import { nodeDb } from '../../test/nodeDb';
import { createRepo, DEFAULT_CHECKLIST, type Repo } from './repo';

function setup(now = () => 1000) {
  const db = nodeDb();
  migrate(db);
  const files = memoryFiles();
  const repo = createRepo({ db, files: files.store, newId: testId, now });
  return { db, files, repo };
}

function seed(repo: Repo) {
  const project = repo.saveProject({ name: ' Studio 3 ', subject: 'Design 3', locationLabel: 'Naga City' });
  const submission = repo.saveSubmission({ projectId: project, title: 'Midterm', dueAt: 5000, printLeadHours: 24 });
  const plate = repo.savePlate({ submissionId: submission, name: 'Plate 1', sheetSize: 'A1', scale: '1:100', type: 'SITE_PLAN' });
  return { project, submission, plate };
}

const count = (db: ReturnType<typeof nodeDb>, table: string) =>
  db.all<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`)[0].n;

test('a new plate gets its own copy of the default checklist', () => {
  const { repo } = setup();
  const { submission, plate } = seed(repo);
  const second = repo.savePlate({ submissionId: submission, name: 'Plate 2', sheetSize: 'A1', scale: '', type: 'SECTION' });
  expect(repo.checklist(plate).map((i) => i.label)).toEqual([...DEFAULT_CHECKLIST]);
  repo.removeChecklistItem(repo.checklist(plate)[0].id);
  expect(repo.checklist(second)).toHaveLength(DEFAULT_CHECKLIST.length);
  expect(repo.plates(submission).map((p) => p.name)).toEqual(['Plate 1', 'Plate 2']);
});

test('checklist items can be added and ticked', () => {
  const { repo } = setup();
  const { plate } = seed(repo);
  repo.addChecklistItem(plate, '  Contour lines ');
  const added = repo.checklist(plate).at(-1)!;
  expect(added).toMatchObject({ label: 'Contour lines', done: false });
  repo.setItemDone(added.id, true);
  expect(repo.checklist(plate).at(-1)!.done).toBe(true);
});

test('blank names and negative lead times are rejected', () => {
  const { repo } = setup();
  const { project, plate } = seed(repo);
  expect(() => repo.saveProject({ name: '  ', subject: '' })).toThrow(/name/i);
  expect(() => repo.addChecklistItem(plate, ' ')).toThrow(/label/i);
  expect(() => repo.saveSubmission({ projectId: project, title: 'x', dueAt: 1, printLeadHours: -1 })).toThrow(/lead/i);
});

test('editing a project keeps its id and creation time', () => {
  const { repo } = setup();
  const { project } = seed(repo);
  repo.saveProject({ id: project, name: 'Renamed', subject: 'D3' });
  expect(repo.project(project)).toMatchObject({ name: 'Renamed', createdAt: 1000, locationLabel: null });
  expect(repo.projects()).toHaveLength(1);
});

test('marking submitted records the time and can be undone', () => {
  const { repo } = setup();
  const { submission } = seed(repo);
  repo.setSubmitted(submission, true);
  expect(repo.submission(submission)!.completedAt).toBe(1000);
  repo.setSubmitted(submission, false);
  expect(repo.submission(submission)!.completedAt).toBeNull();
});

test('adding a photo copies it into private storage; deleting the project removes rows then files', () => {
  const { db, files, repo } = setup();
  const { project, plate } = seed(repo);
  const path = repo.addAttachment(plate, new Uint8Array([1, 2, 3]), 'JPG');
  expect(path).toMatch(/^attachments\/.+\.jpg$/);
  expect(files.store.read(path)).toEqual(new Uint8Array([1, 2, 3]));
  repo.deleteProject(project);
  for (const t of ['project', 'submission', 'plate', 'checklist_item', 'plate_attachment']) expect(count(db, t)).toBe(0);
  expect(files.store.exists(path)).toBe(false);
  expect(files.store.list('trash')).toHaveLength(1);
});

test('a photo for a missing plate leaves no file behind', () => {
  const { files, repo } = setup();
  expect(() => repo.addAttachment('nope', new Uint8Array([1]), 'jpg')).toThrow();
  expect(files.store.list('attachments')).toEqual([]);
});

test('the sweep moves unused files to trash and empties trash after 7 days', () => {
  let time = 1000;
  const { files, repo } = setup(() => time);
  const { plate } = seed(repo);
  const kept = repo.addAttachment(plate, new Uint8Array([1]), 'jpg');
  files.store.write('attachments/stray.jpg', new Uint8Array([2]));
  repo.sweepFiles();
  expect(files.store.exists(kept)).toBe(true);
  expect(files.store.list('attachments')).toHaveLength(1);
  expect(files.store.list('trash')).toHaveLength(1);
  time += 8 * 86_400_000;
  repo.sweepFiles();
  expect(files.store.list('trash')).toEqual([]);
});

test('a photo too large to be restored from a backup is refused up front', () => {
  const { files, repo } = setup();
  const { plate } = seed(repo);
  expect(() => repo.addAttachment(plate, new Uint8Array(50 * 1024 * 1024 + 1), 'jpg')).toThrow(/too large/i);
  expect(files.store.list('attachments')).toEqual([]);
});
