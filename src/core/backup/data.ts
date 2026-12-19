import { transaction } from '../db/transaction';
import type { Db, SqlValue } from '../db/types';
import { PLATE_STATUSES, PLATE_TYPES, type Attachment, type ChecklistItem, type Plate, type Project, type Submission } from '../models';

export type BackupData = {
  projects: Project[];
  submissions: Submission[];
  plates: Plate[];
  checklistItems: ChecklistItem[];
  attachments: Attachment[];
};

type Check = (v: unknown) => boolean;
const text: Check = (v) => typeof v === 'string';
const id: Check = (v) => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const whole: Check = (v) => Number.isSafeInteger(v) && (v as number) >= 0;
const flag: Check = (v) => typeof v === 'boolean';
const orNull = (c: Check): Check => (v) => v === null || c(v);
const oneOf = (values: readonly string[]): Check => (v) => values.includes(v as string);
const real: Check = (v) => Number.isFinite(v);
const path: Check = (v) => typeof v === 'string' && /^attachments\/[0-9a-f-]+\.[a-z0-9]{1,5}$/i.test(v);

/** Every column of every backed-up table: how to check it, and (by key order) how to insert it. */
const TABLES = {
  projects: { table: 'project', columns: { id, name: text, subject: text, locationLabel: orNull(text), siteLat: orNull(real), siteLng: orNull(real), createdAt: whole } },
  submissions: { table: 'submission', columns: { id, projectId: id, title: text, dueAt: whole, printLeadHours: whole, completedAt: orNull(whole) } },
  plates: { table: 'plate', columns: { id, submissionId: id, name: text, sheetSize: text, scale: text, type: oneOf(PLATE_TYPES), status: oneOf(PLATE_STATUSES), position: whole } },
  checklistItems: { table: 'checklist_item', columns: { id, plateId: id, label: text, done: flag, position: whole } },
  attachments: { table: 'plate_attachment', columns: { id, plateId: id, filePath: path, createdAt: whole } },
} satisfies Record<keyof BackupData, { table: string; columns: Record<string, Check> }>;

const KEYS = Object.keys(TABLES) as (keyof BackupData)[];
const PARENTS = [
  ['submissions', 'projectId', 'projects'],
  ['plates', 'submissionId', 'submissions'],
  ['checklistItems', 'plateId', 'plates'],
  ['attachments', 'plateId', 'plates'],
] as const;

export function collectData(db: Db): BackupData {
  const out = {} as Record<string, any[]>;
  for (const key of KEYS) {
    const { table, columns } = TABLES[key];
    out[key] = db.all(`SELECT ${Object.keys(columns).join(', ')} FROM ${table} ORDER BY rowid`);
  }
  out.checklistItems = out.checklistItems.map((i) => ({ ...i, done: i.done === 1 }));
  return out as unknown as BackupData;
}

/** Accepts only well-formed data: known columns, valid values, unique ids, no dangling references. */
export function parseData(input: unknown): BackupData {
  const fail = (why: string): never => {
    throw new Error(`The backup data is invalid (${why}).`);
  };
  const source = (input ?? fail('empty')) as Record<string, unknown>;
  const out = {} as Record<string, Record<string, unknown>[]>;
  const ids = {} as Record<string, Set<unknown>>;
  for (const key of KEYS) {
    const rows = source[key];
    if (!Array.isArray(rows)) fail(`missing ${key}`);
    ids[key] = new Set();
    out[key] = (rows as unknown[]).map((row) => {
      const clean: Record<string, unknown> = {};
      for (const [column, check] of Object.entries(TABLES[key].columns)) {
        const value = (row as Record<string, unknown> | null)?.[column];
        if (!check(value)) fail(`${key}.${column}`);
        clean[column] = value;
      }
      if (ids[key].has(clean.id)) fail(`duplicate id in ${key}`);
      ids[key].add(clean.id);
      return clean;
    });
  }
  for (const [child, column, parent] of PARENTS) {
    if (out[child].some((row) => !ids[parent].has(row[column]))) fail(`${child} without ${parent}`);
  }
  return out as unknown as BackupData;
}

/** Replaces every row in one transaction: the single moment a restore takes effect. */
export function replaceAll(db: Db, data: BackupData): void {
  transaction(db, () => {
    db.run('DELETE FROM project'); // children cascade
    for (const key of KEYS) {
      const { table, columns } = TABLES[key];
      const names = Object.keys(columns);
      const sql = `INSERT INTO ${table} (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`;
      for (const row of data[key] as Record<string, unknown>[]) {
        db.run(sql, names.map((n) => (typeof row[n] === 'boolean' ? Number(row[n]) : (row[n] as SqlValue))));
      }
    }
  });
}

/** What may leave the phone: no photos, no coordinates. */
export function toCloudData(data: BackupData): BackupData {
  return { ...data, attachments: [], projects: data.projects.map((p) => ({ ...p, siteLat: null, siteLng: null })) };
}
