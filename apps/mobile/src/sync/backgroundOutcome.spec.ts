import { backgroundOutcome } from './backgroundOutcome';
import { SyncReport } from './syncEngine';

const report = (over: Partial<SyncReport> = {}): SyncReport => ({ sent: 0, applied: 0, rejected: 0, pending: 0, pulled: false, ...over });

describe('backgroundOutcome', () => {
  it('reports FAILED when the run did not happen or threw', () => {
    expect(backgroundOutcome(null)).toBe('FAILED');
  });

  it('reports FAILED when the sync ended with an error', () => {
    expect(backgroundOutcome(report({ error: 'offline', pending: 3 }))).toBe('FAILED');
  });

  it('reports NEW_DATA when operations were applied, rejected or the catalogue was pulled', () => {
    expect(backgroundOutcome(report({ sent: 2, applied: 2 }))).toBe('NEW_DATA');
    expect(backgroundOutcome(report({ sent: 1, rejected: 1 }))).toBe('NEW_DATA');
    expect(backgroundOutcome(report({ pulled: true }))).toBe('NEW_DATA');
  });

  it('reports NO_DATA for a quiet run so the OS does not wake the app more often', () => {
    expect(backgroundOutcome(report())).toBe('NO_DATA');
    expect(backgroundOutcome(report({ pending: 2 }))).toBe('NO_DATA');
  });
});
