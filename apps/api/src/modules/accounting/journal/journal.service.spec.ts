import { JournalService } from './journal.service';

describe('JournalService.postDraft concurrency', () => {
  function setup(lockedEntryStatus: 'DRAFT' | 'POSTED' = 'DRAFT') {
    const events: string[] = [];
    const entry = {
      id: 'entry-1',
      organizationId: 'org-1',
      status: lockedEntryStatus,
      entryDate: new Date('2026-01-15T00:00:00.000Z'),
      createdById: 'creator-1',
      lines: [
        { accountId: 'cash', debit: { toString: () => '100.00' }, credit: { toString: () => '0.00' } },
        { accountId: 'sales', debit: { toString: () => '0.00' }, credit: { toString: () => '100.00' } },
      ],
    };
    const tx = {
      $queryRaw: jest.fn(async (query: TemplateStringsArray) => { events.push(query[0].includes('"Account"') ? 'lock-accounts' : 'lock-entry'); return query[0].includes('"Account"') ? [{ id: 'cash' }, { id: 'sales' }] : [{ id: entry.id }]; }),
      account: { findMany: jest.fn(async () => { events.push('read-accounts'); return [
        { id: 'cash', organizationId: 'org-1', code: '1000', isActive: true, isPostable: true },
        { id: 'sales', organizationId: 'org-1', code: '4000', isActive: true, isPostable: true },
      ]; }) },
      journalEntry: {
        findUnique: jest.fn(async () => { events.push('read-locked-entry'); return entry; }),
        update: jest.fn(async () => { events.push('post-entry'); return { ...entry, status: 'POSTED' }; }),
      },
    };
    const prisma = {
      journalEntry: { findUnique: jest.fn(async () => entry) },
      $transaction: jest.fn(async (callback: any) => callback(tx)),
    } as any;
    const posting = { assertPeriodOpen: jest.fn(async () => { events.push('check-period'); return 'period-1'; }) } as any;
    const audit = { record: jest.fn().mockResolvedValue(undefined) } as any;
    const policy = { journalThreshold: jest.fn().mockResolvedValue('1000000') } as any;
    return { service: new JournalService(prisma, posting, audit, policy), prisma, tx, events, posting, audit };
  }

  it('locks and re-reads the draft before validating and posting it', async () => {
    const { service, tx, events, posting, audit } = setup();
    await service.postDraft('entry-1', 'approver-1');
    expect(events).toEqual(['lock-entry', 'read-locked-entry', 'check-period', 'read-accounts', 'lock-accounts', 'read-accounts', 'post-entry']);
    expect(tx.$queryRaw).toHaveBeenCalledTimes(2);
    expect(posting.assertPeriodOpen).toHaveBeenCalledTimes(1);
    expect(audit.record).toHaveBeenCalledTimes(1);
  });

  it('does not post or audit when another approver already posted the draft', async () => {
    const { service, tx, events, audit } = setup('POSTED');
    await expect(service.postDraft('entry-1', 'approver-2')).rejects.toThrow('Only draft entries can be posted');
    expect(events).toEqual(['lock-entry', 'read-locked-entry']);
    expect(tx.journalEntry.update).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });
});


describe('JournalService.reverse fixed-asset disposal', () => {
  it('reverses the disposal journal and reopens the asset atomically', async () => {
    const events: string[] = [];
    const entry = {
      id: 'disposal-journal',
      number: 77,
      organizationId: 'org-1',
      source: 'FIXED_ASSET_DISPOSAL',
      sourceId: 'asset-1',
      status: 'POSTED',
      entryDate: new Date('2026-06-30T00:00:00.000Z'),
      reversal: null,
      lines: [
        { accountId: 'accum', debit: { toString: () => '300.00' }, credit: { toString: () => '0.00' }, description: null, partyType: null, partyId: null },
        { accountId: 'asset', debit: { toString: () => '0.00' }, credit: { toString: () => '1200.00' }, description: null, partyType: null, partyId: null },
        { accountId: 'loss', debit: { toString: () => '900.00' }, credit: { toString: () => '0.00' }, description: null, partyType: null, partyId: null },
      ],
    };
    const asset = { id: 'asset-1', organizationId: 'org-1', status: 'DISPOSED', disposalEntryId: entry.id };
    const tx = {
      $queryRaw: jest.fn(async () => { events.push('lock-row'); return [{ id: 'locked' }]; }),
      journalEntry: { findUnique: jest.fn(async () => { events.push('read-journal'); return entry; }) },
      fixedAsset: {
        findUnique: jest.fn(async ({ where }: any) => {
          events.push(where.disposalEntryId ? 'find-asset-by-journal' : 'read-asset');
          return asset;
        }),
        update: jest.fn(async ({ data }: any) => { events.push('reopen-asset'); return { ...asset, ...data }; }),
      },
    };
    const prisma = {
      journalEntry: { findUnique: jest.fn().mockResolvedValue(entry) },
      $transaction: jest.fn(async (cb: any) => cb(tx)),
    } as any;
    const posting = { post: jest.fn(async () => { events.push('post-reversal'); return { entry: { id: 'reversal-1' }, created: true }; }) } as any;
    const audit = { record: jest.fn().mockResolvedValue(undefined) } as any;
    const policy = { journalThreshold: jest.fn().mockResolvedValue('1000000') } as any;
    const service = new JournalService(prisma, posting, audit, policy);

    const result = await service.reverse(entry.id, { reason: 'asset disposal correction' } as any, 'approver-1');
    expect(result.id).toBe('reversal-1');
    expect(events).toEqual([
      'lock-row', 'read-journal', 'find-asset-by-journal', 'lock-row', 'read-asset', 'post-reversal', 'reopen-asset',
    ]);
    expect(tx.fixedAsset.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'asset-1' },
      data: expect.objectContaining({ status: 'ACTIVE', disposalDate: null, disposalEntryId: null }),
    }));
    expect(posting.post).toHaveBeenCalledWith(expect.objectContaining({
      reversesId: entry.id,
      idempotencyKey: `reversal:${entry.id}`,
    }), tx);
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({
      action: 'REVERSE',
      entity: 'JournalEntry',
      entityId: entry.id,
      newData: expect.objectContaining({ assetReopened: true }),
    }));
  });
});
