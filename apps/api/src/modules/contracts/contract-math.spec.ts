import { Decimal } from '@erp/accounting-engine';
import { allocateFifo, installmentStatus, monthlyDueDates, planVisits, splitByWeight, splitEqual } from './contract-math';
import { isoDay } from '../filters/filter-schedule';

const d = (s: string) => new Date(`${s}T00:00:00.000Z`);
const s = (xs: Decimal[]) => xs.map((x) => x.toFixed(2));
const sum = (xs: Decimal[]) => xs.reduce((a, b) => a.plus(b), new Decimal(0)).toFixed(2);

describe('contract math', () => {
  it('splits equally with the remainder on the last installment', () => {
    expect(s(splitEqual('1000', 3))).toEqual(['333.33', '333.33', '333.34']);
    expect(s(splitEqual('100', 1))).toEqual(['100.00']);
    expect(sum(splitEqual('12345.67', 7))).toBe('12345.67');
    expect(splitEqual('100', 0)).toEqual([]);
  });

  it('splits by weight, or equally when there are no weights', () => {
    expect(s(splitByWeight('900', ['100', '200', '0']))).toEqual(['300.00', '600.00', '0.00']);
    expect(s(splitByWeight('100', ['0', '0', '0']))).toEqual(['33.33', '33.33', '33.34']);
    expect(sum(splitByWeight('1000', ['3', '7', '11']))).toBe('1000.00');
  });

  it('steps due dates one month and clamps to the end of the month', () => {
    expect(monthlyDueDates(d('2027-01-31'), 4).map(isoDay)).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
  });

  it('applies a payment to the first open installments and refuses overpayment', () => {
    const inst = [
      { id: 'b', sequence: 2, amount: '100', paidAmount: '0' },
      { id: 'a', sequence: 1, amount: '100', paidAmount: '40' },
      { id: 'c', sequence: 3, amount: '100', paidAmount: '0' },
    ];
    expect(allocateFifo(inst, '150').map((x) => [x.id, x.amount.toFixed(2)])).toEqual([['a', '60.00'], ['b', '90.00']]);
    expect(() => allocateFifo(inst, '260.01')).toThrow(RangeError);
    expect(installmentStatus('100', '0')).toBe('PENDING');
    expect(installmentStatus('100', '40')).toBe('PARTIAL');
    expect(installmentStatus('100', '100')).toBe('PAID');
  });

  it('plans maintenance visits from the stage schedule, one per month', () => {
    const visits = planVisits(
      [
        { stageNo: 1, intervalMonths: 3, nextDue: d('2027-01-10') },
        { stageNo: 2, intervalMonths: 6, nextDue: d('2027-01-20') },
        { stageNo: 3, intervalMonths: 24, nextDue: d('2028-05-01') },
        // Already overdue at signing: changed in the first visit.
        { stageNo: 4, intervalMonths: 12, nextDue: d('2026-11-01') },
      ],
      d('2027-01-01'),
      12,
    );
    expect(visits).toEqual([
      { date: '2027-01-01', stageNos: [1, 2, 4] },
      { date: '2027-04-10', stageNos: [1] },
      { date: '2027-07-10', stageNos: [1, 2] },
      { date: '2027-10-10', stageNos: [1] },
    ]);
  });
});
