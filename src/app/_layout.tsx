import '../../global.css';

import { SpaceGrotesk_400Regular, SpaceGrotesk_500Medium, SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk';
import { SpaceMono_400Regular } from '@expo-google-fonts/space-mono';
import { useFonts } from 'expo-font';
import * as Notifications from 'expo-notifications';
import { router, Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AppProvider } from '../core/app';
import { colors } from '../core/ui';
import { Opening } from '../core/ui/Opening';

// The opening screen stays until the fonts are ready, so there is never a blank page.
SplashScreen.preventAutoHideAsync().catch(() => {});

/** Tapping a reminder opens its submission. */
function useOpenFromNotification(ready: boolean) {
  const response = Notifications.useLastNotificationResponse();
  useEffect(() => {
    const id = response?.notification.request.content.data?.submissionId;
    if (ready && typeof id === 'string' && id) router.push(`/submission/${id}`);
  }, [ready, response]);
}

export default function Layout() {
  const [fontsLoaded, fontError] = useFonts({ SpaceGrotesk_400Regular, SpaceGrotesk_500Medium, SpaceGrotesk_700Bold, SpaceMono_400Regular });
  // Without the fonts the app still works in the phone's own font.
  const loaded = fontsLoaded || fontError !== null;
  useOpenFromNotification(loaded);
  useEffect(() => {
    if (loaded) SplashScreen.hide();
  }, [loaded]);
  if (!loaded) return null;
  return (
    <AppProvider>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.paper },
          headerTintColor: colors.ink,
          headerTitleStyle: { fontFamily: 'SpaceGrotesk_700Bold' },
          contentStyle: { backgroundColor: colors.paper },
        }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="project-form" options={{ title: 'Project' }} />
        <Stack.Screen name="submission-form" options={{ title: 'Submission' }} />
        <Stack.Screen name="submission/[id]" options={{ title: 'Submission' }} />
        <Stack.Screen name="plate-form" options={{ title: 'Plate' }} />
        <Stack.Screen name="plate/[id]" options={{ title: 'Plate' }} />
        <Stack.Screen name="site/[id]" options={{ title: 'Site entry' }} />
        <Stack.Screen name="site/note" options={{ title: 'New site note' }} />
        <Stack.Screen name="site/record" options={{ title: 'Voice note' }} />
        <Stack.Screen name="site/sketch/[id]" options={{ title: 'Draw on photo', gestureEnabled: false }} />
        <Stack.Screen name="site/sheet" options={{ title: 'Site analysis sheet' }} />
        <Stack.Screen name="sun/camera" options={{ title: 'Sun path on camera' }} />
        <Stack.Screen name="settings" options={{ title: 'Settings' }} />
      </Stack>
      <Opening />
    </AppProvider>
  );
}
