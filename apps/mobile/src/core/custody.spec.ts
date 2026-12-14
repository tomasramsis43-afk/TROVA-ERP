import { custodyByDay, custodyEffect, custodyMovements } from './custody';
import { summarizeDay, Receipt } from './receipts';

const r = (o: Partial<Receipt> & { kind: Receipt['kind']; total: string }): Receipt => ({
  opId: Math.random().toString(36).slice(2), date: '2026-11-29', createdAt: '2026-11-29T10:00:00Z', customerId: null,
  customerName: null, lines: [], ...o,
});

describe('custody', () => {
  it('cash in: cash sales and collections; credit sales move nothing', () => {
    expect(custodyEffect(r({ kind: 'CASH_SALE', total: '100.00' }))).toBe(10000n);
    expect(custodyEffect(r({ kind: 'COLLECTION', total: '40.50' }))).toBe(4050n);
    expect(custodyEffect(r({ kind: 'CREDIT_SALE', total: '999.00' }))).toBeNull();
  });

  it('cash out: expenses and cash refunds only', () => {
    expect(custodyEffect(r({ kind: 'EXPENSE', total: '25.00' }))).toBe(-2500n);
    expect(custodyEffect(r({ kind: 'RETURN_GOOD', total: '10.00', cashRefund: true }))).toBe(-1000n);
    expect(custodyEffect(r({ kind: 'RETURN_GOOD', total: '10.00', cashRefund: false }))).toBeNull();
    expect(custodyEffect(r({ kind: 'RETURN_DAMAGED', total: '7.00', cashRefund: true }))).toBe(-700n);
  });

  it('lists movements newest first and drops zero and non-cash documents', () => {
    const rows = custodyMovements([
      r({ kind: 'CASH_SALE', total: '10.00', createdAt: '2026-11-29T09:00:00Z' }),
      r({ kind: 'CREDIT_SALE', total: '50.00' }),
      r({ kind: 'EXPENSE', total: '3.00', createdAt: '2026-11-29T11:00:00Z' }),
      r({ kind: 'COLLECTION', total: '0.00' }),
    ]);
    expect(rows.map((x) => x.amount)).toEqual(['-3.00', '10.00']);
  });

  it('day net equals the day summary expected cash (one source of truth)', () => {
    const all = [
      r({ kind: 'CASH_SALE', total: '120.25' }),
      r({ kind: 'COLLECTION', total: '80.00' }),
      r({ kind: 'RETURN_GOOD', total: '20.10', cashRefund: true }),
      r({ kind: 'EXPENSE', total: '15.05' }),
      r({ kind: 'CREDIT_SALE', total: '500.00' }),
    ];
    const [day] = custodyByDay(all);
    expect(day.net).toBe(summarizeDay(all, '2026-11-29').expectedCash);
    expect(day.moneyIn).toBe('200.25');
    expect(day.moneyOut).toBe('35.15');
  });

  it('groups by day, newest first', () => {
    const days = custodyByDay([
      r({ kind: 'CASH_SALE', total: '1.00', date: '2026-11-27' }),
      r({ kind: 'CASH_SALE', total: '2.00', date: '2026-11-29' }),
    ]);
    expect(days.map((d) => d.date)).toEqual(['2026-11-29', '2026-11-27']);
  });
});
