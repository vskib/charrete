import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { Alert, Linking } from 'react-native';
import type { LocationPort } from '../domain/location';

/** A plain explanation shown before the system permission prompt. */
export const explain = (title: string, message: string) =>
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

export const offerSettings = (title: string, message: string) =>
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Open settings', onPress: () => Linking.openSettings() },
  ]);

/** Compass heading is a nice-to-have: give up quickly and never fail because of it. */
async function heading(): Promise<number | null> {
  try {
    const reading = await Promise.race([
      Location.getHeadingAsync(),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2000)),
    ]);
    if (!reading) return null;
    const degrees = reading.trueHeading >= 0 ? reading.trueHeading : reading.magHeading;
    return degrees >= 0 ? degrees : null;
  } catch {
    return null;
  }
}

/** Location with the plain explanation to show before the first system prompt. */
export const locationWith = (title: string, message: string): LocationPort => ({
  granted: async () => (await Location.getForegroundPermissionsAsync()).granted,
  async request() {
    const before = await Location.getForegroundPermissionsAsync();
    // After a refusal with "don't ask again", stay quiet: callers carry on without a place.
    if (!before.canAskAgain) return false;
    const ok = await explain(title, message);
    return ok && (await Location.requestForegroundPermissionsAsync()).granted;
  },
  async current() {
    const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    return { lat: position.coords.latitude, lng: position.coords.longitude, heading: await heading() };
  },
});

export const deviceLocation = locationWith(
  'Tag entries with their place',
  'Charrette reads your location only when you add a site entry, so it can appear on the map. It stays on this phone.',
);

/** Opens the camera or gallery. Returns the image's URI, or null if cancelled or not allowed. */
export async function pickImage(source: 'camera' | 'gallery'): Promise<string | null> {
  if (source === 'camera' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) {
    offerSettings('Camera is off', 'Allow the camera to take a site photo, or choose one from the gallery.');
    return null;
  }
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1 };
  const result = source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  return result.canceled ? null : result.assets[0].uri;
}
