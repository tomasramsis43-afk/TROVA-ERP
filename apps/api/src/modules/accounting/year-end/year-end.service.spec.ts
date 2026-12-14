import { YearEndService } from './year-end.service';

describe('YearEndService.close concurrency', () => {
  function setup() {
    const events: string[] = [];
    const period = {
      id: 'period-1',
      organizationId: 'org-1',
      name: 'FY 2026',
      status: 'OPEN',
      startDate: new Date('2026-01-01T00:00:00.000Z'),
      endDate: new Date('2026-12-31T00:00:00.000Z'),
    };
    const tx = {
      fiscalPeriod: { findUnique: jest.fn(async () => { events.push('read-period'); return period; }) },
      $queryRaw: jest.fn(async () => { events.push('lock-period'); return [{ id: period.id }]; }),
      journalEntry: { count: jest.fn(async () => { events.push('check-idempotency'); return 0; }) },
      account: { findMany: jest.fn(async () => { events.push('read-accounts'); return [{ id: 'revenue-1', code: '4000', nameAr: 'إيرادات', nameEn: 'Revenue', type: 'REVENUE' }]; }) },
      journalLine: { groupBy: jest.fn(async () => { events.push('read-balances'); return [{ accountId: 'revenue-1', _sum: { debit: 0, credit: { toString: () => '100.00' } } }]; }) },
    };
    const prisma = { $transaction: jest.fn(async (callback: any) => callback(tx)) } as any;
    const posting = {
      post: jest.fn(async (_input: any) => {
        events.push('post-entry');
        return { entry: { id: 'entry-1', number: 1 } };
      }),
    } as any;
    const accounts = { resolve: jest.fn(async () => { events.push('resolve-accounts'); return { PROFIT_LOSS: 'pl', RETAINED_EARNINGS: 're' }; }) } as any;
    const audit = { record: jest.fn().mockResolvedValue(undefined) } as any;
    return { service: new YearEndService(prisma, posting, accounts, audit), tx, events, posting };
  }

  it('locks and re-checks the period before reading balances or posting closing entries', async () => {
    const { service, events, tx, posting } = setup();
    await service.close('period-1', { id: 'user-1' } as any);
    const lockIndex = events.indexOf('lock-period');
    expect(lockIndex).toBeGreaterThan(-1);
    expect(events.indexOf('read-accounts')).toBeGreaterThan(lockIndex);
    expect(events.indexOf('read-balances')).toBeGreaterThan(lockIndex);
    expect(events.indexOf('post-entry')).toBeGreaterThan(events.indexOf('read-balances'));
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(posting.post).toHaveBeenCalledTimes(2);
  });

  it('does not read balances when the fiscal period row cannot be locked', async () => {
    const { service, tx, events } = setup();
    tx.$queryRaw.mockResolvedValueOnce([]);
    await expect(service.close('period-1', { id: 'user-1' } as any)).rejects.toThrow('Fiscal period not found');
    expect(events).not.toContain('read-accounts');
    expect(events).not.toContain('read-balances');
  });
});
