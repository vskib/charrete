import { migrate } from '../../core/db/schema';
import { memoryFiles, testId } from '../../test/memoryFiles';
import { nodeDb } from '../../test/nodeDb';
import { createRepo } from '../data/repo';
import { createReconciler, type NotificationPort, type NotificationRequest } from './reconcile';

const at = (d: number, h = 0) => new Date(2027, 2, d, h).getTime();

function setup() {
  const db = nodeDb();
  migrate(db);
  let time = at(1);
  const repo = createRepo({ db, files: memoryFiles().store, newId: testId, now: () => time });
  const scheduled = new Map<string, NotificationRequest>();
  const shown: NotificationRequest[] = [];
  const state = { permitted: true, failOn: '' };
  const port: NotificationPort = {
    canNotify: async () => state.permitted,
    scheduled: async () => [...scheduled.values()].map((r) => ({ id: r.id, at: r.at })),
    schedule: async (r) => {
      if (state.failOn && r.id.endsWith(state.failOn)) throw new Error('boom');
      if (r.at === null) shown.push(r);
      else scheduled.set(r.id, r);
    },
    cancel: async (id) => void scheduled.delete(id),
  };
  const reconcile = createReconciler(db, repo, port, () => time);
  const project = repo.saveProject({ name: 'Studio 3', subject: '' });
  const sub = repo.saveSubmission({ projectId: project, title: 'Midterm', dueAt: at(20, 17), printLeadHours: 24 });
  return { repo, sub, project, scheduled, shown, state, reconcile, setTime: (t: number) => (time = t) };
}

test('schedules each reminder once, however often it runs', async () => {
  const t = setup();
  await t.reconcile();
  await Promise.all([t.reconcile(), t.reconcile()]);
  expect([...t.scheduled.keys()].sort()).toEqual(
    ['DAY_BEFORE', 'HEADS_UP', 'LAST_CALL', 'PRINT'].map((k) => `sub-${t.sub}-${k}`),
  );
  expect(t.scheduled.get(`sub-${t.sub}-PRINT`)).toMatchObject({ at: at(19, 17), alarmClock: true, submissionId: t.sub });
  expect(t.scheduled.get(`sub-${t.sub}-LAST_CALL`)!.alarmClock).toBe(false);
  expect(t.shown).toEqual([]);
});

test('re-issues reminders the phone may have dropped', async () => {
  const t = setup();
  await t.reconcile();
  const spy: string[] = [];
  t.scheduled.forEach((_r, id) => t.scheduled.set(id, { ...t.scheduled.get(id)!, title: 'stale' }));
  await t.reconcile();
  t.scheduled.forEach((r) => spy.push(r.title));
  expect(spy).not.toContain('stale');
});

test('editing the due date moves the reminders', async () => {
  const t = setup();
  await t.reconcile();
  t.repo.saveSubmission({ id: t.sub, projectId: t.project, title: 'Midterm', dueAt: at(25, 17), printLeadHours: 24 });
  await t.reconcile();
  expect(t.scheduled.get(`sub-${t.sub}-PRINT`)!.at).toBe(at(24, 17));
});

test.each(['submitted', 'deleted'])('cancels reminders when a submission is %s', async (how) => {
  const t = setup();
  await t.reconcile();
  if (how === 'submitted') t.repo.setSubmitted(t.sub, true);
  else t.repo.deleteProject(t.project);
  await t.reconcile();
  expect(t.scheduled.size).toBe(0);
});

test('past the print deadline it notifies once, and again only if the deadline changes', async () => {
  const t = setup();
  t.setTime(at(19, 20));
  await t.reconcile();
  await t.reconcile();
  expect(t.shown.map((r) => r.id)).toEqual([`sub-${t.sub}-NOW`]);
  t.repo.saveSubmission({ id: t.sub, projectId: t.project, title: 'Midterm', dueAt: at(20, 12), printLeadHours: 24 });
  await t.reconcile();
  expect(t.shown).toHaveLength(2);
});

test('without notification permission the immediate notice is kept for later', async () => {
  const t = setup();
  t.setTime(at(19, 20));
  t.state.permitted = false;
  await t.reconcile();
  expect(t.shown).toEqual([]);
  t.state.permitted = true;
  await t.reconcile();
  expect(t.shown).toHaveLength(1);
});

test('one reminder failing does not stop the rest, and the failure is reported', async () => {
  const t = setup();
  t.state.failOn = 'HEADS_UP';
  await expect(t.reconcile()).rejects.toThrow(/1 reminder/);
  expect(t.scheduled.size).toBe(3);
  t.state.failOn = '';
  await t.reconcile();
  expect(t.scheduled.size).toBe(4);
});

test('opening the app does not cancel a reminder the phone is still holding back', async () => {
  const t = setup();
  await t.reconcile();
  t.setTime(at(19, 14) + 60_000); // LAST_CALL is due but not yet delivered
  await t.reconcile();
  expect(t.scheduled.has(`sub-${t.sub}-LAST_CALL`)).toBe(true);
});

test('a held reminder for an old due date is still cancelled', async () => {
  const t = setup();
  await t.reconcile();
  t.setTime(at(17, 18));
  t.repo.saveSubmission({ id: t.sub, projectId: t.project, title: 'Midterm', dueAt: at(18, 17), printLeadHours: 24 });
  await t.reconcile();
  expect(t.scheduled.has(`sub-${t.sub}-LAST_CALL`)).toBe(false);
  expect(t.scheduled.has(`sub-${t.sub}-HEADS_UP`)).toBe(false);
});

test('no second notice when the send-to-print reminder was already set for that deadline', async () => {
  const t = setup();
  await t.reconcile();
  t.scheduled.delete(`sub-${t.sub}-PRINT`); // delivered
  t.setTime(at(19, 18));
  await t.reconcile();
  expect(t.shown).toEqual([]);
});
