import { NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PurchasesService } from './purchases.service';

describe('purchase idempotency branch isolation', () => {
  it('does not return a winning invoice from another branch after a unique-key race', async () => {
    const prisma = {
      purchaseInvoice: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'purchase-other-branch', warehouseId: 'warehouse-b', branchId: 'branch-b',
        }),
      },
      warehouse: { findUnique: jest.fn().mockResolvedValue({ branchId: 'branch-b' }) },
    };
    const service = new PurchasesService(
      prisma as any, {} as any, {} as any, {} as any, {} as any,
      {} as any, {} as any, {} as any, {} as any,
    );
    jest.spyOn(service as any, 'createOnce').mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002', clientVersion: 'test',
      }),
    );

    await expect(service.createInvoice({ idempotencyKey: 'shared-key' } as any, {
      id: 'user-a', email: 'a@example.test', roles: [], permissions: [],
      branchId: 'branch-a', organizationId: 'org-a',
    })).rejects.toBeInstanceOf(NotFoundException);
  });
});
