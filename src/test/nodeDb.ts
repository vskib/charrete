import type { Db, SqlValue } from '../core/db/types';

// getBuiltinModule sidesteps Jest's resolver, which does not know `node:sqlite`.
const { DatabaseSync } = (process as any).getBuiltinModule('node:sqlite');

export function nodeDb(path = ':memory:'): Db & { close(): void } {
  const raw = new DatabaseSync(path);
  return {
    exec: (sql) => raw.exec(sql),
    run: (sql, params: SqlValue[] = []) => void raw.prepare(sql).run(...params),
    all: <T>(sql: string, params: SqlValue[] = []) =>
      raw.prepare(sql).all(...params).map((r: object) => ({ ...r })) as T[],
    close: () => raw.close(),
  };
}
