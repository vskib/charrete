import * as Notifications from 'expo-notifications';
import type { NotificationPort, NotificationRequest } from './reconcile';

const CHANNEL = 'deadlines';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export function setUpChannel() {
  return Notifications.setNotificationChannelAsync(CHANNEL, {
    name: 'Deadline reminders',
    importance: Notifications.AndroidImportance.HIGH,
  });
}

const content = (r: Pick<NotificationRequest, 'title' | 'body' | 'submissionId'>) => ({
  title: r.title,
  body: r.body,
  data: { submissionId: r.submissionId },
});

export const expoPort: NotificationPort = {
  canNotify: async () => (await Notifications.getPermissionsAsync()).granted,
  scheduled: async () =>
    (await Notifications.getAllScheduledNotificationsAsync()).map((n) => {
      const trigger = n.trigger as { value?: unknown } | null;
      return { id: n.identifier, at: typeof trigger?.value === 'number' ? trigger.value : null };
    }),
  async schedule(r) {
    await Notifications.scheduleNotificationAsync({
      identifier: r.id,
      content: content(r),
      trigger:
        r.at === null
          ? { channelId: CHANNEL }
          : {
              type: Notifications.SchedulableTriggerInputTypes.DATE,
              date: r.at,
              channelId: CHANNEL,
              delivery: r.alarmClock ? 'alarmClock' : 'bestEffort',
            },
    });
  },
  cancel: (id) => Notifications.cancelScheduledNotificationAsync(id),
};

/** Uses the same delivery as "Send to print", so the test exercises what matters. */
export async function scheduleTestReminder() {
  await expoPort.schedule({
    id: 'test-reminder',
    title: 'Test reminder',
    body: 'Reminders reach this phone.',
    at: Date.now() + 120_000,
    alarmClock: true,
    submissionId: '',
  });
}

export type ReminderPermissions = { notifications: boolean; exactAlarms: boolean };

export async function reminderPermissions(): Promise<ReminderPermissions> {
  const notifications = (await Notifications.getPermissionsAsync()).granted;
  const exact = await Notifications.getExactAlarmPermissionsAsync();
  return { notifications, exactAlarms: exact.granted };
}

export const requestNotifications = () => Notifications.requestPermissionsAsync();
export const openExactAlarmSettings = () => Notifications.requestExactAlarmPermissionsAsync();
