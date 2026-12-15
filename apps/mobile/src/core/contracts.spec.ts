import { OutboxItem } from './outbox';
import { FieldContract, addDays, checkCollection, dueWork, pendingContractOps, viewContract } from './contracts';
import { missingCartridges, takeCartridges } from './contracts';

const contract = (over: Partial<FieldContract> = {}): FieldContract => ({
  id: 'c1', number: 7, kind: 'MAINTENANCE', status: 'ACTIVE', customerId: 'cu1', contractDate: '2026-12-01', months: 3, totalValue: '300.00', filterName: null,
  installments: [
    { id: 'i1', sequence: 1, dueDate: '2026-12-10', amount: '100.00', paidAmount: '40.00' },
    { id: 'i2', sequence: 2, dueDate: '2027-01-10', amount: '100.00', paidAmount: '0.00' },
    { id: 'i3', sequence: 3, dueDate: '2027-02-10', amount: '100.00', paidAmount: '0.00' },
  ],
  visits: [
    { id: 'v1', sequence: 1, plannedDate: '2026-12-20', stages: [{ stageNo: 1, nameAr: 'قطن', nameEn: null }] },
    { id: 'v2', sequence: 2, plannedDate: '2027-03-01', stages: [] },
  ],
  ...over,
});
const op = (type: OutboxItem['type'], payload: Record<string, unknown>, status: OutboxItem['status'] = 'PENDING'): OutboxItem => ({
  opId: Math.random().toString(36), type, payload, status, clientCreatedAt: '2026-12-15T10:00:00Z', error: null, attempts: 0,
});

describe('field contracts', () => {
  it('shows what is owed after the last sync, earliest installment first', () => {
    const v = viewContract(contract(), pendingContractOps([]), '2026-12-15');
    expect(v.owed).toBe('260.00');
    expect(v.nextDue).toMatchObject({ id: 'i1', open: '60.00', overdue: true });
    expect(v.visits.map((x) => [x.id, x.overdue])).toEqual([['v1', false], ['v2', false]]);
  });

  it("applies the phone's pending collections first-due first, and ignores rejected ones and other contracts", () => {
    const pending = pendingContractOps([
      op('CONTRACT_COLLECTION', { contractId: 'c1', amount: '100' }),
      op('CONTRACT_COLLECTION', { contractId: 'c1', amount: '500' }, 'REJECTED'),
      op('CONTRACT_COLLECTION', { contractId: 'other', amount: '50' }),
      op('CONTRACT_VISIT', { visitId: 'v1' }),
    ]);
    const v = viewContract(contract(), pending, '2026-12-15');
    expect(v.pendingCollected).toBe('100.00');
    expect(v.owed).toBe('160.00');
    expect(v.installments.map((i) => [i.id, i.open, i.paidAmount])).toEqual([['i2', '60.00', '40.00'], ['i3', '100.00', '0.00']]);
    expect(v.visits.map((x) => x.id)).toEqual(['v2']);
    expect(v.pendingVisits).toBe(1);
  });

  it('refuses a collection that is not positive or is more than is owed', () => {
    expect(checkCollection('60', '60.00')).toBe('OK');
    expect(checkCollection('60.01', '60.00')).toBe('TOO_MUCH');
    expect(checkCollection('0', '60.00')).toBe('INVALID');
    expect(checkCollection('abc', '60.00')).toBe('INVALID');
  });

  it('lists the next installment due within a week and visits within two weeks, overdue first', () => {
    const today = '2026-12-15';
    const views = [
      viewContract(contract(), pendingContractOps([]), today),
      viewContract(contract({ id: 'c2', installments: [{ id: 'j1', sequence: 1, dueDate: '2027-01-30', amount: '50.00', paidAmount: '0.00' }], visits: [] }), pendingContractOps([]), today),
    ];
    const due = dueWork(views, today);
    expect(due.installments.map((r) => r.installment.id)).toEqual(['i1']);
    expect(due.visits.map((r) => r.visit.id)).toEqual(['v1']);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('cartridges of a maintenance visit', () => {
  const stages = [
    { stageNo: 1, nameAr: 'رواسب', nameEn: null, productId: 'sed' },
    { stageNo: 2, nameAr: 'كربون', nameEn: null, productId: 'crb' },
    { stageNo: 3, nameAr: 'ممبرين', nameEn: null, productId: null },
  ];
  it('lists what the van lacks and takes one cartridge per linked stage', () => {
    const van = new Map([['sed', '1.0000'], ['crb', '0']]);
    expect(missingCartridges(stages, van)).toEqual(['crb']);
    van.set('crb', '2');
    expect(missingCartridges(stages, van)).toEqual([]);
    expect(takeCartridges(stages, van)).toEqual(new Map([['sed', '0.0000'], ['crb', '1.0000']]));
  });
});
