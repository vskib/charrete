export type SqlValue = string | number | null;

/** Synchronous SQLite, implemented by expo-sqlite on the phone and node:sqlite in tests. */
export interface Db {
  exec(sql: string): void;
  run(sql: string, params?: SqlValue[]): void;
  all<T>(sql: string, params?: SqlValue[]): T[];
}
