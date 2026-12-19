import type { FileStore } from '../core/files/types';

/** In-memory FileStore for tests. */
export function memoryFiles(now: () => number = () => 0) {
  const data = new Map<string, Uint8Array>();
  const must = (p: string) => {
    const b = data.get(p);
    if (!b) throw new Error(`no such file: ${p}`);
    return b;
  };
  const store: FileStore = {
    exists: (p) => data.has(p),
    read: (p) => must(p).slice(),
    write: (p, b) => void data.set(p, b.slice()),
    delete: (p) => void data.delete(p),
    move: (from, to) => {
      data.set(to, must(from));
      data.delete(from);
    },
    list: (dir) => [...data.keys()].filter((k) => k.startsWith(dir + '/')).map((k) => k.slice(dir.length + 1)),
    openRead: (p) => {
      const b = must(p);
      return { size: b.length, read: (offset, length) => b.slice(offset, offset + length), close: () => {} };
    },
    openWrite: (p) => {
      data.set(p, new Uint8Array());
      return {
        append: (chunk) => {
          const prev = must(p);
          const next = new Uint8Array(prev.length + chunk.length);
          next.set(prev);
          next.set(chunk, prev.length);
          data.set(p, next);
        },
        close: () => {},
      };
    },
  };
  return { store, data, now };
}

let counter = 0;
/** Deterministic UUID-shaped ids. */
export const testId = () => `00000000-0000-4000-8000-${String(++counter).padStart(12, '0')}`;
