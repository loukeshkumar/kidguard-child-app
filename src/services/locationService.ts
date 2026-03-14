import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { postLocation, logActivity } from './api';

const LOCATION_TASK = 'KIDGUARD_LOCATION';

// Background location task — posts coordinates to the backend
TaskManager.defineTask(LOCATION_TASK, async ({ data, error }: any) => {
  if (error) return;
  const { locations } = data as { locations: Location.LocationObject[] };
  if (!locations?.length) return;

  const { latitude, longitude, accuracy, speed } = locations[0].coords;
  try {
    await postLocation({ latitude, longitude, accuracy: accuracy ?? undefined, speed: speed ?? undefined });
  } catch {
    // silent — will retry on next cycle
  }
});

export async function startLocationTracking(): Promise<boolean> {
  // Request foreground permission first
  const { status: fg } = await Location.requestForegroundPermissionsAsync();
  if (fg !== 'granted') return false;

  // Request background permission
  const { status: bg } = await Location.requestBackgroundPermissionsAsync();
  if (bg !== 'granted') return false;

  // Avoid registering twice
  const already = await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK).catch(() => false);
  if (already) return true;

  await Location.startLocationUpdatesAsync(LOCATION_TASK, {
    accuracy: Location.Accuracy.Balanced,
    timeInterval: 5 * 60 * 1000,   // at most every 5 minutes
    distanceInterval: 100,           // or when moved 100 m
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: 'KidGuard',
      notificationBody: 'Location sharing is active',
      notificationColor: '#6366F1',
    },
    pausesUpdatesAutomatically: false,
  });

  await logActivity('location_started', {});
  return true;
}

export async function stopLocationTracking(): Promise<void> {
  const started = await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK).catch(() => false);
  if (started) {
    await Location.stopLocationUpdatesAsync(LOCATION_TASK);
  }
}

/** Get current position once (for immediate snapshot). */
export async function getCurrentLocation() {
  const { status } = await Location.getForegroundPermissionsAsync();
  if (status !== 'granted') return null;
  return Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
}
