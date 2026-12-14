import { ConflictException } from '@nestjs/common';
import { VouchersService } from './vouchers.service';

describe('voucher cancellation concurrency', () => {
  it('locks and re-reads the voucher before reversing its journal entry', async () => {
    const posted = {
      id: 'voucher-1', branchId: 'branch-1', status: 'POSTED',
      financialAccountId: 'cash-1', toFinancialAccountId: null,
      type: 'PAYMENT', voucherDate: new Date('2026-12-01'), amount: '10',
      journalEntryId: 'journal-1', number: 1,
    };
    const cancelled = { ...posted, status: 'CANCELLED' };
    const findUnique = jest.fn().mockResolvedValueOnce(posted).mockResolvedValueOnce(cancelled);
    const queryRaw = jest.fn().mockResolvedValue([{ id: posted.id }]);
    const tx = { voucher: { findUnique }, $queryRaw: queryRaw };
    const prisma = { $transaction: jest.fn((fn: (client: any) => unknown) => fn(tx)) };
    const service = new VouchersService(
      prisma as any, {} as any, {} as any, {} as any, {} as any,
    );

    await expect(service.cancel('voucher-1', 'duplicate request', {
      id: 'user-1', roles: ['SYSTEM_ADMIN'], branchId: null,
    } as any)).rejects.toBeInstanceOf(ConflictException);

    expect(queryRaw).toHaveBeenCalledTimes(1);
    expect(String(queryRaw.mock.calls[0][0].join(''))).toContain('FOR UPDATE');
    expect(queryRaw.mock.invocationCallOrder[0]).toBeLessThan(findUnique.mock.invocationCallOrder[1]);
  });
});
