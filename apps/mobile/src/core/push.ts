import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { post } from '../api/client';

const STORED = 'pushToken';

// A notification that arrives while the app is open still shows as a banner.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowAlert: true, shouldPlaySound: true, shouldSetBadge: false }),
});

/**
 * Asks once for permission, then tells the server where to reach this phone. Safe to call on every launch:
 * the server keeps one row per phone. Fails quietly (no permission, no network, no Firebase in this build).
 */
export async function registerForPush(): Promise<void> {
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', { name: 'TROVA', importance: Notifications.AndroidImportance.HIGH });
    }
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return;
    const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId;
    const { data: token } = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    await post('/push/devices', { token, platform: Platform.OS === 'ios' ? 'ios' : 'android' });
    await SecureStore.setItemAsync(STORED, token);
  } catch {
    // Notifications are a convenience: the app works the same without them.
  }
}

/** On sign-out: the phone stops receiving this user's notifications. Must run while the session is still valid. */
export async function unregisterPush(): Promise<void> {
  try {
    const token = await SecureStore.getItemAsync(STORED);
    if (!token) return;
    await post('/push/devices/remove', { token });
    await SecureStore.deleteItemAsync(STORED);
  } catch {
    // Offline sign-out: the server drops the phone later if another user registers it.
  }
}

/** Calls back with the data of each notification the user taps (including the one that opened the app). */
export function onPushTapped(cb: (data: unknown) => void): () => void {
  void Notifications.getLastNotificationResponseAsync().then((r) => { if (r) cb(r.notification.request.content.data); });
  const sub = Notifications.addNotificationResponseReceivedListener((r) => cb(r.notification.request.content.data));
  return () => sub.remove();
}
