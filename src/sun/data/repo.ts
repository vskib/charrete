import type { Db } from '../../core/db/types';
import { referencedFiles, trashFile } from '../../core/files/sweep';
import type { FileStore } from '../../core/files/types';
import type { SunSnapshot } from '../../core/models';

export type NewSnapshot = Omit<SunSnapshot, 'id' | 'filePath' | 'createdAt'> & { png: Uint8Array };

export function createSunRepo({ db, files, newId, now }: { db: Db; files: FileStore; newId: () => string; now: () => number }) {
  return {
    setSite(projectId: string, lat: number, lng: number) {
      if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) {
        throw new Error('Enter a latitude from -90 to 90 and a longitude from -180 to 180.');
      }
      db.run('UPDATE project SET siteLat = ?, siteLng = ? WHERE id = ?', [lat, lng, projectId]);
    },

    snapshots: (projectId: string) =>
      db.all<SunSnapshot>('SELECT * FROM sun_snapshot WHERE projectId = ? ORDER BY createdAt DESC, rowid DESC', [projectId]),

    /** The file is written completely before the row that points to it. */
    addSnapshot({ projectId, lat, lng, date, time, utcOffsetMinutes, png }: NewSnapshot): string {
      const id = newId();
      const path = `attachments/${id}.png`;
      files.write(path, png);
      try {
        db.run(
          'INSERT INTO sun_snapshot (id, projectId, lat, lng, date, time, utcOffsetMinutes, filePath, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [id, projectId, lat, lng, date, time, utcOffsetMinutes, path, now()],
        );
      } catch (e) {
        files.delete(path);
        throw e;
      }
      return id;
    },

    deleteSnapshot(id: string) {
      const before = referencedFiles(db);
      db.run('DELETE FROM sun_snapshot WHERE id = ?', [id]);
      const after = referencedFiles(db);
      for (const path of before) if (!after.has(path)) trashFile(files, path, now());
    },
  };
}
