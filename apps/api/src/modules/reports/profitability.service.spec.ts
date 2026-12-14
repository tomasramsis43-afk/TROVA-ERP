import { ProfitabilityService } from './profitability.service';

describe('ProfitabilityService', () => {
  const salesLines = [
    {
      productId: 'p1',
      baseQty: 2,
      lineNet: 20,
      unitCost: 5,
      invoice: {
        id: 'invoice-customer',
        kind: 'SALE',
        customer: {
          id: 'c1',
          code: 'C1',
          nameAr: 'عميل',
          nameEn: 'Customer',
          regionId: 'r1',
          region: { id: 'r1', nameAr: 'المنطقة الأولى', nameEn: 'Area One' },
        },
      },
      product: { id: 'p1', code: 'P1', nameAr: 'صنف', nameEn: 'Product' },
    },
    {
      productId: 'p1',
      baseQty: 3,
      lineNet: 30,
      unitCost: 5,
      invoice: { id: 'invoice-cash', kind: 'SALE', customer: null },
      product: { id: 'p1', code: 'P1', nameAr: 'صنف', nameEn: 'Product' },
    },
  ];

  function service() {
    const prisma = { salesInvoiceLine: { findMany: jest.fn().mockResolvedValue(salesLines) } } as any;
    return new ProfitabilityService(prisma);
  }

  it('includes cash walk-in sales in customer profitability totals', async () => {
    const result = await service().report('customer', '2026-01-01', '2026-01-31');
    expect(result.rows.map((row) => row.key)).toEqual(expect.arrayContaining(['c1', 'CASH_WALK_IN']));
    expect(result.totals).toEqual({ revenue: '50.00', cost: '25.00', profit: '25.00', marginPercent: '50.00' });
  });

  it('includes unassigned and cash sales in area profitability totals', async () => {
    const result = await service().report('area', '2026-01-01', '2026-01-31');
    expect(result.rows.map((row) => row.key)).toEqual(expect.arrayContaining(['r1', 'UNASSIGNED']));
    expect(result.totals).toEqual({ revenue: '50.00', cost: '25.00', profit: '25.00', marginPercent: '50.00' });
  });

  it('keeps decimal precision when summing fractional amounts across products', async () => {
    const fractionalLines = ['p1', 'p2', 'p3'].map((productId, index) => ({
      productId,
      baseQty: '1',
      lineNet: '0.335',
      unitCost: '0',
      invoice: { id: `fractional-${index}`, kind: 'SALE', customer: null },
      product: { id: productId, code: productId.toUpperCase(), nameAr: 'صنف', nameEn: 'Product' },
    }));
    const prisma = { salesInvoiceLine: { findMany: jest.fn().mockResolvedValue(fractionalLines) } } as any;
    const result = await new ProfitabilityService(prisma).report('product', '2026-01-01', '2026-01-31');

    expect(result.totals).toEqual({ revenue: '1.01', cost: '0.00', profit: '1.01', marginPercent: '100.00' });
  });
});
