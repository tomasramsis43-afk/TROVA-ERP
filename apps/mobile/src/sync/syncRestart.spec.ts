import { OutboxItem, ServerResult, applyResults, retryRejected } from '../core/outbox';
import { Snapshot, SyncApi, SyncStore, synchronize } from './syncEngine';

/**
 * Simulates the phone being killed at the worst moments. `disk` is what survives a restart (the SQLite outbox);
 * `server` is the backend with its idempotency rule: the first time an opId arrives it is APPLIED, afterwards DUPLICATE.
 */
const item = (opId: string, at: string, over: Partial<OutboxItem> = {}): OutboxItem => ({
  opId, type: 'SALE', payload: {}, clientCreatedAt: at, status: 'PENDING', error: null, attempts: 0, ...over,
});

function setup(initial: OutboxItem[]) {
  const disk = { outbox: initial, killOnNextSave: false };
  const server = { documents: new Map<string, number>(), rejectIds: new Set<string>(), offline: false, pushes: [] as string[][] };

  const store: SyncStore = {
    loadOutbox: async () => disk.outbox,
    productsSince: async () => null,
    applyResults: async (r) => {
      if (disk.killOnNextSave) {
        disk.killOnNextSave = false;
        throw new Error('app killed before the answer was saved');
      }
      disk.outbox = applyResults(disk.outbox, r);
    },
    saveSnapshot: async (_s: Snapshot) => !disk.outbox.some((i) => i.status === 'PENDING'),
  };

  const api: SyncApi = {
    push: async (_d, ops) => {
      if (server.offline) throw new Error('offline');
      server.pushes.push(ops.map((o) => o.opId));
      return ops.map((o): ServerResult => {
        if (server.rejectIds.has(o.opId)) return { opId: o.opId, status: 'REJECTED', error: 'insufficient stock' };
        const seen = server.documents.get(o.opId) ?? 0;
        if (seen === 0) {
          server.documents.set(o.opId, 1);
          return { opId: o.opId, status: 'APPLIED', resultId: `doc-${o.opId}` };
        }
        return { opId: o.opId, status: 'DUPLICATE', resultId: `doc-${o.opId}` };
      });
    },
    pull: async () => ({ serverTime: 'now' }),
  };
  return { disk, server, store, api };
}

describe('sync survives the app being killed', () => {
  it('a kill after the server applied but before the phone saved the answer never creates a second document', async () => {
    const { disk, server, store, api } = setup([item('a', '2026-01-01T08:00'), item('b', '2026-01-01T09:00')]);

    disk.killOnNextSave = true;
    const first = await synchronize(api, store, 'dev');
    expect(first.error).toMatch(/killed/);
    expect(disk.outbox.map((i) => i.opId)).toEqual(['a', 'b']); // the phone still believes both are unsent
    expect([...server.documents.values()]).toEqual([1, 1]); // yet the server already has them

    const second = await synchronize(api, store, 'dev'); // restart: the same opIds go out again
    expect(second.error).toBeUndefined();
    expect(second.applied).toBe(2); // answered DUPLICATE, which counts as success
    expect(disk.outbox).toEqual([]);
    expect([...server.documents.values()]).toEqual([1, 1]); // still exactly one document per operation
  });

  it('after a kill between batches only the unsent operations are sent again', async () => {
    const many = Array.from({ length: 150 }, (_, n) => item(`op-${String(n).padStart(3, '0')}`, `2026-01-01T08:${String(n % 60).padStart(2, '0')}:${String(Math.floor(n / 60)).padStart(2, '0')}`));
    const { disk, server, store, api } = setup(many);

    // Kill while the second batch of 50 is being answered: the first batch of 100 is already saved.
    let saves = 0;
    const original = store.applyResults;
    store.applyResults = async (r) => {
      saves += 1;
      if (saves === 2) throw new Error('app killed');
      await original(r);
    };
    const first = await synchronize(api, store, 'dev');
    expect(first.error).toMatch(/killed/);
    expect(disk.outbox).toHaveLength(50);

    store.applyResults = original;
    server.pushes.length = 0;
    const second = await synchronize(api, store, 'dev');
    expect(second.pending).toBe(0);
    expect(server.pushes).toHaveLength(1);
    expect(server.pushes[0]).toHaveLength(50); // the 100 already confirmed are not resent
    expect(disk.outbox).toEqual([]);
    expect(server.documents.size).toBe(150);
    expect([...server.documents.values()].every((n) => n === 1)).toBe(true);
  });

  it('operations waiting through several offline restarts keep their order, content and attempt count', async () => {
    const waiting = [item('late', '2026-01-01T12:00'), item('early', '2026-01-01T07:00')];
    const { disk, server, store, api } = setup(waiting);
    server.offline = true;

    for (let restart = 0; restart < 3; restart += 1) {
      const r = await synchronize(api, store, 'dev');
      expect(r.error).toBe('offline');
      expect(r.pending).toBe(2);
    }
    expect(disk.outbox).toEqual(waiting); // untouched: a dead zone does not burn attempts or reorder anything

    server.offline = false;
    await synchronize(api, store, 'dev');
    expect(server.pushes[0]).toEqual(['early', 'late']); // oldest first once the network is back
    expect(disk.outbox).toEqual([]);
  });

  it('a rejected operation stays rejected across restarts and is not resent until the rep retries it', async () => {
    const { disk, server, store, api } = setup([item('bad', '2026-01-01T08:00'), item('good', '2026-01-01T09:00')]);
    server.rejectIds.add('bad');

    const first = await synchronize(api, store, 'dev');
    expect(first.rejected).toBe(1);
    expect(disk.outbox).toHaveLength(1);
    expect(disk.outbox[0]).toMatchObject({ opId: 'bad', status: 'REJECTED', error: 'insufficient stock', attempts: 1 });

    server.pushes.length = 0;
    const restarted = await synchronize(api, store, 'dev');
    expect(server.pushes).toEqual([]); // nothing is sent automatically
    expect(restarted.pending).toBe(0);
    expect(disk.outbox[0].status).toBe('REJECTED');

    // The rep fixes the cause (stock arrived) and presses retry: same opId, so the server's key is unchanged.
    server.rejectIds.clear();
    disk.outbox = retryRejected(disk.outbox, 'bad');
    const retried = await synchronize(api, store, 'dev');
    expect(server.pushes).toEqual([['bad']]);
    expect(retried.applied).toBe(1);
    expect(disk.outbox).toEqual([]);
    expect(server.documents.get('bad')).toBe(1);
  });

  it('an operation saved while the app was down is picked up by the next run without disturbing older ones', async () => {
    const { disk, server, store, api } = setup([item('old', '2026-01-01T08:00')]);
    server.offline = true;
    await synchronize(api, store, 'dev');

    disk.outbox = [...disk.outbox, item('new', '2026-01-01T10:00')]; // saved by the sale screen after the restart
    server.offline = false;
    const r = await synchronize(api, store, 'dev');
    expect(server.pushes).toEqual([['old', 'new']]);
    expect(r.applied).toBe(2);
    expect(disk.outbox).toEqual([]);
  });
});
