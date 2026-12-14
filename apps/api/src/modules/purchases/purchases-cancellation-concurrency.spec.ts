import { ConflictException } from '@nestjs/common';
import { PurchasesService } from './purchases.service';

describe('purchase invoice cancellation concurrency', () => {
  it('locks and re-reads the invoice before reversing stock', async () => {
    const posted = { id: 'purchase-1', warehouseId: 'warehouse-1', status: 'POSTED' };
    const cancelled = { ...posted, status: 'CANCELLED' };
    const findUnique = jest.fn().mockResolvedValueOnce(posted).mockResolvedValueOnce(cancelled);
    const queryRaw = jest.fn().mockResolvedValue([{ id: posted.id }]);
    const tx = { purchaseInvoice: { findUnique }, $queryRaw: queryRaw };
    const prisma = { $transaction: jest.fn((fn: (client: any) => unknown) => fn(tx)) };
    const stock = { reverseMovements: jest.fn() };
    const service = new PurchasesService(
      prisma as any, stock as any, {} as any, {} as any, {} as any,
      {} as any, {} as any, {} as any, {} as any,
    );

    await expect(service.cancel('purchase-1', 'duplicate request', { id: 'user-1', roles: ['SYSTEM_ADMIN'], branchId: null } as any))
      .rejects.toBeInstanceOf(ConflictException);

    expect(queryRaw).toHaveBeenCalledTimes(1);
    expect(String(queryRaw.mock.calls[0][0].join(''))).toContain('FOR UPDATE');
    expect(queryRaw.mock.invocationCallOrder[0]).toBeLessThan(findUnique.mock.invocationCallOrder[1]);
    expect(stock.reverseMovements).not.toHaveBeenCalled();
  });
});
