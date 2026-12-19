import { SCHEMA_VERSION } from '../db/schema';
import type { Db } from '../db/types';
import { sweep } from '../files/sweep';
import type { FileStore } from '../files/types';
import { collectData, parseData, replaceAll, type BackupData } from './data';
import { readZip, zipWriter, type ZipEntry } from './zip';

export const FORMAT_VERSION = 1;
export const SAFETY_BACKUP = 'backups/before-restore.charrette';

export type BackupDeps = {
  db: Db;
  files: FileStore;
  sha256: (bytes: Uint8Array) => Promise<string>;
  newId: () => string;
  now: () => number;
};

type Sum = { size: number; sha256: string };
type Manifest = {
  format: 'charrette-backup';
  formatVersion: number;
  schemaVersion: number;
  createdAt: number;
  data: Sum;
  files: (Sum & { name: string })[];
};

const entryName = (filePath: string) => `files/${filePath.split('/').pop()}`;
const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
const decode = (bytes: Uint8Array) => JSON.parse(new TextDecoder().decode(bytes));

export async function exportBackup({ db, files, sha256, now }: BackupDeps, path: string): Promise<{ missing: number }> {
  const data = collectData(db);
  const present = data.attachments.filter((a) => files.exists(a.filePath));
  const missing = data.attachments.length - present.length;
  const part = `${path}.part`;
  const out = files.openWrite(part);
  try {
    const zip = zipWriter(out);
    const sums: Manifest['files'] = [];
    for (const attachment of present) {
      const bytes = files.read(attachment.filePath);
      const name = entryName(attachment.filePath);
      zip.add(name, bytes);
      sums.push({ name, size: bytes.length, sha256: await sha256(bytes) });
    }
    const body = encode({ ...data, attachments: present });
    zip.add('data.json', body);
    const manifest: Manifest = {
      format: 'charrette-backup',
      formatVersion: FORMAT_VERSION,
      schemaVersion: SCHEMA_VERSION,
      createdAt: now(),
      data: { size: body.length, sha256: await sha256(body) },
      files: sums,
    };
    zip.add('manifest.json', encode(manifest));
    zip.finish();
  } finally {
    out.close();
  }
  files.delete(path);
  files.move(part, path);
  return { missing };
}

/** Checks the whole file before anything on the phone is touched. */
async function verify(entries: Map<string, ZipEntry>, { sha256 }: BackupDeps): Promise<BackupData> {
  const invalid = new Error('This is not a Charrette backup, or the file is damaged.');
  const matches = async (entry: ZipEntry | undefined, sum: Sum) =>
    !!entry && entry.size === sum.size && (await sha256(entry.read())) === sum.sha256;

  const raw = entries.get('manifest.json');
  if (!raw) throw invalid;
  const manifest = decode(raw.read()) as Manifest;
  if (manifest.format !== 'charrette-backup') throw invalid;
  if (manifest.formatVersion > FORMAT_VERSION || manifest.schemaVersion > SCHEMA_VERSION) {
    throw new Error('This backup was made by a newer version of Charrette. Update the app first.');
  }
  const dataEntry = entries.get('data.json');
  if (!(await matches(dataEntry, manifest.data))) throw invalid;
  const data = parseData(decode(dataEntry!.read()));

  const listed = new Set(manifest.files.map((f) => f.name));
  if (entries.size !== listed.size + 2) throw invalid;
  for (const file of manifest.files) {
    if (!(await matches(entries.get(file.name), file))) throw invalid;
  }
  if (data.attachments.some((a) => !listed.has(entryName(a.filePath)))) throw invalid;
  return data;
}

/** Saves what is there now, so a restore can itself be undone. */
async function saveSafetyCopy(deps: BackupDeps) {
  await exportBackup(deps, SAFETY_BACKUP);
}

/** Cleanup after a commit. A failure here is harmless: the next app start sweeps again. */
function sweepTo(deps: BackupDeps, data: BackupData) {
  try {
    sweep(deps.files, new Set(data.attachments.map((a) => a.filePath)), deps.now());
  } catch {
    // left for the next start
  }
}

export async function restoreBackup(deps: BackupDeps, path: string): Promise<void> {
  const { db, files, newId } = deps;
  const source = files.openRead(path);
  try {
    if (source.size < 22) throw new Error('This is not a Charrette backup, or the file is damaged.');
    const entries = readZip(source);
    const data = await verify(entries, deps);
    // Restoring the safety copy itself must not overwrite it first.
    if (path !== SAFETY_BACKUP) await saveSafetyCopy(deps);

    // Incoming photos get new names, so they can never overwrite current ones.
    const written: string[] = [];
    let incoming: BackupData;
    try {
      const attachments = data.attachments.map((a) => {
        const filePath = `attachments/${newId()}.${a.filePath.split('.').pop()}`;
        written.push(filePath);
        files.write(filePath, entries.get(entryName(a.filePath))!.read());
        return { ...a, filePath };
      });
      incoming = { ...data, attachments };
      replaceAll(db, incoming);
    } catch (e) {
      // Nothing was committed, so the new files are unused.
      for (const p of written) files.delete(p);
      throw e;
    }
    sweepTo(deps, incoming);
  } finally {
    source.close();
  }
}

/** Restores text data (from the cloud), keeping this phone's photos and coordinates where they still belong. */
export async function restoreData(deps: BackupDeps, data: BackupData): Promise<void> {
  await saveSafetyCopy(deps);
  const current = collectData(deps.db);
  const plates = new Set(data.plates.map((p) => p.id));
  const local = new Map(current.projects.map((p) => [p.id, p]));
  const merged: BackupData = {
    ...data,
    projects: data.projects.map((p) => ({
      ...p,
      siteLat: local.get(p.id)?.siteLat ?? null,
      siteLng: local.get(p.id)?.siteLng ?? null,
    })),
    attachments: current.attachments.filter((a) => plates.has(a.plateId)),
  };
  replaceAll(deps.db, merged);
  sweepTo(deps, merged);
}
