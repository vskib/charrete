import { createHash } from 'crypto';
import { createRepo } from '../../plates/data/repo';
import { memoryFiles, testId } from '../../test/memoryFiles';
import { nodeDb } from '../../test/nodeDb';
import type { BackupDeps } from '../backup/archive';
import { migrate } from '../db/schema';
import { backupToCloud, restoreFromCloud, type CloudPort } from './sync';

const sha256 = async (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

function fakeServer() {
  let stored: { revision: number; data: unknown } | null = null;
  const port: CloudPort = {
    push: async (base, data) => {
      if (base !== (stored?.revision ?? 0)) return 'stale';
      stored = { revision: base + 1, data: JSON.parse(JSON.stringify(data)) };
      return stored.revision;
    },
    latest: async () => stored,
  };
  return { port, get: () => stored };
}

function phone() {
  const db = nodeDb();
  migrate(db);
  const files = memoryFiles().store;
  const repo = createRepo({ db, files, newId: testId, now: () => 1 });
  const deps: BackupDeps = { db, files, sha256, newId: testId, now: () => 2 };
  return { db, repo, deps };
}

test('backs up, then skips when nothing changed', async () => {
  const server = fakeServer();
  const a = phone();
  a.repo.saveProject({ name: 'One', subject: '' });
  expect(await backupToCloud(a.deps, server.port, 'user-a')).toBe('saved');
  expect(await backupToCloud(a.deps, server.port, 'user-a')).toBe('unchanged');
  expect(server.get()!.revision).toBe(1);
});

test('a fresh install cannot overwrite the cloud copy by accident', async () => {
  const server = fakeServer();
  const a = phone();
  a.repo.saveProject({ name: 'Precious', subject: '' });
  await backupToCloud(a.deps, server.port, 'user-a');
  const fresh = phone();
  expect(await backupToCloud(fresh.deps, server.port, 'user-a')).toBe('conflict');
  expect(server.get()!.revision).toBe(1);

  await restoreFromCloud(fresh.deps, server.port, 'user-a');
  expect(fresh.repo.projects().map((p) => p.name)).toEqual(['Precious']);
  expect(await backupToCloud(fresh.deps, server.port, 'user-a')).toBe('unchanged');
});

test('overwriting the cloud copy is possible when asked for', async () => {
  const server = fakeServer();
  const a = phone();
  await backupToCloud(a.deps, server.port, 'user-a');
  const b = phone();
  b.repo.saveProject({ name: 'Mine', subject: '' });
  expect(await backupToCloud(b.deps, server.port, 'user-a', { overwrite: true })).toBe('saved');
  expect(server.get()!.revision).toBe(2);
});

test('signing in as someone else does not reuse the previous account history', async () => {
  const server = fakeServer();
  const a = phone();
  a.repo.saveProject({ name: 'One', subject: '' });
  await backupToCloud(a.deps, server.port, 'user-a');
  const otherServer = fakeServer();
  expect(await backupToCloud(a.deps, otherServer.port, 'user-b')).toBe('saved');
});

test('restoring when there is no cloud copy changes nothing', async () => {
  const a = phone();
  a.repo.saveProject({ name: 'Keep', subject: '' });
  await expect(restoreFromCloud(a.deps, fakeServer().port, 'user-a')).rejects.toThrow(/no cloud backup/i);
  expect(a.repo.projects()).toHaveLength(1);
});
