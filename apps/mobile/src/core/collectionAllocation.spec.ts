import { OpenCharge, allocationReceiptLines, distributeCollection } from './collectionAllocation';

const charge = (ref: string, date: string, remaining: string): OpenCharge => ({ ref, date, description: '', amount: remaining, remaining });
const charges = [charge('101', '2026-01-05', '100.00'), charge('102', '2026-02-05', '170.00'), charge('103', '2026-03-05', '50.00')];

describe('collection distribution', () => {
  it('pays the oldest charge first, then the next', () => {
    const d = distributeCollection(charges, '150');
    expect(d.allocations.map((a) => [a.ref, a.applied, a.remainingAfter])).toEqual([['101', '100.00', '0.00'], ['102', '50.00', '120.00']]);
    expect(d.advance).toBe('0.00');
  });

  it('keeps the overpayment as an advance', () => {
    const d = distributeCollection(charges, '400.50');
    expect(d.allocations.map((a) => a.applied)).toEqual(['100.00', '170.00', '50.00']);
    expect(d.advance).toBe('80.50');
  });

  it('applied plus advance always equals the amount, to the cent', () => {
    for (const amount of ['0.01', '0.99', '99.99', '100.01', '319.99', '320.00', '320.01', '9999.99']) {
      const d = distributeCollection(charges, amount);
      const cents = (v: string) => BigInt(v.replace('.', ''));
      const total = d.allocations.reduce((s, a) => s + cents(a.applied), 0n) + cents(d.advance);
      expect(total).toBe(cents(Number(amount).toFixed(2)));
    }
  });

  it('nothing open means everything is an advance; zero allocates nothing', () => {
    expect(distributeCollection([], '25').advance).toBe('25.00');
    expect(distributeCollection(charges, '0').allocations).toEqual([]);
    expect(() => distributeCollection(charges, '-5')).toThrow();
  });

  it('builds receipt lines with the balance left on partly paid charges and the advance', () => {
    const lines = allocationReceiptLines(distributeCollection(charges, '400'), { charge: 'فاتورة', advance: 'دفعة مقدمة' });
    expect(lines.map((l) => l.amount)).toEqual(['100.00', '170.00', '50.00', '80.00']);
    expect(lines[0].name).toBe('فاتورة 101 (2026-01-05)');
    const partial = allocationReceiptLines(distributeCollection(charges, '150'), { charge: 'فاتورة', advance: 'مقدمة' });
    expect(partial[1].name).toBe('فاتورة 102 (2026-02-05) · 120.00');
  });
});
