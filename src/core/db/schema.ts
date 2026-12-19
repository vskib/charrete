import { PLATE_STATUSES, PLATE_TYPES } from '../models';
import { transaction } from './transaction';
import type { Db } from './types';

const oneOf = (values: readonly string[]) => values.map((v) => `'${v}'`).join(', ');

/**
 * One entry per schema version, applied in order. Never edit a released entry: add a new one,
 * with a test that migrates data from the version before it.
 */
const MIGRATIONS: string[] = [
  `
  CREATE TABLE project (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    subject TEXT NOT NULL,
    locationLabel TEXT,
    siteLat REAL,
    siteLng REAL,
    createdAt INTEGER NOT NULL
  );
  CREATE TABLE submission (
    id TEXT PRIMARY KEY NOT NULL,
    projectId TEXT NOT NULL REFERENCES project(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    dueAt INTEGER NOT NULL,
    printLeadHours INTEGER NOT NULL CHECK (printLeadHours >= 0),
    completedAt INTEGER
  );
  CREATE INDEX submission_project ON submission(projectId);
  CREATE TABLE plate (
    id TEXT PRIMARY KEY NOT NULL,
    submissionId TEXT NOT NULL REFERENCES submission(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    sheetSize TEXT NOT NULL,
    scale TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN (${oneOf(PLATE_TYPES)})),
    status TEXT NOT NULL CHECK (status IN (${oneOf(PLATE_STATUSES)})),
    position INTEGER NOT NULL
  );
  CREATE INDEX plate_submission ON plate(submissionId);
  CREATE TABLE checklist_item (
    id TEXT PRIMARY KEY NOT NULL,
    plateId TEXT NOT NULL REFERENCES plate(id) ON DELETE CASCADE,
    label TEXT NOT NULL,
    done INTEGER NOT NULL CHECK (done IN (0, 1)),
    position INTEGER NOT NULL
  );
  CREATE INDEX checklist_plate ON checklist_item(plateId);
  CREATE TABLE plate_attachment (
    id TEXT PRIMARY KEY NOT NULL,
    plateId TEXT NOT NULL REFERENCES plate(id) ON DELETE CASCADE,
    filePath TEXT NOT NULL,
    createdAt INTEGER NOT NULL
  );
  CREATE INDEX attachment_plate ON plate_attachment(plateId);
  CREATE TABLE print_now_notice (
    submissionId TEXT NOT NULL REFERENCES submission(id) ON DELETE CASCADE,
    printDeadline INTEGER NOT NULL,
    PRIMARY KEY (submissionId, printDeadline)
  );
  CREATE TABLE meta (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
  `,
];

export const SCHEMA_VERSION = MIGRATIONS.length;

export function migrate(db: Db): void {
  const [{ user_version: from }] = db.all<{ user_version: number }>('PRAGMA user_version');
  if (from > SCHEMA_VERSION) {
    throw new Error('This data was written by a newer version of Charrette. Update the app to open it.');
  }
  db.exec('PRAGMA foreign_keys = ON');
  for (let v = from; v < SCHEMA_VERSION; v++) {
    transaction(db, () => {
      db.exec(MIGRATIONS[v]);
      db.exec(`PRAGMA user_version = ${v + 1}`);
    });
  }
}
