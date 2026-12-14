import { AdminService } from './admin.service';

describe('AdminService fiscal-period concurrency', () => {
  function setup(status: 'OPEN' | 'CLOSED' = 'OPEN', standingYearEnd = 0) {
    const events: string[] = [];
    const tx = {
      $queryRaw: jest.fn(async () => { events.push('lock'); return [{ id: 'p1' }]; }),
      fiscalPeriod: {
        count: jest.fn(async () => { events.push('overlap-check'); return 0; }),
        create: jest.fn(async ({ data }: any) => { events.push('create'); return { id: 'p1', ...data }; }),
        findUnique: jest.fn(async () => { events.push('read-period'); return { id: 'p1', organizationId: 'org1', status }; }),
        updateMany: jest.fn(async ({ data }: any) => { events.push(data.status === 'OPEN' ? 'reopen-period' : 'close-period'); return { count: 1 }; }),
        findUniqueOrThrow: jest.fn(async () => ({ id: 'p1', status: 'OPEN' })),
      },
      journalEntry: {
        count: jest.fn(async ({ where }: any) => { events.push(where?.source ? 'year-end-check' : 'draft-check'); return where?.source ? standingYearEnd : 0; }),
      },
    };
    const prisma = {
      tenantId: jest.fn().mockResolvedValue('org1'),
      $transaction: jest.fn(async (callback: any) => callback(tx)),
    } as any;
    const audit = { record: jest.fn().mockResolvedValue(undefined) } as any;
    const cache = { invalidate: jest.fn() } as any;
    return { service: new AdminService(prisma, audit, cache), tx, events };
  }

  it('locks the organization before checking for overlapping periods', async () => {
    const { service, events, tx } = setup();
    await service.createPeriod(
      { name: 'FY 2027', startDate: '2027-01-01', endDate: '2027-12-31' },
      'user1',
    );
    expect(events).toEqual(['lock', 'overlap-check', 'create']);
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
  });

  it('locks and re-reads the period before checking drafts and closing it', async () => {
    const { service, events, tx } = setup();
    await service.closePeriod('p1', 'user1');
    expect(events).toEqual(['read-period', 'lock', 'read-period', 'draft-check', 'close-period']);
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(tx.journalEntry.count).toHaveBeenCalledTimes(1);
  });

  it('locks and re-reads a closed period before checking year-end entries and reopening', async () => {
    const { service, events, tx } = setup('CLOSED');
    await service.reopenPeriod('p1', 'Approved accounting correction', 'user1');
    expect(events).toEqual(['read-period', 'lock', 'read-period', 'year-end-check', 'reopen-period']);
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(tx.journalEntry.count).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ source: expect.any(String), sourceId: 'p1' }),
    }));
  });

  it('refuses to reopen while an unreversed year-end closing entry remains', async () => {
    const { service, events, tx } = setup('CLOSED', 1);
    await expect(service.reopenPeriod('p1', 'Approved accounting correction', 'user1'))
      .rejects.toThrow('Reverse the year-end closing entries of this period before reopening it');
    expect(events).toEqual(['read-period', 'lock', 'read-period', 'year-end-check']);
    expect(tx.fiscalPeriod.updateMany).not.toHaveBeenCalled();
  });
});
