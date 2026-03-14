import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import { Platform } from 'react-native';
import { registerFcmToken } from './api';
import { RulesEngine } from '../../RulesEngine';
import { enforceInternetControl, blockAllInternet, stopAllBlocking } from './vpnService';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: false,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

export async function setupNotifications() {
  if (!Device.isDevice) return;

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('rules', {
      name: 'Rules updates',
      importance: Notifications.AndroidImportance.HIGH,
    });
  }

  const { status: existing } = await Notifications.getPermissionsAsync();
  let finalStatus = existing;
  if (existing !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }
  if (finalStatus !== 'granted') return;

  const { data: expoPushToken } = await Notifications.getExpoPushTokenAsync();
  await registerFcmToken(expoPushToken);

  // Handle incoming FCM data messages (rules updates / overrides)
  Notifications.addNotificationReceivedListener(async (notification) => {
    const data = notification.request.content.data as Record<string, unknown>;

    // Parent messages are shown as system notifications (handled by OS) — no extra in-app handling needed here

    if (data?.type === 'RULES_UPDATE' && data.rules) {
      await RulesEngine.save(data.rules as any);
      await enforceInternetControl();
    }

    if (data?.type === 'INTERNET_CONTROL') {
      const blocked = data.blocked === 'true';
      if (blocked) {
        await blockAllInternet();
      } else {
        await enforceInternetControl(); // re-evaluate (may re-apply schedule blocking)
      }
    }

    if (data?.type === 'OVERRIDE' && typeof data.durationMins === 'number') {
      RulesEngine.activateOverride(data.durationMins as number);
      await stopAllBlocking();
    }
  });
}
