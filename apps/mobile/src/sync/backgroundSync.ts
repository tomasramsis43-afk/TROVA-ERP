import * as BackgroundFetch from 'expo-background-fetch';
import * as TaskManager from 'expo-task-manager';
import { hasSession } from '../api/client';
import { BackgroundOutcome, backgroundOutcome } from './backgroundOutcome';
import { runSync } from './syncRunner';

export const BACKGROUND_SYNC_TASK = 'erp-background-sync';

/** The OS never runs this more often than every 15 minutes, and may run it later; foreground and manual sync stay the reliable paths. */
const MINIMUM_INTERVAL_SECONDS = 15 * 60;

const RESULT: Record<BackgroundOutcome, BackgroundFetch.BackgroundFetchResult> = {
  NEW_DATA: BackgroundFetch.BackgroundFetchResult.NewData,
  NO_DATA: BackgroundFetch.BackgroundFetchResult.NoData,
  FAILED: BackgroundFetch.BackgroundFetchResult.Failed,
};

/**
 * Must run at module load (see index.js): the OS can start the app headless just to run this task,
 * and the task has to be defined before any component mounts.
 * It shares runSync() with the foreground, so a background run and a manual run can never overlap.
 */
TaskManager.defineTask(BACKGROUND_SYNC_TASK, async () => {
  try {
    if (!(await hasSession())) return RESULT.NO_DATA; // signed out: nothing may be sent
    return RESULT[backgroundOutcome(await runSync())];
  } catch {
    return RESULT.FAILED;
  }
});

/** Idempotent. Never throws: a device that forbids background work simply keeps foreground sync. */
export async function registerBackgroundSync(): Promise<void> {
  try {
    if ((await BackgroundFetch.getStatusAsync()) !== BackgroundFetch.BackgroundFetchStatus.Available) return;
    if (await TaskManager.isTaskRegisteredAsync(BACKGROUND_SYNC_TASK)) return;
    await BackgroundFetch.registerTaskAsync(BACKGROUND_SYNC_TASK, {
      minimumInterval: MINIMUM_INTERVAL_SECONDS,
      stopOnTerminate: false,
      startOnBoot: true,
    });
  } catch {
    /* background execution unavailable or denied by the OS */
  }
}

/** Called on sign-out so a signed-out phone stops waking up. */
export async function unregisterBackgroundSync(): Promise<void> {
  try {
    if (await TaskManager.isTaskRegisteredAsync(BACKGROUND_SYNC_TASK)) {
      await BackgroundFetch.unregisterTaskAsync(BACKGROUND_SYNC_TASK);
    }
  } catch {
    /* nothing registered */
  }
}
