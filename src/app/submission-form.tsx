import { CalendarIcon, ClockIcon, SaveIcon } from 'lucide-react-native';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { useApp } from '../core/app';
import { attempt, Button, Field, Row, Screen } from '../core/ui';
import { openExactAlarmSettings, reminderPermissions, requestNotifications } from '../plates/reminders/expoPort';

const explain = (title: string, message: string) =>
  new Promise<boolean>((resolve) =>
    Alert.alert(
      title,
      message,
      [
        { text: 'Not now', style: 'cancel', onPress: () => resolve(false) },
        { text: 'Continue', onPress: () => resolve(true) },
      ],
      { onDismiss: () => resolve(false) },
    ),
  );

/** Asked when there is something to remind about. */
async function askForReminderPermissions() {
  let now = await reminderPermissions();
  if (!now.notifications && (await explain('Allow reminders', 'Charrette needs notification permission to warn you before the print deadline.'))) {
    await requestNotifications();
    now = await reminderPermissions();
  }
  if (now.notifications && !now.exactAlarms && (await explain('On-time reminders', 'Turn on "Alarms & reminders" for Charrette so warnings are not delayed by battery saving.'))) {
    await openExactAlarmSettings();
  }
}

export default function SubmissionForm() {
  const { id, projectId } = useLocalSearchParams<{ id?: string; projectId?: string }>();
  const { repo, changed, refreshPermissions } = useApp();
  const existing = id ? repo.submission(id) : undefined;
  const [title, setTitle] = useState(existing?.title ?? '');
  const [lead, setLead] = useState(String(existing?.printLeadHours ?? 24));
  const [due, setDue] = useState(() => {
    if (existing) return new Date(existing.dueAt);
    const d = new Date();
    d.setDate(d.getDate() + 7);
    d.setHours(17, 0, 0, 0);
    return d;
  });

  const pick = (mode: 'date' | 'time') =>
    DateTimePickerAndroid.open({
      value: due,
      mode,
      onValueChange: (_event, value) =>
        setDue((current) => {
          const next = new Date(current);
          if (mode === 'date') next.setFullYear(value.getFullYear(), value.getMonth(), value.getDate());
          else next.setHours(value.getHours(), value.getMinutes(), 0, 0);
          return next;
        }),
    });

  const save = () =>
    attempt(async () => {
      repo.saveSubmission({
        id: existing?.id,
        projectId: existing?.projectId ?? projectId!,
        title,
        dueAt: due.getTime(),
        printLeadHours: /^\d+$/.test(lead.trim()) ? Number(lead) : NaN,
      });
      // Leave first, so a second tap on Save cannot create a duplicate.
      router.back();
      changed();
      await askForReminderPermissions();
      await refreshPermissions();
    });

  return (
    <Screen>
      <Stack.Screen options={{ title: existing ? 'Edit submission' : 'New submission' }} />
      <Field label="What are you submitting?" value={title} onChangeText={setTitle} placeholder="Midterm plates" />
      <Text className="mb-1 font-mono text-xs uppercase text-muted">Due date and time</Text>
      <View className="mb-3">
        <Row>
          <Button kind="ghost" icon={CalendarIcon} label={due.toLocaleDateString()} onPress={() => pick('date')} />
          <Button kind="ghost" icon={ClockIcon} label={due.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} onPress={() => pick('time')} />
        </Row>
      </View>
      <Field label="Hours needed for printing" hint="How long before the due time your files must be at the print shop. Reminders count back from this." value={lead} onChangeText={setLead} keyboardType="number-pad" />
      {due.getTime() <= Date.now() ? <Text className="font-sans text-accent">This due time has already passed, so there will be no reminders.</Text> : null}
      <Button icon={SaveIcon} label="Save submission" onPress={save} />
    </Screen>
  );
}
