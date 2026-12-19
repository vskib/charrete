import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import type { CloudPort } from './sync';

/** SecureStore values are limited to about 2 KB, so the session is stored in pieces. */
const CHUNK = 1800;
const sessionStorage = {
  async getItem(key: string) {
    const count = Number(await SecureStore.getItemAsync(`${key}.n`));
    if (!count) return null;
    const parts = await Promise.all(Array.from({ length: count }, (_, i) => SecureStore.getItemAsync(`${key}.${i}`)));
    return parts.some((p) => p === null) ? null : parts.join('');
  },
  async setItem(key: string, value: string) {
    const count = Math.ceil(value.length / CHUNK);
    for (let i = 0; i < count; i++) await SecureStore.setItemAsync(`${key}.${i}`, value.slice(i * CHUNK, (i + 1) * CHUNK));
    await SecureStore.setItemAsync(`${key}.n`, String(count));
  },
  async removeItem(key: string) {
    const count = Number(await SecureStore.getItemAsync(`${key}.n`));
    await SecureStore.deleteItemAsync(`${key}.n`);
    for (let i = 0; i < count; i++) await SecureStore.deleteItemAsync(`${key}.${i}`);
  },
};

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const publicKey = process.env.EXPO_PUBLIC_SUPABASE_KEY;

/** null until the project URL and public key are put in .env. */
export const supabase: SupabaseClient | null =
  url && publicKey
    ? createClient(url, publicKey, {
        auth: { storage: sessionStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
      })
    : null;

export function supabasePort(client: SupabaseClient): CloudPort {
  return {
    async push(baseRevision, data) {
      const { data: revision, error } = await client.rpc('push_snapshot', { base_revision: baseRevision, payload: data });
      if (error?.message.includes('stale_revision')) return 'stale';
      if (error) throw new Error(error.message);
      return revision as number;
    },
    async latest() {
      const { data, error } = await client
        .from('backup_history')
        .select('revision, payload')
        .order('revision', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data ? { revision: data.revision as number, data: data.payload as unknown } : null;
    },
  };
}
