import axios from 'axios';
import * as SecureStore from 'expo-secure-store';

const BASE_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000/api';

const api = axios.create({ baseURL: BASE_URL });

// Attach device token to every request
api.interceptors.request.use(async (config) => {
  const token = await SecureStore.getItemAsync('device_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

/** Exchange a 6-char pairing code for a device JWT. */
export async function pairDevice(code: string): Promise<{ token: string; deviceId: string }> {
  const { data } = await api.post('/device/pair', { code });
  return data;
}

/** Pull the latest rules for this device. */
export async function syncRules() {
  const { data } = await api.get('/device/rules/sync');
  return data;
}

/** Report app usage stats to the backend. */
export async function postUsage(payload: { date: string; entries: { packageName: string; minutesUsed: number }[] }) {
  await api.post('/usage/log', payload);
}

/** Register / refresh the FCM push token for this device. */
export async function registerFcmToken(fcmToken: string) {
  await api.post('/device/fcm-token', { fcmToken });
}

/** Report GPS location to the backend. */
export async function postLocation(payload: {
  latitude: number;
  longitude: number;
  accuracy?: number;
  speed?: number;
}) {
  await api.post('/device/location', payload);
}

/** Poll for unread messages from the parent. */
export async function getUnreadMessages(): Promise<{ id: string; message: string; sentAt: string }[]> {
  const { data } = await api.get('/device/messages');
  return data;
}

/** Mark all messages as read. */
export async function markMessagesRead() {
  await api.post('/device/messages/read');
}

/** Log a device-side activity event. */
export async function logActivity(type: string, data: Record<string, unknown>) {
  await api.post('/device/activity', { type, data }).catch(() => {});
}

/** Poll whether the parent has hard-blocked all internet. */
export async function getInternetStatus(): Promise<{ internetBlocked: boolean; internetBlockedUntil: string | null }> {
  const { data } = await api.get('/device/internet-status');
  return data;
}

export default api;
