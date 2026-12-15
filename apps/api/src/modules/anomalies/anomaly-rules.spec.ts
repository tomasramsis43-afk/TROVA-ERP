import { belowCostLoss, clustersAtLeast, discountPercent, duplicateInvoiceGroups } from './anomaly-rules';

describe('anomaly rules', () => {
  it('sums only the lines sold below cost', () => {
    const lines = [
      { lineNet: '90.00', unitCost: '10.0000', baseQty: '10.0000' }, // cost 100, loss 10
      { lineNet: '300.00', unitCost: '10.0000', baseQty: '10.0000' }, // profit, ignored
      { lineNet: '50.00', unitCost: '12.5000', baseQty: '4.0000' }, // cost 50, break-even
    ];
    expect(belowCostLoss(lines).toFixed(2)).toBe('10.00');
    expect(belowCostLoss([]).toFixed(2)).toBe('0.00');
  });

  it('computes the discount percentage and tolerates a zero subtotal', () => {
    expect(discountPercent('200.00', '50.00')).toBe(25);
    expect(discountPercent('0.00', '10.00')).toBe(0);
  });

  it('finds invoices that look entered twice, ignoring different totals, reps, days and anonymous sales', () => {
    const base = { customerId: 'c1', representativeId: 'r1', invoiceDate: '2026-12-15', total: '100.00' };
    const rows = [
      { id: 'a', ...base }, { id: 'b', ...base, total: '100.0' },
      { id: 'c', ...base, total: '101.00' }, { id: 'd', ...base, representativeId: 'r2' },
      { id: 'e', ...base, invoiceDate: '2026-12-14' }, { id: 'f', ...base, customerId: null }, { id: 'g', ...base, customerId: null },
    ];
    expect(duplicateInvoiceGroups(rows).map((g) => g.map((x) => x.id))).toEqual([['a', 'b']]);
  });

  it('keeps only keys that reach the threshold', () => {
    const rows = [{ r: 'x' }, { r: 'x' }, { r: 'x' }, { r: 'y' }, { r: null }];
    const m = clustersAtLeast(rows, (x) => x.r, 3);
    expect([...m.keys()]).toEqual(['x']);
  });
});
