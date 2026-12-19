import { openDatabaseSync } from 'expo-sqlite';
import type { Db } from './types';

export function openExpoDb(): Db {
  const raw = openDatabaseSync('charrette.db');
  return {
    exec: (sql) => raw.execSync(sql),
    run: (sql, params = []) => void raw.runSync(sql, params),
    all: <T>(sql: string, params: (string | number | null)[] = []) => raw.getAllSync<T>(sql, params),
  };
}
