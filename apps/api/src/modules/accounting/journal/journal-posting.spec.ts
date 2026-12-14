import { BadRequestException } from '@nestjs/common';
import { JournalPostingService } from './journal-posting.service';

describe('JournalPostingService party subledger validation', () => {
  function setup() {
    const accounts = [
      { id: 'ar', code: '12', organizationId: 'org1', isActive: true, isPostable: true },
      { id: 'cash', code: '1101', organizationId: 'org1', isActive: true, isPostable: true },
    ];
    const tx = {
      account: { findMany: jest.fn().mockResolvedValue(accounts) },
      fiscalPeriod: { findFirst: jest.fn().mockResolvedValue({ id: 'p1', organizationId: 'org1', status: 'OPEN' }) },
      $queryRaw: jest.fn().mockImplementation((strings: TemplateStringsArray) => Promise.resolve(strings.join('').includes('FROM "Account"') ? [{ id: 'ar' }, { id: 'cash' }] : [{ id: 'p1' }])),
      customer: { findFirst: jest.fn().mockResolvedValue({ isActive: true }) },
      supplier: { findFirst: jest.fn().mockResolvedValue({ isActive: true }) },
      journalEntry: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'e1', ...data })),
      },
    };
    const prisma = { $transaction: jest.fn(async (cb: any) => cb(tx)) } as any;
    const systemAccounts = { resolve: jest.fn().mockResolvedValue({ RECEIVABLES: 'ar', PAYABLES: 'ap' }) } as any;
    return { svc: new JournalPostingService(prisma, systemAccounts), tx, systemAccounts };
  }

  const input = {
    entryDate: new Date('2026-01-15'),
    description: 'Manual adjustment',
    source: 'MANUAL',
    lines: [
      { accountId: 'ar', debit: '100.00', credit: '0', partyType: 'CUSTOMER' as const, partyId: 'c1' },
      { accountId: 'cash', debit: '0', credit: '100.00' },
    ],
  };

  it('accepts an active party on the receivables control account', async () => {
    const { svc } = setup();
    await expect(svc.post(input)).resolves.toMatchObject({ created: true });
  });

  it('rejects a party tag on a non-control account', async () => {
    const { svc } = setup();
    await expect(svc.post({
      ...input,
      lines: [
        { accountId: 'cash', debit: '100.00', credit: '0', partyType: 'CUSTOMER', partyId: 'c1' },
        { accountId: 'ar', debit: '0', credit: '100.00' },
      ],
    } as any)).rejects.toThrow(BadRequestException);
  });

  it('rejects an inactive party', async () => {
    const { svc, tx } = setup();
    tx.customer.findFirst.mockResolvedValueOnce({ isActive: false });
    await expect(svc.post(input)).rejects.toThrow(BadRequestException);
  });
});

describe('JournalPostingService fiscal-period locking', () => {
  it('locks the period row and re-checks status before allowing a posting', async () => {
    const tx = {
      fiscalPeriod: {
        findFirst: jest.fn()
          .mockResolvedValueOnce({ id: 'p1', organizationId: 'org1', status: 'OPEN' })
          .mockResolvedValueOnce({ id: 'p1', organizationId: 'org1', status: 'CLOSED' }),
      },
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'p1' }]),
    } as any;
    const svc = new JournalPostingService({} as any, {} as any);

    await expect(svc.assertPeriodOpen(tx, new Date('2026-01-15')))
      .rejects.toThrow('The fiscal period is closed');
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(tx.fiscalPeriod.findFirst).toHaveBeenCalledTimes(2);
  });

  it('scopes the period lookup to the posting organization', async () => {
    const tx = {
      fiscalPeriod: { findFirst: jest.fn().mockResolvedValue({ id: 'p1', organizationId: 'org1', status: 'OPEN' }) },
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'p1' }]),
    } as any;
    const svc = new JournalPostingService({} as any, {} as any);

    await expect(svc.assertPeriodOpen(tx, new Date('2026-01-15'), 'org1')).resolves.toBe('p1');
    expect(tx.fiscalPeriod.findFirst.mock.calls[0][0].where).toMatchObject({ organizationId: 'org1' });
  });

  it('rejects when the organization-scoped period row cannot be locked', async () => {
    const tx = {
      fiscalPeriod: { findFirst: jest.fn().mockResolvedValue({ id: 'p1', organizationId: 'org1', status: 'OPEN' }) },
      $queryRaw: jest.fn().mockResolvedValue([]),
    } as any;
    const svc = new JournalPostingService({} as any, {} as any);

    await expect(svc.assertPeriodOpen(tx, new Date('2026-01-15')))
      .rejects.toThrow('No fiscal period covers this date');
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(tx.fiscalPeriod.findFirst).toHaveBeenCalledTimes(1);
  });
});
