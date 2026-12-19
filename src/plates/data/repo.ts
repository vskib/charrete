import { MAX_FILE_BYTES } from '../../core/backup/zip';
import { transaction } from '../../core/db/transaction';
import type { Db, SqlValue } from '../../core/db/types';
import { referencedFiles, sweep, trashFile } from '../../core/files/sweep';
import type { FileStore } from '../../core/files/types';
import type { Attachment, ChecklistItem, Plate, PlateStatus, PlateType, Project, Submission } from '../../core/models';

export const DEFAULT_CHECKLIST = ['Scale', 'North arrow', 'Legend', 'Title block', 'Name', 'Sheet size'] as const;

/** Items on SITE_ANALYSIS plates that the app ticks from project data. */
const SYSTEM_ITEMS = [['SITE_ENTRIES', 'Site entries present'], ['SUN_DIAGRAM', 'Sun diagram present']] as const;

export type RepoDeps = { db: Db; files: FileStore; newId: () => string; now: () => number };
export type Repo = ReturnType<typeof createRepo>;

export type ProjectInput = { id?: string; name: string; subject: string; locationLabel?: string | null };
export type SubmissionInput = { id?: string; projectId: string; title: string; dueAt: number; printLeadHours: number };
export type PlateInput = { id?: string; submissionId: string; name: string; sheetSize: string; scale: string; type: PlateType };

function required(value: string, what: string): string {
  const trimmed = value.trim();
  if (!trimmed) throw new Error(`Enter a ${what}.`);
  return trimmed;
}

