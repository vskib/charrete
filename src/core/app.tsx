import type { Session } from '@supabase/supabase-js';
import * as Crypto from 'expo-crypto';
import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState, Text, View } from 'react-native';
import { createRepo, type Repo } from '../plates/data/repo';
import { createSiteRepo } from '../site/data/repo';
import { createSunRepo } from '../sun/data/repo';
import { expoPort, reminderPermissions, setUpChannel, type ReminderPermissions } from '../plates/reminders/expoPort';
import { createReconciler } from '../plates/reminders/reconcile';
import type { BackupDeps } from './backup/archive';
import { supabase, supabasePort } from './cloud/supabase';
import { backupToCloud } from './cloud/sync';
import { openExpoDb } from './db/expoDb';
import { getMeta, setMeta } from './db/meta';
import { migrate } from './db/schema';
import { expoFiles } from './files/expoFiles';
import type { Project } from './models';

const sha256 = async (bytes: Uint8Array) => {
  const digest = await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, bytes as Uint8Array<ArrayBuffer>);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
};

function start() {
  const db = openExpoDb();
  migrate(db);
  const deps: BackupDeps = { db, files: expoFiles, sha256, newId: () => Crypto.randomUUID(), now: () => Date.now() };
  const repo = createRepo(deps);
  const site = createSiteRepo(deps);
  const sun = createSunRepo(deps);
  /** Saves a captured or picked image as a site entry. */
  const savePhotoEntry = (projectId: string, type: 'PHOTO' | 'SKETCH', uri: string) =>
    site.addEntry({ projectId, type, note: '', tags: [], media: { bytes: new File(uri).bytesSync(), extension: uri.split('.').pop() ?? 'jpg' } });
  return { db, deps, repo, site, sun, savePhotoEntry, reconcile: createReconciler(db, repo, expoPort, deps.now) };
}

/** Saves a picked or captured image into private storage. */
export async function attachImage(repo: Repo, plateId: string, uri: string) {
  repo.addAttachment(plateId, new File(uri).bytesSync(), uri.split('.').pop() ?? 'jpg');
}

type App = ReturnType<typeof start> & {
  /** Call after any change: redraws screens and updates reminders. */
  changed: () => void;
  project: Project | undefined;
  selectProject: (id: string) => void;
  permissions: ReminderPermissions;
  refreshPermissions: () => Promise<void>;
  reminderError: string | null;
  session: Session | null;
  cloudNotice: string | null;
  setCloudNotice: (notice: string | null) => void;
};

const Context = createContext<App | null>(null);

export function useApp(): App {
  const app = useContext(Context);
  if (!app) throw new Error('useApp needs AppProvider');
  return app;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [boot] = useState(() => {
    try {
      return { core: start(), error: null };
    } catch (e) {
      return { core: null, error: e instanceof Error ? e.message : String(e) };
    }
  });
  if (!boot.core) {
    return (
      <View className="flex-1 justify-center bg-paper p-6">
        <Text className="font-sansbold text-xl text-ink">Charrette could not open its data</Text>
        <Text className="mt-3 font-sans text-muted">{boot.error}</Text>
        <Text className="mt-3 font-sans text-muted">
          Nothing has been deleted. Do not uninstall the app or clear its storage, or your work will be lost.
        </Text>
      </View>
    );
  }
  return <Running core={boot.core}>{children}</Running>;
}

function Running({ core, children }: { core: ReturnType<typeof start>; children: ReactNode }) {
  const [version, setVersion] = useState(0);
  const [permissions, setPermissions] = useState<ReminderPermissions>({ notifications: true, exactAlarms: true });
  const [reminderError, setReminderError] = useState<string | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [cloudNotice, setCloudNotice] = useState<string | null>(null);
  const redraw = useCallback(() => setVersion((v) => v + 1), []);

  const syncReminders = useCallback(async () => {
    try {
      await core.reconcile();
      setReminderError(null);
    } catch (e) {
      setReminderError(e instanceof Error ? e.message : String(e));
    }
  }, [core]);

  const refreshPermissions = useCallback(async () => {
    setPermissions(await reminderPermissions());
    await syncReminders();
  }, [syncReminders]);

  const cloudBackup = useCallback(async () => {
    if (!supabase || !session) return;
    try {
      const result = await backupToCloud(core.deps, supabasePort(supabase), session.user.id);
      setCloudNotice(result === 'conflict' ? 'Your cloud copy is different from this phone. Open Settings to choose.' : null);
      redraw();
    } catch {
      // Offline or server unavailable: the phone copy is unaffected, and Settings shows the last success.
    }
  }, [core, session, redraw]);

  useEffect(() => {
    core.repo.sweepFiles();
    setUpChannel().then(refreshPermissions);
    // Android may have closed the app while the camera was open.
    ImagePicker.getPendingResultAsync().then(async (pending) => {
      const plateId = getMeta(core.db, 'pendingPhotoPlate');
      if (plateId && pending && 'assets' in pending && pending.assets?.[0] && core.repo.plate(plateId)) {
        await attachImage(core.repo, plateId, pending.assets[0].uri);
        redraw();
      }
      setMeta(core.db, 'pendingPhotoPlate', null);
      const pendingSite = JSON.parse(getMeta(core.db, 'pendingSitePhoto') ?? 'null');
      if (pendingSite && pending && 'assets' in pending && pending.assets?.[0] && core.repo.project(pendingSite.projectId)) {
        core.savePhotoEntry(pendingSite.projectId, pendingSite.type, pending.assets[0].uri);
        redraw();
      }
      setMeta(core.db, 'pendingSitePhoto', null);
    });
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, [core, refreshPermissions, redraw]);

  useEffect(() => {
    cloudBackup();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        redraw();
        refreshPermissions();
      }
      if (state === 'active' || state === 'background') cloudBackup();
    });
    return () => sub.remove();
  }, [cloudBackup, refreshPermissions, redraw]);

  const value = useMemo<App>(() => {
    const projects = core.repo.projects();
    const selected = getMeta(core.db, 'selectedProject');
    return {
      ...core,
      changed: () => {
        redraw();
        syncReminders();
      },
      project: projects.find((p) => p.id === selected) ?? projects[0],
      selectProject: (id) => {
        setMeta(core.db, 'selectedProject', id);
        redraw();
      },
      permissions,
      refreshPermissions,
      reminderError,
      session,
      cloudNotice,
      setCloudNotice,
    };
    // `version` is what says the database changed.
  }, [core, version, permissions, reminderError, session, cloudNotice, redraw, syncReminders, refreshPermissions]);

  return <Context.Provider value={value}>{children}</Context.Provider>;
}
