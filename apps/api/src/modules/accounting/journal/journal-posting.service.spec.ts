import { JournalPostingService } from './journal-posting.service';

describe('JournalPostingService account locking', () => {
  it('locks accounts in deterministic order and re-reads them before period validation and posting', async () => {
    const events: string[] = [];
    const accounts = [
      { id: 'account-a', organizationId: 'org-1', code: '1000', isActive: true, isPostable: true },
      { id: 'account-b', organizationId: 'org-1', code: '2000', isActive: true, isPostable: true },
    ];
    const tx = {
      account: {
        findMany: jest.fn(async () => { events.push('read-accounts'); return accounts; }),
      },
      fiscalPeriod: {
        findFirst: jest.fn(async () => { events.push('read-period'); return { id: 'period-1', organizationId: 'org-1', status: 'OPEN' }; }),
      },
      journalEntry: {
        create: jest.fn(async () => { events.push('create-entry'); return { id: 'entry-1', lines: [] }; }),
      },
      $queryRaw: jest.fn(async (query: TemplateStringsArray) => { events.push('lock-row'); return query[0].includes('"Account"') ? [{ id: 'account-a' }, { id: 'account-b' }] : [{ id: 'period-1' }]; }),
    };
    const prisma = { $transaction: jest.fn(async (cb: any) => cb(tx)) } as any;
    const service = new JournalPostingService(prisma, {} as any);

    const result = await service.post({
      entryDate: new Date('2026-06-30T00:00:00.000Z'),
      description: 'Test journal',
      source: 'TEST',
      lines: [
        { accountId: 'account-a', debit: '100.00', credit: '0.00' },
        { accountId: 'account-b', debit: '0.00', credit: '100.00' },
      ],
    });

    expect(result.entry.id).toBe('entry-1');
    // A plain (lock-free) account read resolves the organization first; then the period is locked and
    // re-read; only then are account rows locked. The period -> accounts lock order is unchanged.
    expect(events).toEqual([
      'read-accounts', 'read-period', 'lock-row', 'read-period',
      'lock-row', 'read-accounts', 'create-entry',
    ]);
    expect(tx.$queryRaw).toHaveBeenCalledTimes(2);
    expect((tx.fiscalPeriod.findFirst.mock.calls as unknown as { where: object }[][])[0][0].where).toMatchObject({ organizationId: 'org-1' });
  });

  it('rejects accounts from more than one organization before attempting to post', async () => {
    const tx = {
      account: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'account-a', organizationId: 'org-1', code: '1000', isActive: true, isPostable: true },
          { id: 'account-b', organizationId: 'org-2', code: '2000', isActive: true, isPostable: true },
        ]),
      },
      fiscalPeriod: { findFirst: jest.fn().mockResolvedValue({ id: 'period-1', organizationId: 'org-1', status: 'OPEN' }) },
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'period-1' }]),
    };
    const prisma = { $transaction: jest.fn(async (cb: any) => cb(tx)) } as any;
    const service = new JournalPostingService(prisma, {} as any);

    await expect(service.post({
      entryDate: new Date('2026-06-30T00:00:00.000Z'),
      description: 'Cross-organization journal',
      source: 'TEST',
      lines: [
        { accountId: 'account-a', debit: '100.00', credit: '0.00' },
        { accountId: 'account-b', debit: '0.00', credit: '100.00' },
      ],
    })).rejects.toThrow('Journal lines must use accounts from one organization');
    // Invalid input is rejected before any row lock is taken.
    expect(tx.$queryRaw).not.toHaveBeenCalled();
  });
});