export function createRepo({ db, files, newId, now }: RepoDeps) {
  const one = <T>(sql: string, params: SqlValue[]) => db.all<T>(sql, params)[0] as T | undefined;
  const nextPosition = (table: 'plate' | 'checklist_item', column: string, parent: string) =>
    one<{ p: number }>(`SELECT COALESCE(MAX(position), -1) + 1 AS p FROM ${table} WHERE ${column} = ?`, [parent])!.p;

  /** Deletes a row (children cascade), then sets aside the photos that belonged to it. */
  function remove(table: 'project' | 'submission' | 'plate' | 'plate_attachment', id: string) {
    const before = referencedFiles(db);
    db.run(`DELETE FROM ${table} WHERE id = ?`, [id]);
    const after = referencedFiles(db);
    for (const path of before) if (!after.has(path)) trashFile(files, path, now());
  }

  /** Adds or removes the app-ticked items so they match the plate's type. */
  function syncSystemItems(plateId: string, type: PlateType) {
    for (const [key, label] of SYSTEM_ITEMS) {
      if (type !== 'SITE_ANALYSIS') {
        db.run('DELETE FROM checklist_item WHERE plateId = ? AND systemKey = ?', [plateId, key]);
      } else if (!one('SELECT 1 FROM checklist_item WHERE plateId = ? AND systemKey = ?', [plateId, key])) {
        db.run('INSERT INTO checklist_item (id, plateId, label, done, position, systemKey) VALUES (?, ?, ?, 0, ?, ?)', [
          newId(), plateId, label, nextPosition('checklist_item', 'plateId', plateId), key,
        ]);
      }
    }
  }

  return {
    projects: () => db.all<Project>('SELECT * FROM project ORDER BY createdAt, rowid'),
    project: (id: string) => one<Project>('SELECT * FROM project WHERE id = ?', [id]),
    saveProject(input: ProjectInput): string {
      const name = required(input.name, 'project name');
      const subject = input.subject.trim();
      const location = input.locationLabel?.trim() || null;
      if (input.id) {
        db.run('UPDATE project SET name = ?, subject = ?, locationLabel = ? WHERE id = ?', [name, subject, location, input.id]);
        return input.id;
      }
      const id = newId();
      db.run('INSERT INTO project (id, name, subject, locationLabel, createdAt) VALUES (?, ?, ?, ?, ?)', [id, name, subject, location, now()]);
      return id;
    },
    deleteProject: (id: string) => remove('project', id),

    submissions: (projectId: string) =>
      db.all<Submission>('SELECT * FROM submission WHERE projectId = ? ORDER BY dueAt', [projectId]),
    allSubmissions: () => db.all<Submission>('SELECT * FROM submission ORDER BY dueAt'),
    submission: (id: string) => one<Submission>('SELECT * FROM submission WHERE id = ?', [id]),
    saveSubmission(input: SubmissionInput): string {
      const title = required(input.title, 'title');
      if (!Number.isInteger(input.printLeadHours) || input.printLeadHours < 0) {
        throw new Error('Print-shop lead time must be a whole number of hours, 0 or more.');
      }
      if (!Number.isFinite(input.dueAt)) throw new Error('Choose a due date.');
      if (input.id) {
        db.run('UPDATE submission SET title = ?, dueAt = ?, printLeadHours = ? WHERE id = ?', [title, input.dueAt, input.printLeadHours, input.id]);
        return input.id;
      }
      const id = newId();
      db.run('INSERT INTO submission (id, projectId, title, dueAt, printLeadHours) VALUES (?, ?, ?, ?, ?)', [id, input.projectId, title, input.dueAt, input.printLeadHours]);
      return id;
    },
    setSubmitted: (id: string, submitted: boolean) =>
      db.run('UPDATE submission SET completedAt = ? WHERE id = ?', [submitted ? now() : null, id]),
    deleteSubmission: (id: string) => remove('submission', id),

    plates: (submissionId: string) =>
      db.all<Plate>('SELECT * FROM plate WHERE submissionId = ? ORDER BY position', [submissionId]),
    plate: (id: string) => one<Plate>('SELECT * FROM plate WHERE id = ?', [id]),
    savePlate(input: PlateInput): string {
      const name = required(input.name, 'plate name');
      const sheetSize = required(input.sheetSize, 'sheet size');
      const scale = input.scale.trim();
      if (input.id) {
        const id = input.id;
        transaction(db, () => {
          db.run('UPDATE plate SET name = ?, sheetSize = ?, scale = ?, type = ? WHERE id = ?', [name, sheetSize, scale, input.type, id]);
          syncSystemItems(id, input.type);
        });
        return id;
      }
      const id = newId();
      transaction(db, () => {
        db.run(
          "INSERT INTO plate (id, submissionId, name, sheetSize, scale, type, status, position) VALUES (?, ?, ?, ?, ?, ?, 'NOT_STARTED', ?)",
          [id, input.submissionId, name, sheetSize, scale, input.type, nextPosition('plate', 'submissionId', input.submissionId)],
        );
        DEFAULT_CHECKLIST.forEach((label, position) =>
          db.run('INSERT INTO checklist_item (id, plateId, label, done, position) VALUES (?, ?, ?, 0, ?)', [newId(), id, label, position]),
        );
        syncSystemItems(id, input.type);
      });
      return id;
    },
    setPlateStatus: (id: string, status: PlateStatus) => db.run('UPDATE plate SET status = ? WHERE id = ?', [status, id]),
    deletePlate: (id: string) => remove('plate', id),

    checklist: (plateId: string): ChecklistItem[] =>
      db
        // Items with a systemKey are computed from project data every time they are read.
        .all<Omit<ChecklistItem, 'done'> & { done: number }>(
          `SELECT c.id, c.plateId, c.label, c.position, c.systemKey,
             CASE c.systemKey
               WHEN 'SITE_ENTRIES' THEN EXISTS (
                 SELECT 1 FROM site_entry e JOIN submission s ON s.projectId = e.projectId
                 JOIN plate p ON p.submissionId = s.id WHERE p.id = c.plateId)
               WHEN 'SUN_DIAGRAM' THEN EXISTS (
                 SELECT 1 FROM sun_snapshot n JOIN submission s ON s.projectId = n.projectId
                 JOIN plate p ON p.submissionId = s.id WHERE p.id = c.plateId)
               ELSE c.done
             END AS done
           FROM checklist_item c WHERE c.plateId = ? ORDER BY c.position`,
          [plateId],
        )
        .map((r) => ({ ...r, done: r.done === 1 })),
    addChecklistItem(plateId: string, label: string) {
      db.run('INSERT INTO checklist_item (id, plateId, label, done, position) VALUES (?, ?, ?, 0, ?)', [
        newId(), plateId, required(label, 'label'), nextPosition('checklist_item', 'plateId', plateId),
      ]);
    },
    setItemDone: (id: string, done: boolean) =>
      db.run('UPDATE checklist_item SET done = ? WHERE id = ? AND systemKey IS NULL', [done ? 1 : 0, id]),
    removeChecklistItem: (id: string) => db.run('DELETE FROM checklist_item WHERE id = ? AND systemKey IS NULL', [id]),

    attachments: (plateId: string) =>
      db.all<Attachment>('SELECT * FROM plate_attachment WHERE plateId = ? ORDER BY createdAt, rowid', [plateId]),
    /** The file is written completely before the row that points to it. */
    addAttachment(plateId: string, bytes: Uint8Array, extension: string): string {
      if (bytes.length > MAX_FILE_BYTES) throw new Error('This photo is too large (over 50 MB).');
      const id = newId();
      const ext = /^[a-z0-9]{1,5}$/.test(extension.toLowerCase()) ? extension.toLowerCase() : 'jpg';
      const path = `attachments/${id}.${ext}`;
      files.write(path, bytes);
      try {
        db.run('INSERT INTO plate_attachment (id, plateId, filePath, createdAt) VALUES (?, ?, ?, ?)', [id, plateId, path, now()]);
      } catch (e) {
        files.delete(path);
        throw e;
      }
      return path;
    },
    deleteAttachment: (id: string) => remove('plate_attachment', id),

    sweepFiles: () => sweep(files, referencedFiles(db), now()),
  };
}
