import { ConflictException } from '@nestjs/common';
import { StockCountsService } from './stock-counts.service';

describe('stock count warehouse serialization', () => {
  function build(openCount: unknown = null) {
    const queryRaw = jest.fn().mockResolvedValue([{ id: 'warehouse-1' }]);
    const created = { id: 'count-1', number: 7, lines: [{ productId: 'product-1' }] };
    const tx = {
      warehouse: { findUnique: jest.fn().mockResolvedValue({ id: 'warehouse-1', isActive: true }) },
      $queryRaw: queryRaw,
      stockCount: {
        findFirst: jest.fn().mockResolvedValue(openCount),
        create: jest.fn().mockResolvedValue(created),
      },
      stockBalance: { findMany: jest.fn().mockResolvedValue([{ productId: 'product-1', quantity: '4' }]) },
      product: { count: jest.fn().mockResolvedValue(1) },
    };
    const prisma = {
      $transaction: jest.fn((fn: (client: any) => unknown) => fn(tx)),
      stockCount: { findUnique: jest.fn().mockResolvedValue(created) },
    };
    const audit = { record: jest.fn().mockResolvedValue(undefined) };
    const service = new StockCountsService(prisma as any, {} as any, {} as any, {} as any, audit as any);
    return { service, tx, prisma, audit, queryRaw, created };
  }

  it('locks the warehouse before checking for another draft count', async () => {
    const { service, tx, queryRaw } = build();

    await service.create({ warehouseId: 'warehouse-1', countDate: '2026-12-02' } as any, 'user-1');

    expect(queryRaw).toHaveBeenCalledTimes(1);
    expect(String(queryRaw.mock.calls[0][0].join(''))).toContain('FOR UPDATE');
    expect(queryRaw.mock.invocationCallOrder[0]).toBeLessThan(tx.stockCount.findFirst.mock.invocationCallOrder[0]);
    expect(tx.stockCount.create).toHaveBeenCalledTimes(1);
  });

  it('does not create a second draft count for a warehouse after the lock is acquired', async () => {
    const { service, tx } = build({ id: 'count-existing', number: 6 });

    await expect(
      service.create({ warehouseId: 'warehouse-1', countDate: '2026-12-02' } as any, 'user-1'),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(tx.stockCount.create).not.toHaveBeenCalled();
  });
  it('locks the count row and re-checks DRAFT status before editing lines', async () => {
    const queryRaw = jest.fn().mockResolvedValue([{ id: 'count-1' }]);
    const findUniqueOrThrow = jest.fn().mockResolvedValue({ status: 'DRAFT' });
    const lineUpdate = jest.fn().mockResolvedValue({});
    const tx = {
      $queryRaw: queryRaw,
      stockCount: { findUniqueOrThrow },
      stockCountLine: {
        findUnique: jest.fn().mockResolvedValue({ id: 'line-1' }),
        update: lineUpdate,
      },
    };
    const count = { id: 'count-1', status: 'DRAFT', warehouseId: 'warehouse-1' };
    const prisma = {
      stockCount: { findUnique: jest.fn().mockResolvedValue(count) },
      product: { count: jest.fn().mockResolvedValue(1) },
      $transaction: jest.fn((fn: (client: any) => unknown) => fn(tx)),
    };
    const audit = { record: jest.fn().mockResolvedValue(undefined) };
    const service = new StockCountsService(prisma as any, {} as any, {} as any, {} as any, audit as any);

    await service.setCounts('count-1', {
      lines: [{ productId: 'product-1', countedQty: '3' }],
    } as any, 'user-1');

    expect(queryRaw).toHaveBeenCalledTimes(1);
    expect(String(queryRaw.mock.calls[0][0].join(''))).toContain('FOR UPDATE');
    expect(queryRaw.mock.invocationCallOrder[0]).toBeLessThan(findUniqueOrThrow.mock.invocationCallOrder[0]);
    expect(lineUpdate).toHaveBeenCalledTimes(1);
  });

});
