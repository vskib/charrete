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

/** Total size a plain zip can describe. */
const MAX_ARCHIVE_BYTES = 0xf0000000;

/** Every file path in the data. A new table with files must be added here. */
const mediaPaths = (data: BackupData): string[] => [
  ...data.attachments.map((a) => a.filePath),
  ...data.siteEntries.flatMap((e) => (e.filePath ? [e.filePath] : [])),
  ...data.sunSnapshots.map((s) => s.filePath),
];

const entryName = (filePath: string) => `files/${filePath.split('/').pop()}`;
const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
const decode = (bytes: Uint8Array) => JSON.parse(new TextDecoder().decode(bytes));

export async function exportBackup({ db, files, sha256, now }: BackupDeps, path: string): Promise<{ missing: number }> {
  const data = collectData(db);
  const all = mediaPaths(data);
  const present = all.filter((p) => files.exists(p));
  const missing = all.length - present.length;
  // A missing file drops its photo or diagram row, but a site entry keeps its note, tags and place.
  const exported: BackupData = {
    ...data,
    attachments: data.attachments.filter((a) => present.includes(a.filePath)),
    sunSnapshots: data.sunSnapshots.filter((s) => present.includes(s.filePath)),
    siteEntries: data.siteEntries.map((e) => (e.filePath && !present.includes(e.filePath) ? { ...e, filePath: null } : e)),
  };
  const part = `${path}.part`;
  const out = files.openWrite(part);
  let total = 0;
  try {
    const zip = zipWriter(out);
    const sums: Manifest['files'] = [];
    for (const filePath of present) {
      const bytes = files.read(filePath);
      total += bytes.length;
      if (total > MAX_ARCHIVE_BYTES) throw new Error('There is too much media for one backup file (about 4 GB). Delete some entries first.');
      const name = entryName(filePath);
      zip.add(name, bytes);
      sums.push({ name, size: bytes.length, sha256: await sha256(bytes) });
    }
    const body = encode(exported);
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
  // Read it back before trusting it, and before replacing an older export.
  const written = files.openRead(part);
  try {
    await verify(readZip(written), { sha256 } as BackupDeps);
  } finally {
    written.close();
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
  if (mediaPaths(data).some((p) => !listed.has(entryName(p)))) throw invalid;
  return data;
}

/** Saves what is there now, so a restore can itself be undone. */
async function saveSafetyCopy(deps: BackupDeps) {
  await exportBackup(deps, SAFETY_BACKUP);
}

/** Cleanup after a commit. A failure here is harmless: the next app start sweeps again. */
function sweepTo(deps: BackupDeps, data: BackupData) {
  try {
    sweep(deps.files, new Set(mediaPaths(data)), deps.now());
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
      const copyIn = (old: string) => {
        const filePath = `attachments/${newId()}.${old.split('.').pop()}`;
        written.push(filePath);
        files.write(filePath, entries.get(entryName(old))!.read());
        return filePath;
      };
      incoming = {
        ...data,
        attachments: data.attachments.map((a) => ({ ...a, filePath: copyIn(a.filePath) })),
        sunSnapshots: data.sunSnapshots.map((s) => ({ ...s, filePath: copyIn(s.filePath) })),
        siteEntries: data.siteEntries.map((e) => (e.filePath ? { ...e, filePath: copyIn(e.filePath) } : e)),
      };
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
    sunSnapshots: current.sunSnapshots.filter((s) => data.projects.some((p) => p.id === s.projectId)),
    // Text entries come from the cloud (with this phone's coordinates); media entries exist only here.
    siteEntries: [
      ...data.siteEntries.map((e) => {
        const here = current.siteEntries.find((c) => c.id === e.id);
        return here ? { ...e, lat: here.lat, lng: here.lng, heading: here.heading } : e;
      }),
      ...current.siteEntries.filter((e) => e.type !== 'TEXT' && data.projects.some((p) => p.id === e.projectId)),
    ],
  };
  // Keep the order this phone had them in.
  const order = new Map(current.siteEntries.map((e, i) => [e.id, i]));
  merged.siteEntries.sort((a, b) => a.createdAt - b.createdAt || (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  replaceAll(deps.db, merged);
  sweepTo(deps, merged);
}
