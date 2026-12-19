import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useState, type ReactNode } from 'react';
import { Alert, Linking, Text, View } from 'react-native';
import { useApp } from '../core/app';
import { exportBackup, restoreBackup, SAFETY_BACKUP } from '../core/backup/archive';
import { supabase, supabasePort } from '../core/cloud/supabase';
import { backupToCloud, cloudState, restoreFromCloud } from '../core/cloud/sync';
import { getMeta, setMeta } from '../core/db/meta';
import { attempt, Button, confirm, Field, Screen } from '../core/ui';
import { openExactAlarmSettings, requestNotifications, scheduleTestReminder } from '../plates/reminders/expoPort';

const Section = ({ title }: { title: string }) => <Text className="mb-1 mt-5 font-mono text-xs uppercase text-muted">{title}</Text>;
const Line = ({ children }: { children: ReactNode }) => <Text className="font-sans text-ink">{children}</Text>;
const Note = ({ children }: { children: ReactNode }) => <Text className="mt-1 font-sans text-muted">{children}</Text>;

export default function Settings() {
  const { db, deps, changed, permissions, refreshPermissions, session, setCloudNotice } = useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const lastExport = getMeta(db, 'lastExport');

  const exportData = () =>
    attempt(async () => {
      const path = `backups/charrette-${new Date().toISOString().slice(0, 10)}.charrette`;
      const { missing } = await exportBackup(deps, path);
      await Sharing.shareAsync(new File(Paths.document, path).uri, { mimeType: 'application/zip', dialogTitle: 'Save your backup' });
      setMeta(db, 'lastExport', String(Date.now()));
      changed();
      if (missing) Alert.alert('Backup is missing photos', `${missing} photo file(s) could not be found and are not in the backup.`);
    });

  const restore = (path: string) =>
    attempt(async () => {
      await restoreBackup(deps, path);
      changed();
      Alert.alert('Restored', 'Your data was replaced with the backup.');
    });

  const pickBackup = () =>
    attempt(async () => {
      const picked = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
      if (picked.canceled) return;
      const incoming = 'incoming.charrette';
      deps.files.delete(incoming);
      await new File(picked.assets[0].uri).copy(new File(Paths.document, incoming));
      confirm('Replace all data?', 'Everything in the app will be replaced by this backup. A copy of the current data is saved first.', 'Replace', () => restore(incoming));
    });

  // Cloud
  const port = supabase ? supabasePort(supabase) : null;
  const userId = session?.user.id;
  const last = userId ? cloudState(deps, userId) : null;

  const signIn = (create: boolean) =>
    attempt(async () => {
      const credentials = { email: email.trim(), password };
      const { data, error } = create ? await supabase!.auth.signUp(credentials) : await supabase!.auth.signInWithPassword(credentials);
      if (error) throw error;
      if (!data.session) Alert.alert('Check your email', 'Confirm your address, then sign in.');
      setPassword('');
    });

  const restoreCloud = () =>
    confirm(
      'Restore from cloud?',
      'Text data on this phone will be replaced. Photos stay only for plates that exist in the cloud copy. A copy of the current data is saved first.',
      'Restore',
      () =>
        attempt(async () => {
          await restoreFromCloud(deps, port!, userId!);
          setCloudNotice(null);
          changed();
        }),
    );

  const backUpNow = (overwrite = false): Promise<boolean> =>
    attempt(async () => {
      const result = await backupToCloud(deps, port!, userId!, { overwrite });
      if (result === 'conflict') {
        Alert.alert('The cloud copy is different', 'It was not changed. Restore it to this phone, or replace it with what is on this phone.', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Restore from cloud', onPress: restoreCloud },
          { text: 'Replace cloud copy', style: 'destructive', onPress: () => backUpNow(true) },
        ]);
        return;
      }
      setCloudNotice(null);
      changed();
    });

  const deleteCloud = () =>
    confirm('Delete cloud backups?', 'Data on this phone is not touched. You will be signed out.', 'Delete', () =>
      attempt(async () => {
        const { error } = await supabase!.rpc('delete_my_backups');
        if (error) throw error;
        setMeta(db, 'cloud', null);
        await supabase!.auth.signOut();
        setCloudNotice(null);
      }),
    );

  return (
    <Screen>
      <Section title="Reminders" />
      <Line>Notifications: {permissions.notifications ? 'on' : 'OFF'}</Line>
      <Line>Exact alarms: {permissions.exactAlarms ? 'on' : 'OFF'}</Line>
      {!permissions.notifications ? (
        <Button
          label="Allow notifications"
          onPress={() =>
            attempt(async () => {
              const result = await requestNotifications();
              if (!result.granted) await Linking.openSettings();
              await refreshPermissions();
            })
          }
        />
      ) : null}
      {!permissions.exactAlarms ? <Button label="Turn on exact alarms" onPress={() => attempt(openExactAlarmSettings)} /> : null}
      <Button
        kind="ghost"
        label="Test reminder in 2 minutes"
        onPress={() =>
          attempt(async () => {
            await scheduleTestReminder();
            Alert.alert('Scheduled', 'Close the app and wait 2 minutes.');
          })
        }
      />
      <Button kind="ghost" label="Battery settings" onPress={() => attempt(() => Linking.sendIntent('android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS'))} />
      <Note>A reminder that falls due while the phone is off is not delivered. Some phones also delay alarms to save battery.</Note>

      <Section title="Backup file" />
      <Line>Last export: {lastExport ? new Date(Number(lastExport)).toLocaleString() : 'never'}</Line>
      <Note>Includes photos. Not encrypted: keep it somewhere private. Uninstalling the app deletes your data.</Note>
      <Button label="Export backup" onPress={exportData} />
      <Button kind="ghost" label="Restore from file" onPress={pickBackup} />
      {deps.files.exists(SAFETY_BACKUP) ? (
        <Button
          kind="ghost"
          label="Undo last restore"
          onPress={() => confirm('Undo the last restore?', 'Data goes back to how it was before that restore.', 'Undo', () => restore(SAFETY_BACKUP))}
        />
      ) : null}

      <Section title="Cloud backup (optional)" />
      {!port ? (
        <Line>Not set up in this build.</Line>
      ) : !session ? (
        <View>
          <Note>Backs up text only, never photos or coordinates.</Note>
          <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
          <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry />
          <Button label="Sign in" onPress={() => signIn(false)} />
          <Button kind="ghost" label="Create account" onPress={() => signIn(true)} />
        </View>
      ) : (
        <View>
          <Line>{session.user.email}</Line>
          <Line>Last cloud backup: {last ? new Date(last.at).toLocaleString() : 'never'}</Line>
          <Button label="Back up now" onPress={() => backUpNow()} />
          <Button kind="ghost" label="Restore from cloud" onPress={restoreCloud} />
          <Button kind="danger" label="Delete my cloud data" onPress={deleteCloud} />
          <Button
            kind="ghost"
            label="Sign out"
            onPress={() =>
              attempt(async () => {
                await supabase!.auth.signOut();
                setCloudNotice(null);
              })
            }
          />
        </View>
      )}
    </Screen>
  );
}
