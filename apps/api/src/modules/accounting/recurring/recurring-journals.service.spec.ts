import { RecurringJournalsService } from './recurring-journals.service';

describe('RecurringJournalsService.nextDate', () => {
  const service = new RecurringJournalsService({} as any, {} as any, {} as any);
  const nextDate = (date: string, frequency: string, dayOfMonth: number | null, dayOfWeek: number | null) =>
    (service as any).nextDate(new Date(`${date}T00:00:00.000Z`), frequency, dayOfMonth, dayOfWeek) as Date;

  it('clamps a monthly run on the 31st to the last day of February instead of overflowing into March', () => {
    expect(nextDate('2025-01-31', 'MONTHLY', 31, null).toISOString()).toBe('2025-02-28T00:00:00.000Z');
  });

  it('uses the leap day when the next February has 29 days', () => {
    expect(nextDate('2024-01-31', 'MONTHLY', 31, null).toISOString()).toBe('2024-02-29T00:00:00.000Z');
  });

  it('schedules the next weekly occurrence, including when the target weekday is today', () => {
    expect(nextDate('2026-06-03', 'WEEKLY', null, 3).toISOString()).toBe('2026-06-10T00:00:00.000Z');
  });

  it('uses UTC calendar dates for daily recurrence', () => {
    expect(nextDate('2026-12-31', 'DAILY', null, null).toISOString()).toBe('2027-01-01T00:00:00.000Z');
  });
});


describe('RecurringJournalsService.run concurrency', () => {
  it('locks and re-reads the template before posting and advancing its schedule', async () => {
    const events: string[] = [];
    const nextRunDate = new Date('2026-05-31T00:00:00.000Z');
    const template = {
      id: 'template-1',
      organizationId: 'org-1',
      isActive: true,
      description: 'Monthly rent',
      frequency: 'MONTHLY',
      dayOfMonth: 31,
      dayOfWeek: null,
      nextRunDate,
      lines: [{ accountId: 'rent', debit: { toString: () => '100.00' }, credit: { toString: () => '0.00' } },
        { accountId: 'payable', debit: { toString: () => '0.00' }, credit: { toString: () => '100.00' } }],
    };
    const tx = {
      recurringJournal: {
        findUnique: jest.fn(async () => { events.push('read-template'); return template; }),
        update: jest.fn(async ({ data }: any) => { events.push('advance-template'); return { ...template, ...data }; }),
      },
      $queryRaw: jest.fn(async () => { events.push('lock-template'); return [{ id: template.id }]; }),
    };
    const prisma = { $transaction: jest.fn(async (cb: any) => cb(tx)) } as any;
    const posting = { post: jest.fn(async () => { events.push('post-entry'); return { entry: { id: 'journal-1' }, created: true }; }) } as any;
    const audit = { record: jest.fn().mockResolvedValue(undefined) } as any;
    const service = new RecurringJournalsService(prisma, posting, audit);

    const result = await service.run(template.id, undefined, 'user-1');
    expect(result.id).toBe('journal-1');
    expect(events).toEqual(['read-template', 'lock-template', 'read-template', 'post-entry', 'advance-template']);
    expect(tx.recurringJournal.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: template.id },
      data: expect.objectContaining({ nextRunDate: new Date('2026-06-30T00:00:00.000Z') }),
    }));
  });

  it('does not rewind nextRunDate when an older date is run manually', async () => {
    const nextRunDate = new Date('2026-06-15T00:00:00.000Z');
    const template = {
      id: 'template-2', organizationId: 'org-1', isActive: true, description: 'Monthly rent',
      frequency: 'MONTHLY', dayOfMonth: 15, dayOfWeek: null, nextRunDate,
      lines: [{ accountId: 'rent', debit: { toString: () => '100.00' }, credit: { toString: () => '0.00' } },
        { accountId: 'payable', debit: { toString: () => '0.00' }, credit: { toString: () => '100.00' } }],
    };
    const tx = {
      recurringJournal: {
        findUnique: jest.fn().mockResolvedValue(template),
        update: jest.fn(),
      },
      $queryRaw: jest.fn().mockResolvedValue([{ id: template.id }]),
    };
    const prisma = { $transaction: jest.fn(async (cb: any) => cb(tx)) } as any;
    const posting = { post: jest.fn().mockResolvedValue({ entry: { id: 'journal-2' }, created: true }) } as any;
    const service = new RecurringJournalsService(prisma, posting, { record: jest.fn() } as any);

    await service.run(template.id, '2026-05-01', 'user-1');
    expect(tx.recurringJournal.update).not.toHaveBeenCalled();
  });
});
