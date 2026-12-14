import { NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { VouchersService } from './vouchers.service';

describe('voucher idempotency branch isolation', () => {
  it('does not return a winning voucher from another branch after a unique-key race', async () => {
    const prisma = {
      $transaction: jest.fn().mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
          code: 'P2002', clientVersion: 'test',
        }),
      ),
      voucher: { findUnique: jest.fn().mockResolvedValue({ id: 'voucher-b', branchId: 'branch-b' }) },
    };
    const service = new VouchersService(
      prisma as any, {} as any, {} as any, {} as any, {} as any,
    );
    jest.spyOn(service as any, 'assertAccountsInBranch').mockResolvedValue(undefined);

    await expect(service.create({ idempotencyKey: 'shared-key' } as any, {
      id: 'user-a', email: 'a@example.test', roles: [], permissions: [],
      branchId: 'branch-a', organizationId: 'org-a',
    } as any)).rejects.toBeInstanceOf(NotFoundException);
  });
});
