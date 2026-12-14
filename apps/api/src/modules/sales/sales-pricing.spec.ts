import { ForbiddenException } from '@nestjs/common';
import { dec } from '@erp/accounting-engine';
import { AuthUser } from '../../common/decorators/auth.decorators';
import { SalesService } from './sales.service';

const user: AuthUser = {
  id: 'u1',
  email: 'u@example.com',
  roles: ['SALES'],
  permissions: [],
  branchId: 'b1',
  organizationId: 'org-1',
};

function build() {
  const conversion = { toBaseQty: jest.fn().mockResolvedValue(dec('1')) };
  const service = new SalesService(
    {} as never,
    {} as never,
    conversion as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );
  const tx = {
    warehouse: { findMany: jest.fn().mockResolvedValue([]) },
    product: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'p1',
        isActive: true,
        retailPrice: '100',
        wholesalePrice: '90',
      }),
    },
    customerPrice: { findUnique: jest.fn().mockResolvedValue(null) },
  };
  return { service, tx };
}

const dto = (line: Record<string, unknown>, exchangeRate = '1') =>
  ({
    exchangeRate,
    priceList: 'RETAIL',
    lines: [{ productId: 'p1', quantity: '1', ...line }],
  }) as never;

describe('sales pricing and foreign currency', () => {
  it('keeps the base-currency default price for a foreign-currency document', async () => {
    const { service, tx } = build();
    // 1 USD = 50 EGP. A product whose base price is 100 EGP must still sell for 100 EGP.
    const [line] = await service['priceLines'](tx as never, dto({}, '50'), { id: 'w1', type: 'MAIN' }, undefined, user, 'SALE', undefined, 0.05);
    expect(line.unitPrice.toFixed(2)).toBe('100.00');
    expect(line.lineGross.toFixed(2)).toBe('100.00');
  });

  it('converts a price typed in the document currency into the base currency', async () => {
    const { service, tx } = build();
    // The customer is quoted 2 USD; at 50 EGP/USD the ledger stores 100 EGP.
    const [line] = await service['priceLines'](tx as never, dto({ unitPrice: '2' }, '50'), { id: 'w1', type: 'MAIN' }, undefined, user, 'SALE', undefined, 0.05);
    expect(line.unitPrice.toFixed(2)).toBe('100.00');
    expect(line.lineGross.toFixed(2)).toBe('100.00');
  });

  it('treats the discount as a document-currency amount too', async () => {
    const { service, tx } = build();
    const [line] = await service['priceLines'](tx as never, dto({ discount: '0.05' }, '50'), { id: 'w1', type: 'MAIN' }, undefined, user, 'SALE', undefined, 0.05);
    // 0.05 USD = 2.5 EGP, below the 5% approval threshold.
    expect(line.discount.toFixed(2)).toBe('2.50');
    expect(line.lineNet.toFixed(2)).toBe('97.50');
  });

  it('applies the approval threshold to the base-currency amounts', async () => {
    const { service, tx } = build();
    // 1 USD discount on a 2 USD line is 50% > 5%, regardless of the exchange rate.
    await expect(
      service['priceLines'](tx as never, dto({ unitPrice: '2', discount: '1' }, '50'), { id: 'w1', type: 'MAIN' }, undefined, user, 'SALE', undefined, 0.05),
    ).rejects.toThrow(ForbiddenException);
    const approver = { ...user, permissions: ['sales:approve_discount'] };
    const [line] = await service['priceLines'](tx as never, dto({ unitPrice: '2', discount: '1' }, '50'), { id: 'w1', type: 'MAIN' }, undefined, approver, 'SALE', undefined, 0.05);
    expect(line.lineNet.toFixed(2)).toBe('50.00');
  });
});
