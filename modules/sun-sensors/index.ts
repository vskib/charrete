import { NativeModule, requireNativeModule } from 'expo';

export type Orientation = {
  /** Row-major 3x3 rotation from the screen, as it is turned now, to magnetic east/north/up. */
  matrix: number[];
  /** Android's status for the magnetometer: 0 unreliable to 3 high. */
  accuracy: number;
  /** True when the back camera's long side runs up the screen as it is held now. */
  upright: boolean;
  /** Magnetic field strength in microtesla. */
  field: number;
};

declare class SunSensorsModule extends NativeModule<{ onOrientation: (reading: Orientation) => void }> {
  hasCompass(): boolean;
  declination(lat: number, lng: number, utcMs: number): number;
  focalRatio(): number | null;
}

export default requireNativeModule<SunSensorsModule>('SunSensors');
