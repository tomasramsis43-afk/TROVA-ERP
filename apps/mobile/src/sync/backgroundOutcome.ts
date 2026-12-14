import { SyncReport } from './syncEngine';

/** What the OS scheduler should be told after a background sync attempt. */
export type BackgroundOutcome = 'NEW_DATA' | 'NO_DATA' | 'FAILED';

/**
 * Maps a sync report to the scheduler's vocabulary. The OS uses the answer to decide how often to wake the app again,
 * so a quiet run must say NO_DATA and a broken one FAILED. `null` means the run did not happen or threw.
 */
export function backgroundOutcome(report: SyncReport | null): BackgroundOutcome {
  if (!report || report.error) return 'FAILED';
  if (report.applied > 0 || report.rejected > 0 || report.pulled) return 'NEW_DATA';
  return 'NO_DATA';
}
