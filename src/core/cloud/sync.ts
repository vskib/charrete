import { restoreData, type BackupDeps } from '../backup/archive';
import { collectData, parseData, toCloudData, type BackupData } from '../backup/data';
import { getMeta, setMeta } from '../db/meta';

export interface CloudPort {
  /** Replaces the cloud copy only if it is still at `baseRevision` (0 = none yet). */
  push(baseRevision: number, data: BackupData): Promise<number | 'stale'>;
  latest(): Promise<{ revision: number; data: unknown } | null>;
}

export type BackupResult = 'saved' | 'unchanged' | 'conflict';

type CloudState = { userId: string; revision: number; hash: string; at: number };

export function cloudState(deps: Pick<BackupDeps, 'db'>, userId: string): CloudState | null {
  const state = JSON.parse(getMeta(deps.db, 'cloud') ?? 'null') as CloudState | null;
  return state?.userId === userId ? state : null;
}

const hashOf = (deps: BackupDeps, data: BackupData) => deps.sha256(new TextEncoder().encode(JSON.stringify(data)));

export async function backupToCloud(
  deps: BackupDeps,
  port: CloudPort,
  userId: string,
  { overwrite = false } = {},
): Promise<BackupResult> {
  const data = toCloudData(collectData(deps.db));
  const hash = await hashOf(deps, data);
  const state = cloudState(deps, userId);
  if (!overwrite && state?.hash === hash) return 'unchanged';
  const base = overwrite ? ((await port.latest())?.revision ?? 0) : (state?.revision ?? 0);
  const revision = await port.push(base, data);
  if (revision === 'stale') return 'conflict';
  setMeta(deps.db, 'cloud', JSON.stringify({ userId, revision, hash, at: deps.now() } satisfies CloudState));
  return 'saved';
}

export async function restoreFromCloud(deps: BackupDeps, port: CloudPort, userId: string): Promise<void> {
  const copy = await port.latest();
  if (!copy) throw new Error('There is no cloud backup for this account yet.');
  await restoreData(deps, parseData(copy.data));
  const hash = await hashOf(deps, toCloudData(collectData(deps.db)));
  setMeta(deps.db, 'cloud', JSON.stringify({ userId, revision: copy.revision, hash, at: deps.now() } satisfies CloudState));
}
