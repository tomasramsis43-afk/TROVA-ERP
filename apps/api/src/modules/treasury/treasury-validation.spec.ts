import { BadRequestException } from '@nestjs/common';
import { ChequesService } from './cheques.service';
import { VouchersService } from './vouchers.service';

function cheques(prisma: any = {}) {
  return new ChequesService(prisma, {} as any, {} as any, {} as any, {} as any);
}

describe('cheque validation and posting safety', () => {
  it('rejects a due date before the cheque date before any database work', async () => {
    const prisma = { $transaction: jest.fn() };
    await expect(
      cheques(prisma).receive(
        { idempotencyKey: 'key-12345678', chequeNumber: '1', bankName: 'Bank', receivedDate: '2026-02-01', dueDate: '2026-01-31', amount: '100.00', customerId: 'c1' } as any,
        'user-1',
        null,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('refuses incoming cheques for inactive customers', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      cheque: { findUnique: jest.fn().mockResolvedValue(null), create: jest.fn() },
      customer: { findUnique: jest.fn().mockResolvedValue({ isActive: false }) },
    };
    const prisma = { tenantId: jest.fn().mockResolvedValue('org-1'), $transaction: jest.fn(async (cb: any) => cb(tx)) };
    await expect(
      cheques(prisma).receive(
        { idempotencyKey: 'key-12345678', chequeNumber: '1', bankName: 'Bank', receivedDate: '2026-02-01', dueDate: '2026-03-01', amount: '100.00', customerId: 'c1' } as any,
        'user-1',
        null,
      ),
    ).rejects.toThrow(/inactive/);
    expect(tx.cheque.create).not.toHaveBeenCalled();
  });

  it('uses different journal keys for settlement and bounce', async () => {
    const keys: string[] = [];
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'ch1' }]),
      cheque: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'ch1', status: 'PENDING', direction: 'INCOMING', chequeNumber: 'CH-1',
          amount: { toString: () => '100.00' }, receivedDate: new Date('2026-02-01T00:00:00.000Z'),
          partyId: 'c1', financialAccountId: null, branchId: null,
        }),
        update: jest.fn(async (args: any) => args.data),
      },
      financialAccount: { findUnique: jest.fn().mockResolvedValue({ id: 'b1', kind: 'BANK', glAccountId: 'gl-bank', branchId: null }) },
    };
    const posting = { post: jest.fn(async (input: any) => { keys.push(input.idempotencyKey); return { entry: { id: 'entry-1' } }; }) };
    const accounts = { resolve: jest.fn().mockResolvedValue({ CHEQUES_UNDER_COLLECTION: 'gl-cuc', CHEQUES_PAYABLE: 'gl-cp', RECEIVABLES: 'gl-ar', PAYABLES: 'gl-ap' }) };
    const prisma = { tenantId: jest.fn().mockResolvedValue('org-1'), $transaction: jest.fn(async (cb: any) => cb(tx)) };
    const svc = new ChequesService(prisma as any, { lock: jest.fn().mockResolvedValue({ id: 'b1', kind: 'BANK', glAccountId: 'gl-bank' }) } as any, posting as any, accounts as any, { record: jest.fn() } as any);

    await svc.settle('ch1', { date: '2026-02-02', financialAccountId: 'b1' } as any, 'user-1', null);
    await svc.bounce('ch1', { date: '2026-02-03', reason: 'Insufficient funds' } as any, 'user-1', null);

    expect(keys).toEqual(['journal:cheque-settle:ch1', 'journal:cheque-bounce:ch1']);
  });

  it('rejects a settlement dated before the cheque', async () => {
    expect(() =>
      cheques()['assertSettlementDate'](new Date('2026-01-01T00:00:00.000Z'), new Date('2026-02-01T00:00:00.000Z')),
    ).toThrow(BadRequestException);
  });
});

describe('voucher party validation', () => {
  it('refuses postings to inactive parties', async () => {
    const svc = new VouchersService({} as any, {} as any, {} as any, {} as any, {} as any);
    const tx = { customer: { findUnique: jest.fn().mockResolvedValue({ isActive: false }) }, supplier: { findUnique: jest.fn() } };
    await expect(
      svc['resolveCounter'](tx as any, { type: 'RECEIPT', partyType: 'CUSTOMER', partyId: 'c1' } as any),
    ).rejects.toThrow(/inactive/);
    expect(tx.supplier.findUnique).not.toHaveBeenCalled();
  });
});
