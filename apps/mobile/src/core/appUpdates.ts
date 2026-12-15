import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import * as Updates from 'expo-updates';

/** Set just before restarting into a new update, read once on the next launch to say "the app was updated". */
const JUST_UPDATED = 'appJustUpdated';

export type UpdateCheck = 'applied' | 'none' | 'offline' | 'disabled';

/**
 * Pulls the newest screens and logic published for this app version (EAS Update) and restarts into them.
 * Runs at launch (and from the "Check for updates" row), never mid-work: the outbox lives in SQLite, so a restart
 * loses nothing. `onDownloading` lets the screen show that an update is coming before the app restarts.
 */
export async function applyPublishedUpdate(onDownloading?: () => void): Promise<UpdateCheck> {
  if (__DEV__ || !Updates.isEnabled) return 'disabled';
  try {
    const check = await Updates.checkForUpdateAsync();
    if (!check.isAvailable) return 'none';
    onDownloading?.();
    const fetched = await Updates.fetchUpdateAsync();
    if (!fetched.isNew) return 'none';
    await SecureStore.setItemAsync(JUST_UPDATED, '1').catch(() => undefined);
    await Updates.reloadAsync();
    return 'applied';
  } catch {
    // No network or the update server is unreachable: keep working on the code already on the phone.
    return 'offline';
  }
}

/** True once, on the first launch after an update was applied. */
export async function takeJustUpdated(): Promise<boolean> {
  try {
    const flag = await SecureStore.getItemAsync(JUST_UPDATED);
    if (!flag) return false;
    await SecureStore.deleteItemAsync(JUST_UPDATED);
    return true;
  } catch {
    return false;
  }
}

/** What is running now: app version, and the published update (short id and date) or the code built into the APK. */
export function currentUpdateInfo(): { version: string; update: string | null; date: Date | null } {
  const version = Constants.expoConfig?.version ?? '';
  if (__DEV__ || !Updates.isEnabled || Updates.isEmbeddedLaunch || !Updates.updateId) return { version, update: null, date: null };
  return { version, update: Updates.updateId.slice(0, 8), date: Updates.createdAt ?? null };
}
