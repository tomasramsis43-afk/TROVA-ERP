import { distributePayment, openCharges, SettlementLine } from './settlement';

const line = (ref: string, date: string, debit: string, credit = '0'): SettlementLine => ({ ref, date, description: `doc ${ref}`, debit, credit });

describe('open charges (FIFO)', () => {
  it('earlier payments settle the oldest invoice first', () => {
    const r = openCharges('CUSTOMER', [line('1', '2026-01-01', '100'), line('2', '2026-02-01', '200'), line('3', '2026-03-01', '0', '130')]);
    expect(r.charges.map((c) => [c.ref, c.remaining])).toEqual([['2', '170.00']]);
    expect(r.unappliedCredit).toBe('0.00');
  });

  it('an overpayment is reported as unapplied credit, never netted away', () => {
    const r = openCharges('CUSTOMER', [line('1', '2026-01-01', '50'), line('2', '2026-02-01', '0', '80')]);
    expect(r.charges).toEqual([]);
    expect(r.unappliedCredit).toBe('30.00');
  });

  it('suppliers charge on the credit side', () => {
    const r = openCharges('SUPPLIER', [line('1', '2026-01-01', '0', '300'), line('2', '2026-02-01', '120')]);
    expect(r.charges.map((c) => c.remaining)).toEqual(['180.00']);
  });

  it('matches the aging total for the same lines', () => {
    const lines = [line('1', '2026-01-01', '10.10'), line('2', '2026-01-02', '20.20'), line('3', '2026-01-03', '0', '15.05')];
    const total = openCharges('CUSTOMER', lines).charges.reduce((a, c) => a + Number(c.remaining), 0);
    expect(total.toFixed(2)).toBe('15.25');
  });
});

describe('distributePayment', () => {
  const charges = [
    { ref: 'A', date: '2026-01-01', description: 'a', amount: '100.00', remaining: '100.00' },
    { ref: 'B', date: '2026-02-01', description: 'b', amount: '200.00', remaining: '170.00' },
    { ref: 'C', date: '2026-03-01', description: 'c', amount: '50.00', remaining: '50.00' },
  ];

  it('fills the oldest charge first and stops when the money runs out', () => {
    const r = distributePayment(charges, '150.00');
    expect(r.allocations.map((a) => [a.ref, a.applied, a.remainingAfter])).toEqual([['A', '100.00', '0.00'], ['B', '50.00', '120.00']]);
    expect(r.advance).toBe('0.00');
  });

  it('settles everything and keeps the rest as an advance', () => {
    const r = distributePayment(charges, '400');
    expect(r.allocations.map((a) => a.applied)).toEqual(['100.00', '170.00', '50.00']);
    expect(r.advance).toBe('80.00');
  });

  it('the applied amounts plus the advance always equal the payment', () => {
    for (const amount of ['0.01', '99.99', '100.00', '100.01', '320.00', '320.01', '1000.00']) {
      const r = distributePayment(charges, amount);
      const sum = r.allocations.reduce((a, x) => a + Math.round(Number(x.applied) * 100), 0) + Math.round(Number(r.advance) * 100);
      expect(sum).toBe(Math.round(Number(amount) * 100));
    }
  });

  it('zero payment allocates nothing and a negative one is rejected', () => {
    expect(distributePayment(charges, '0').allocations).toEqual([]);
    expect(() => distributePayment(charges, '-1')).toThrow(RangeError);
  });

  it('no open charges means the whole payment is an advance', () => {
    expect(distributePayment([], '75').advance).toBe('75.00');
  });
});
