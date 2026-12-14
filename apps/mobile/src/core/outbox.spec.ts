import { OutboxItem, applyResults, retryRejected, sendable, uniqueByOpId } from './outbox';

const op = (opId: string, status: OutboxItem['status'] = 'PENDING', type: OutboxItem['type'] = 'SALE'): OutboxItem => ({
  opId, type, status, error: status === 'REJECTED' ? 'over limit' : null, attempts: 1,
  clientCreatedAt: '2026-11-27T08:00:00Z', payload: {},
});

describe('outbox retry safety', () => {
  it('keeps the same opId when retrying, so the server cannot create a second document', () => {
    const retried = retryRejected([op('a', 'REJECTED')], 'a');
    expect(retried[0].opId).toBe('a');
    expect(retried[0].status).toBe('PENDING');
    expect(retried[0].error).toBeNull();
    expect(sendable(retried)).toHaveLength(1);
  });

  it('does not touch pending or other rejected operations', () => {
    const items = [op('a', 'REJECTED'), op('b', 'REJECTED'), op('c')];
    const retried = retryRejected(items, 'a');
    expect(retried[1].status).toBe('REJECTED');
    expect(retried[2].status).toBe('PENDING');
  });

  it('folded APPLIED/DUPLICATE results remove the operation exactly once', () => {
    const items = [op('a'), op('b')];
    const next = applyResults(items, [
      { opId: 'a', status: 'APPLIED', resultId: 'r1' },
      { opId: 'b', status: 'DUPLICATE', resultId: 'r1' },
    ]);
    expect(next).toHaveLength(0);
  });

  it('deduplicates by opId', () => {
    expect(uniqueByOpId([op('a'), op('a'), op('b')])).toHaveLength(2);
  });
});
