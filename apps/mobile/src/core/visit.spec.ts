import { OutboxItem } from './outbox';
import { isDuplicateVisit, visitDedupeKey } from './visit';

const op = (opId: string, customerId: string, visitDate?: string, status: OutboxItem['status'] = 'PENDING'): OutboxItem => ({
  opId, type: 'VISIT', status, error: null, attempts: 0, clientCreatedAt: '2026-11-27T08:00:00Z',
  payload: { customerId, ...(visitDate ? { visitDate } : {}) },
});

describe('isDuplicateVisit', () => {
  it('detects a visit already present in the server snapshot', () => {
    expect(isDuplicateVisit('c1', '2026-11-27', [{ customerId: 'c1' }], [])).toBe(true);
  });

  it('detects an unsent visit, including one with no explicit date', () => {
    expect(isDuplicateVisit('c1', '2026-11-27', [], [op('a', 'c1', '2026-11-27')])).toBe(true);
    expect(isDuplicateVisit('c1', '2026-11-27', [], [op('b', 'c1')])).toBe(true);
  });

  it('does not flag a different customer, a different date or a rejected operation', () => {
    expect(isDuplicateVisit('c2', '2026-11-27', [{ customerId: 'c1' }], [])).toBe(false);
    expect(isDuplicateVisit('c1', '2026-11-28', [], [op('a', 'c1', '2026-11-27')])).toBe(false);
    expect(isDuplicateVisit('c1', '2026-11-27', [], [op('c', 'c1', '2026-11-27', 'REJECTED')])).toBe(false);
  });

  it('uses a stable key for resuming', () => {
    expect(visitDedupeKey('c1', '2026-11-27')).toBe('c1|2026-11-27');
  });
});
