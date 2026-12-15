import { defaultChoice, planTermination, TerminationFacts } from './termination';

const device: TerminationFacts = { kind: 'DEVICE_SALE', total: '6000', paid: '2000', unpaid: '4000', delivered: '0', commission: '300', feePercent: '10' };
const maint: TerminationFacts = { kind: 'MAINTENANCE', total: '1200', paid: '500', unpaid: '700', delivered: '300', commission: '60', feePercent: '10' };
const f = (x: object) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, typeof v === 'object' && v && 'toFixed' in v ? (v as { toFixed: (n: number) => string }).toFixed(2) : v]));

describe('contract termination', () => {
  it('defaults: device returned, paid minus the fee refunded, balance cancelled, commission reversed in proportion', () => {
    const p = planTermination(device, defaultChoice('DEVICE_SALE'));
    expect(f(p)).toMatchObject({ deviceReturned: true, deduction: '600.00', refund: '1400.00', kept: '600.00', cancelled: '4000.00', writtenOff: '0.00' });
    // The company keeps 600 of 6000, so 90% of the commission is reversed.
    expect(p.commissionReversed.toFixed(2)).toBe('270.00');
  });

  it('defaults for maintenance: delivered visits and the fee are kept', () => {
    const p = planTermination(maint, defaultChoice('MAINTENANCE'));
    expect(f(p)).toMatchObject({ deduction: '420.00', refund: '80.00', cancelled: '700.00', commissionReversed: '39.00' });
  });

  it('a kept device stays sold and owed by default', () => {
    const p = planTermination(device, defaultChoice('DEVICE_SALE', false));
    expect(f(p)).toMatchObject({ deviceReturned: false, refund: '0.00', kept: '2000.00', keptAsDebt: '4000.00', commissionReversed: '0.00' });
  });

  it('every amount adds up: refund + kept = paid, cancelled + debt + written off = unpaid', () => {
    for (const choice of [
      { refundPolicy: 'FULL', deviceReturned: true, unpaidPolicy: 'CANCEL', commissionPolicy: 'REVERSE_FULL' },
      { refundPolicy: 'PARTIAL', deduction: '250.5', deviceReturned: true, unpaidPolicy: 'CANCEL', commissionPolicy: 'KEEP' },
      { refundPolicy: 'NONE', deviceReturned: false, unpaidPolicy: 'WRITE_OFF', commissionPolicy: 'REVERSE_PROPORTIONAL' },
    ] as const) {
      const p = planTermination(device, choice);
      expect(p.refund.plus(p.kept).toFixed(2)).toBe('2000.00');
      expect(p.cancelled.plus(p.keptAsDebt).plus(p.writtenOff).toFixed(2)).toBe('4000.00');
    }
  });

  it('refuses choices that do not fit', () => {
    expect(() => planTermination(device, { refundPolicy: 'PARTIAL', deduction: '2000.01', deviceReturned: true, unpaidPolicy: 'CANCEL', commissionPolicy: 'KEEP' })).toThrow(RangeError);
    expect(() => planTermination(device, { refundPolicy: 'FULL', deviceReturned: true, unpaidPolicy: 'KEEP_AS_DEBT', commissionPolicy: 'KEEP' })).toThrow(RangeError);
    expect(() => planTermination(maint, { refundPolicy: 'FULL', deviceReturned: false, unpaidPolicy: 'WRITE_OFF', commissionPolicy: 'KEEP' })).toThrow(RangeError);
    expect(() => planTermination(maint, { refundPolicy: 'FULL', deviceReturned: true, unpaidPolicy: 'CANCEL', commissionPolicy: 'KEEP' })).toThrow(RangeError);
  });
});
