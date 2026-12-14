import { BadRequestException } from '@nestjs/common';
import { ReconciliationService } from './reconciliation.service';

function setup(previous: { statementDate: Date } | null, entryDate: Date) {
  const tx = {
    journalLine: {
      findMany: jest.fn().mockResolvedValue([
        { id: 'l1', accountId: 'gl-bank', debit: '100.00', credit: '0', reconciled: null, entry: { status: 'POSTED', entryDate } },
      ]),
      aggregate: jest.fn().mockResolvedValue({ _sum: { debit: 0, credit: 0 } }),
    },
    account: { findUniqueOrThrow: jest.fn().mockResolvedValue({ openingDebit: 0, openingCredit: 0 }) },
    bankReconciliation: {
      findFirst: jest.fn().mockResolvedValue(previous),
      create: jest.fn().mockResolvedValue({ id: 'rec1' }),
    },
  };
  const prisma = { $transaction: jest.fn(async (cb: any) => cb(tx)) } as any;
  const fa = { lock: jest.fn().mockResolvedValue({ id: 'b1', kind: 'BANK', glAccountId: 'gl-bank' }) } as any;
  const audit = { record: jest.fn() } as any;
  return { svc: new ReconciliationService(prisma, fa, audit), tx };
}

const dto = { statementDate: '2026-02-28', statementBalance: '100.00', journalLineIds: ['l1'] };

describe('bank reconciliation statement controls', () => {
  it('rejects a line dated after the statement date', async () => {
    const { svc } = setup(null, new Date('2026-03-01T00:00:00.000Z'));
    await expect(svc.reconcile('b1', dto as any, 'u1')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a statement date that does not advance past the last statement', async () => {
    const { svc } = setup({ statementDate: new Date('2026-02-28T00:00:00.000Z') }, new Date('2026-02-15T00:00:00.000Z'));
    await expect(svc.reconcile('b1', dto as any, 'u1')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('accepts a line on or before the statement date and stores that date', async () => {
    const { svc, tx } = setup({ statementDate: new Date('2026-01-31T00:00:00.000Z') }, new Date('2026-02-15T00:00:00.000Z'));
    await expect(svc.reconcile('b1', dto as any, 'u1')).resolves.toMatchObject({ id: 'rec1' });
    expect(tx.bankReconciliation.create.mock.calls[0][0].data.statementDate).toEqual(new Date('2026-02-28T00:00:00.000Z'));
  });
});
