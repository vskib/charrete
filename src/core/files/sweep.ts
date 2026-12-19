import type { FileStore } from './types';

const KEEP_MS = 7 * 86_400_000;

/** Files are set aside, not deleted at once, so a mistake elsewhere cannot wipe photos. */
export function trashFile(files: FileStore, path: string, now: number): void {
  if (files.exists(path)) files.move(path, `trash/${now}__${path.split('/').pop()}`);
}

/** Trashes attachment files that no row points to, and empties trash older than 7 days. */
export function sweep(files: FileStore, referenced: ReadonlySet<string>, now: number): void {
  for (const name of files.list('attachments')) {
    const path = `attachments/${name}`;
    if (!referenced.has(path)) trashFile(files, path, now);
  }
  for (const name of files.list('trash')) {
    if (now - Number(name.split('__')[0]) > KEEP_MS) files.delete(`trash/${name}`);
  }
}
