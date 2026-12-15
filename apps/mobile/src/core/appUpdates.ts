import * as Updates from 'expo-updates';

/**
 * Pulls the newest screens and logic published for this app version (EAS Update) and restarts into them.
 * Runs once at launch only, never mid-work: the outbox lives in SQLite, so a restart loses nothing.
 * Does nothing in development, offline, or when updates are not enabled in the build.
 */
export async function applyPublishedUpdate(): Promise<boolean> {
  if (__DEV__ || !Updates.isEnabled) return false;
  try {
    const check = await Updates.checkForUpdateAsync();
    if (!check.isAvailable) return false;
    const fetched = await Updates.fetchUpdateAsync();
    if (!fetched.isNew) return false;
    await Updates.reloadAsync();
    return true;
  } catch {
    // No network or the update server is unreachable: keep working on the code already on the phone.
    return false;
  }
}
