import { OutboxItem } from './outbox';
import { FieldFilter, addMonths, checkChange, dueCartridges, pendingFilterChanges, pendingFilterRemovals, viewFilter } from './filters';

const stage = (stageNo: number, intervalMonths: number, over: object = {}) => ({
  stageNo, nameAr: `مرحلة ${stageNo}`, nameEn: null, intervalMonths, lastChangedAt: null, dueDate: '2000-01-01', state: 'OK' as const, ...over,
});
const filter = (over: Partial<FieldFilter> = {}): FieldFilter => ({
  id: 'f1', customerId: 'c1', installedAt: '2026-06-15', serialNo: null, model: { id: 'm', nameAr: 'فلتر', nameEn: null },
  stages: [stage(1, 3), stage(2, 6), stage(3, 24)], ...over,
});
const change = (payload: Record<string, unknown>, status: OutboxItem['status'] = 'PENDING'): OutboxItem => ({
  opId: Math.random().toString(36), type: 'FILTER_CHANGE', payload, status, clientCreatedAt: '2026-12-15T10:00:00Z', error: null, attempts: 0,
});

describe('cartridge schedule on the phone', () => {
  it('adds months with the end-of-month fallback the server uses', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonths('2026-11-30', 3)).toBe('2027-02-28');
  });

  it('counts each stage from its last change or the installation, and recomputes the state for today', () => {
    const v = viewFilter(filter({ stages: [stage(1, 3, { lastChangedAt: '2026-10-01' }), stage(2, 6), stage(3, 24)] }), new Map(), '2026-12-15');
    expect(v.stages.map((s) => [s.stageNo, s.dueDate, s.state])).toEqual([[1, '2027-01-01', 'OK'], [2, '2026-12-15', 'DUE_SOON'], [3, '2028-06-15', 'OK']]);
    expect(v.nextDue).toBe('2026-12-15');
    expect(viewFilter(filter(), new Map(), '2026-12-16').stages[1].state).toBe('OVERDUE');
  });

  it("applies this phone's pending changes, and ignores rejected ones", () => {
    const pending = pendingFilterChanges([
      change({ filterId: 'f1', stageNos: [1, 2], changedAt: '2026-12-15' }),
      change({ filterId: 'f1', stageNos: [3], changedAt: '2026-12-15' }, 'REJECTED'),
      change({ filterId: 'other', stageNos: [3], changedAt: '2026-12-15' }),
    ]);
    const v = viewFilter(filter(), pending, '2026-12-15');
    expect(v.stages.map((s) => [s.stageNo, s.lastChangedAt, s.dueDate])).toEqual([[1, '2026-12-15', '2027-03-15'], [2, '2026-12-15', '2027-06-15'], [3, null, '2028-06-15']]);
    expect(v.dueStages).toEqual([]);
    expect(v.pendingChanges).toBe(1);
  });

  it('validates a recorded change', () => {
    expect(checkChange([1], '2026-12-15', '2026-06-15', '2026-12-15')).toBe('OK');
    expect(checkChange([], '2026-12-15', '2026-06-15', '2026-12-15')).toBe('NO_STAGE');
    expect(checkChange([1], '15/12/2026', '2026-06-15', '2026-12-15')).toBe('BAD_DATE');
    expect(checkChange([1], '2026-05-01', '2026-06-15', '2026-12-15')).toBe('BEFORE_INSTALL');
    expect(checkChange([1], '2026-12-16', '2026-06-15', '2026-12-15')).toBe('FUTURE');
  });

  it('lists filters with a stage due within two weeks, most urgent first', () => {
    const today = '2026-12-15';
    const a = viewFilter(filter({ id: 'a' }), new Map(), today); // stages 1 and 2 due 15 Dec
    const b = viewFilter(filter({ id: 'b', installedAt: '2026-09-20' }), new Map(), today); // stage 1 due 20 Dec
    const c = viewFilter(filter({ id: 'c', installedAt: '2026-12-01' }), new Map(), today); // nothing soon
    expect(dueCartridges([c, b, a], today).map((v) => [v.filter.id, v.dueStages.length])).toEqual([['a', 2], ['b', 1]]);
  });
});

describe('pendingFilterRemovals', () => {
  it('lists only removals still waiting to be sent', () => {
    const item = (filterId: string, status: OutboxItem['status']): OutboxItem => ({ ...change({ filterId }, status), type: 'FILTER_REMOVE' });
    expect([...pendingFilterRemovals([item('a', 'PENDING'), item('b', 'REJECTED'), change({ filterId: 'c', stageNos: [1], changedAt: '2026-12-01' })])]).toEqual(['a']);
  });
});
