import { MAX_FILE_BYTES } from '../../core/backup/zip';
import type { Db } from '../../core/db/types';
import { referencedFiles, trashFile } from '../../core/files/sweep';
import type { FileStore } from '../../core/files/types';
import type { SiteEntry, SiteEntryType } from '../../core/models';
import type { Fix } from '../domain/location';
import { normalizeTags } from '../domain/sheet';

export type NewEntry = {
  projectId: string;
  type: SiteEntryType;
  note: string;
  tags: string[];
  fix?: Fix | null;
  media?: { bytes: Uint8Array; extension: string };
};

type Row = Omit<SiteEntry, 'tags'> & { tags: string };

export type SiteRepo = ReturnType<typeof createSiteRepo>;

export function createSiteRepo({ db, files, newId, now }: { db: Db; files: FileStore; newId: () => string; now: () => number }) {
  const parse = (row: Row): SiteEntry => ({ ...row, tags: JSON.parse(row.tags) });
  const entry = (id: string) => db.all<Row>('SELECT * FROM site_entry WHERE id = ?', [id]).map(parse)[0];

  return {
    entry,
    entries(projectId: string, tag?: string | null): SiteEntry[] {
      const all = db.all<Row>('SELECT * FROM site_entry WHERE projectId = ? ORDER BY createdAt DESC, rowid DESC', [projectId]).map(parse);
      return tag ? all.filter((e) => e.tags.includes(tag)) : all;
    },

    /** The file is written completely before the row that points to it. */
    addEntry({ projectId, type, note, tags, fix, media }: NewEntry): string {
      if (type === 'TEXT' && !note.trim()) throw new Error('Write a note first.');
      if (type !== 'TEXT' && !media) throw new Error('This entry has nothing recorded.');
      if (media && media.bytes.length > MAX_FILE_BYTES) throw new Error('This file is too large (over 50 MB).');
      const id = newId();
      let path: string | null = null;
      if (media && type !== 'TEXT') {
        const ext = /^[a-z0-9]{1,5}$/.test(media.extension.toLowerCase()) ? media.extension.toLowerCase() : 'bin';
        path = `attachments/${id}.${ext}`;
        files.write(path, media.bytes);
      }
      try {
        db.run(
          'INSERT INTO site_entry (id, projectId, type, lat, lng, heading, tags, note, filePath, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [id, projectId, type, fix?.lat ?? null, fix?.lng ?? null, fix?.heading ?? null, JSON.stringify(normalizeTags(tags)), note.trim(), path, now()],
        );
      } catch (e) {
        if (path) files.delete(path);
        throw e;
      }
      return id;
    },

    updateEntry(id: string, changes: { note: string; tags: string[] }) {
      db.run('UPDATE site_entry SET note = ?, tags = ? WHERE id = ?', [changes.note.trim(), JSON.stringify(normalizeTags(changes.tags)), id]);
    },
    setSketch: (id: string, sketch: string) => db.run('UPDATE site_entry SET sketch = ? WHERE id = ?', [sketch, id]),
    setFix: (id: string, fix: Fix) =>
      db.run('UPDATE site_entry SET lat = ?, lng = ?, heading = ? WHERE id = ?', [fix.lat, fix.lng, fix.heading, id]),

    deleteEntry(id: string) {
      const before = referencedFiles(db);
      db.run('DELETE FROM site_entry WHERE id = ?', [id]);
      const after = referencedFiles(db);
      for (const path of before) if (!after.has(path)) trashFile(files, path, now());
    },
  };
}
