import { AccountsService } from './accounts.service';

describe('AccountsService.update opening balance concurrency', () => {
  function setup(openingCredit = '0.00') {
    const events: string[] = [];
    const existing = {
      id: 'account-1',
      organizationId: 'org-1',
      code: '1000',
      nameAr: 'Cash',
      nameEn: 'Cash',
      isActive: true,
      openingDebit: { toString: () => '100.00' },
      openingCredit: { toString: () => openingCredit },
    };
    const tx = {
      account: {
        findUnique: jest.fn(async () => { events.push('read-account'); return existing; }),
        update: jest.fn(async ({ data }: any) => { events.push('update-account'); return { ...existing, ...data }; }),
      },
      journalLine: { count: jest.fn(async () => { events.push('count-postings'); return 0; }) },
      $queryRaw: jest.fn(async () => { events.push('lock-account'); return [{ id: existing.id }]; }),
    };
    const prisma = { $transaction: jest.fn(async (cb: any) => cb(tx)) } as any;
    const audit = { record: jest.fn().mockResolvedValue(undefined) } as any;
    return { service: new AccountsService(prisma, audit), tx, events, audit };
  }

  it('locks and re-reads the account before checking for journal lines and updating', async () => {
    const { service, events, tx } = setup();
    await service.update('account-1', { nameAr: 'Cash updated' } as any, 'user-1');
    expect(events).toEqual(['read-account', 'lock-account', 'read-account', 'update-account']);
    expect(tx.account.update).toHaveBeenCalledTimes(1);
  });

  it('rejects changing only one side when the resulting opening balance would be both debit and credit', async () => {
    const { service, events, tx } = setup('25.00');
    await expect(service.update('account-1', { openingDebit: '50.00' } as any, 'user-1'))
      .rejects.toThrow('Opening balance must be either debit or credit');
    expect(events).toEqual(['read-account', 'lock-account', 'read-account', 'count-postings']);
    expect(tx.account.update).not.toHaveBeenCalled();
  });
});
