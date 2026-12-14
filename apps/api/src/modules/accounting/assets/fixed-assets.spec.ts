import { FixedAssetsService } from './fixed-assets.service';

describe('FixedAssetsService.create', () => {
  it('reads the new asset inside the transaction so creation does not fail with 404', async () => {
    const asset = { id: 'a1', code: 'ASSET-1', cost: { toString: () => '100.00' } };
    const tx = {
      fixedAsset: {
        create: jest.fn().mockResolvedValue(asset),
        findUnique: jest.fn().mockResolvedValue(asset),
        update: jest.fn().mockResolvedValue(asset),
      },
    };
    const prisma = {
      // The outer client deliberately cannot see the uncommitted row.
      fixedAsset: { findUnique: jest.fn().mockResolvedValue(null) },
      $transaction: jest.fn(async (cb: any) => cb(tx)),
    } as any;
    const accounts = { resolve: jest.fn().mockResolvedValue({ FIXED_ASSETS: 'fa', DEPRECIATION_EXPENSE: 'de', ACCUMULATED_DEPRECIATION: 'ad' }) } as any;
    const svc = new FixedAssetsService(prisma, {} as any, accounts, { record: jest.fn() } as any);

    await expect(
      svc.create({ code: 'ASSET-1', nameAr: 'أصل', purchaseDate: '2026-01-01', cost: '100.00', usefulLifeMonths: 12, idempotencyKey: 'asset-create-1' } as any, 'user-1'),
    ).resolves.toEqual(asset);
    expect(tx.fixedAsset.findUnique).toHaveBeenCalled();
  });
});


describe('FixedAssetsService depreciation/disposal concurrency', () => {
  it('locks and re-reads the asset before calculating a depreciation period', async () => {
    const events: string[] = [];
    const asset = {
      id: 'a1',
      organizationId: 'org1',
      status: 'ACTIVE',
      purchaseDate: new Date('2025-01-01T00:00:00.000Z'),
      cost: { toString: () => '1200.00' },
      salvageValue: { toString: () => '0.00' },
      accumulatedDepreciation: { toString: () => '0.00' },
      usefulLifeMonths: 12,
      depreciationExpenseAccountId: 'de',
      accumulatedDepreciationAccountId: 'ad',
    };
    const tx = {
      fixedAsset: {
        findUnique: jest.fn(async () => { events.push('read-asset'); return asset; }),
        update: jest.fn(async () => { events.push('update-asset'); return asset; }),
      },
      assetDepreciation: {
        findUnique: jest.fn(async () => { events.push('check-period'); return null; }),
        create: jest.fn(async () => { events.push('create-depreciation'); return { id: 'd1' }; }),
      },
      $queryRaw: jest.fn(async () => { events.push('lock-asset'); return [{ id: 'a1' }]; }),
    };
    const prisma = { $transaction: jest.fn(async (cb: any) => cb(tx)) } as any;
    const posting = { post: jest.fn(async () => ({ entry: { id: 'j1' } })) } as any;
    const svc = new FixedAssetsService(prisma, posting, {} as any, { record: jest.fn() } as any);

    await svc.depreciate('a1', { period: '2026-01' } as any, 'user1');
    expect(events).toEqual(['read-asset', 'lock-asset', 'read-asset', 'check-period', 'create-depreciation', 'update-asset']);
    expect(posting.post).toHaveBeenCalledTimes(1);
  });

  it('rejects depreciation periods before the asset purchase date', async () => {
    const asset = {
      id: 'a2',
      organizationId: 'org1',
      status: 'ACTIVE',
      purchaseDate: new Date('2026-02-10T00:00:00.000Z'),
      cost: { toString: () => '1200.00' },
      salvageValue: { toString: () => '0.00' },
      accumulatedDepreciation: { toString: () => '0.00' },
      usefulLifeMonths: 12,
      depreciationExpenseAccountId: 'de',
      accumulatedDepreciationAccountId: 'ad',
    };
    const tx = {
      fixedAsset: { findUnique: jest.fn().mockResolvedValue(asset) },
      $queryRaw: jest.fn().mockResolvedValue([{ id: asset.id }]),
    };
    const prisma = { $transaction: jest.fn(async (cb: any) => cb(tx)) } as any;
    const posting = { post: jest.fn() } as any;
    const svc = new FixedAssetsService(prisma, posting, {} as any, { record: jest.fn() } as any);

    await expect(svc.depreciate('a2', { period: '2026-01' } as any, 'user1'))
      .rejects.toThrow('Depreciation period cannot precede the purchase date');
    expect(posting.post).not.toHaveBeenCalled();
  });

  it('uses the same asset row lock before disposing an asset', async () => {
    const events: string[] = [];
    const asset = { id: 'a1', code: 'FA-1', organizationId: 'org1', status: 'ACTIVE', purchaseDate: new Date('2025-01-01T00:00:00.000Z'), cost: { toString: () => '100.00' }, salvageValue: { toString: () => '0.00' }, accumulatedDepreciation: { toString: () => '20.00' }, assetAccountId: 'asset-account', accumulatedDepreciationAccountId: 'accum-account' };
    const tx = {
      fixedAsset: {
        findUnique: jest.fn(async () => { events.push('read-asset'); return asset; }),
        update: jest.fn(async () => { events.push('dispose-asset'); return { ...asset, status: 'DISPOSED' }; }),
      },
      assetDepreciation: { findFirst: jest.fn(async () => { events.push('read-depreciation'); return null; }) },
      account: { findUnique: jest.fn(async ({ where }: any) => where.id === 'gain-account' ? { type: 'REVENUE', isActive: true, isPostable: true } : { type: 'EXPENSE', isActive: true, isPostable: true }) },
      $queryRaw: jest.fn(async () => { events.push('lock-asset'); return [{ id: 'a1' }]; }),
    };
    const prisma = { $transaction: jest.fn(async (cb: any) => cb(tx)) } as any;
    const posting = { post: jest.fn(async () => { events.push('post-disposal'); return { entry: { id: 'j1' }, created: true }; }) } as any;
    const svc = new FixedAssetsService(prisma, posting, {} as any, { record: jest.fn() } as any);

    await svc.dispose('a1', { disposalDate: '2026-01-31', disposalType: 'SCRAP', idempotencyKey: 'scrap-request-001', proceeds: '0.00', gainAccountId: 'gain-account', lossAccountId: 'loss-account' } as any, 'user1');
    expect(events).toEqual(['read-asset', 'lock-asset', 'read-asset', 'read-depreciation', 'post-disposal', 'dispose-asset']);
  });
});


describe('FixedAssetsService.dispose accounting', () => {
  const makeService = (proceeds: string, disposalType: 'SALE' | 'SCRAP') => {
    const asset = {
      id: 'asset-1',
      code: 'FA-001',
      organizationId: 'org-1',
      status: 'ACTIVE',
      purchaseDate: new Date('2025-01-01T00:00:00.000Z'),
      cost: { toString: () => '1200.00' },
      salvageValue: { toString: () => '0.00' },
      accumulatedDepreciation: { toString: () => '300.00' },
      assetAccountId: 'asset-account',
      accumulatedDepreciationAccountId: 'accum-account',
    };
    const tx = {
      fixedAsset: {
        findUnique: jest.fn().mockResolvedValue(asset),
        update: jest.fn().mockImplementation(({ data }: any) => Promise.resolve({ ...asset, ...data })),
      },
      assetDepreciation: { findFirst: jest.fn().mockResolvedValue(null) },
      financialAccount: { findUnique: jest.fn().mockResolvedValue({ glAccountId: 'bank-account', isActive: true }) },
      account: { findUnique: jest.fn(async ({ where }: any) => where.id === 'gain-account' ? { type: 'REVENUE', isActive: true, isPostable: true } : { type: 'EXPENSE', isActive: true, isPostable: true }) },
      $queryRaw: jest.fn().mockResolvedValue([{ id: asset.id }]),
    };
    const prisma = { $transaction: jest.fn(async (cb: any) => cb(tx)) } as any;
    const posting = { post: jest.fn().mockResolvedValue({ entry: { id: 'disposal-journal' }, created: true }) } as any;
    const audit = { record: jest.fn().mockResolvedValue(undefined) } as any;
    const svc = new FixedAssetsService(prisma, posting, {} as any, audit);
    const dto: any = {
      disposalDate: '2026-06-30',
      disposalType,
      idempotencyKey: 'disposal-request-001',
      proceeds,
      gainAccountId: 'gain-account',
      lossAccountId: 'loss-account',
      ...(disposalType === 'SALE' ? { financialAccountId: 'financial-account' } : {}),
    };
    return { svc, tx, posting, audit, dto };
  };

  it('posts a sale with cash received and a gain over carrying amount', async () => {
    const { svc, posting, dto } = makeService('1000.00', 'SALE');
    const result = await svc.dispose('asset-1', dto, 'user-1');
    expect(posting.post).toHaveBeenCalledTimes(1);
    const input = posting.post.mock.calls[0][0];
    expect(input.source).toBe('FIXED_ASSET_DISPOSAL');
    expect(input.lines.map((line: any) => [line.accountId, line.debit.toFixed(2), line.credit.toFixed(2)])).toEqual([
      ['accum-account', '300.00', '0.00'],
      ['bank-account', '1000.00', '0.00'],
      ['asset-account', '0.00', '1200.00'],
      ['gain-account', '0.00', '100.00'],
    ]);
    expect(result.status).toBe('DISPOSED');
    expect(result.disposalEntryId).toBe('disposal-journal');
  });

  it('posts a scrap as a loss equal to the remaining carrying amount', async () => {
    const { svc, posting, dto } = makeService('0.00', 'SCRAP');
    await svc.dispose('asset-1', dto, 'user-1');
    const input = posting.post.mock.calls[0][0];
    expect(input.lines.map((line: any) => [line.accountId, line.debit.toFixed(2), line.credit.toFixed(2)])).toEqual([
      ['accum-account', '300.00', '0.00'],
      ['loss-account', '900.00', '0.00'],
      ['asset-account', '0.00', '1200.00'],
    ]);
  });

  it('rejects a sale without a receiving cash/bank account before opening a transaction', async () => {
    const { svc, dto } = makeService('1000.00', 'SALE');
    delete dto.financialAccountId;
    await expect(svc.dispose('asset-1', dto, 'user-1')).rejects.toThrow('A sale requires positive proceeds and a receiving cash/bank account');
  });
});


  it('returns the existing disposal on an identical retry without posting or auditing twice', async () => {
    const asset = {
      id: 'asset-1',
      status: 'DISPOSED',
      disposalEntryId: 'disposal-journal',
      disposalType: 'SCRAP',
      disposalDate: new Date('2026-06-30T00:00:00.000Z'),
      disposalProceeds: { toString: () => '0.00' },
      cost: { toString: () => '1200.00' },
      salvageValue: { toString: () => '0.00' },
      accumulatedDepreciation: { toString: () => '300.00' },
    };
    const tx = {
      fixedAsset: { findUnique: jest.fn().mockResolvedValue(asset) },
      $queryRaw: jest.fn().mockResolvedValue([{ id: asset.id }]),
    };
    const prisma = { $transaction: jest.fn(async (cb: any) => cb(tx)) } as any;
    const posting = { post: jest.fn() } as any;
    const audit = { record: jest.fn() } as any;
    const svc = new FixedAssetsService(prisma, posting, {} as any, audit);

    const result = await svc.dispose('asset-1', {
      disposalDate: '2026-06-30',
      disposalType: 'SCRAP',
      idempotencyKey: 'disposal-request-002',
      proceeds: '0.00',
      lossAccountId: 'loss-account',
    } as any, 'user-1');

    expect(result).toBe(asset);
    expect(posting.post).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });


describe('FixedAssetsService disposal key replay protection', () => {
  it('does not re-dispose an active asset with a key from an already-reversed disposal', async () => {
    const asset = {
      id: 'asset-1',
      code: 'FA-001',
      organizationId: 'org-1',
      status: 'ACTIVE',
      purchaseDate: new Date('2025-01-01T00:00:00.000Z'),
      cost: { toString: () => '1200.00' },
      salvageValue: { toString: () => '0.00' },
      accumulatedDepreciation: { toString: () => '300.00' },
      assetAccountId: 'asset-account',
      accumulatedDepreciationAccountId: 'accum-account',
    };
    const tx = {
      fixedAsset: {
        findUnique: jest.fn().mockResolvedValue(asset),
        update: jest.fn(),
      },
      assetDepreciation: { findFirst: jest.fn().mockResolvedValue(null) },
      account: { findUnique: jest.fn().mockResolvedValue({ type: 'EXPENSE', isActive: true, isPostable: true }) },
      $queryRaw: jest.fn().mockResolvedValue([{ id: asset.id }]),
    };
    const prisma = { $transaction: jest.fn(async (cb: any) => cb(tx)) } as any;
    const posting = { post: jest.fn().mockResolvedValue({ entry: { id: 'old-disposal-journal' }, created: false }) } as any;
    const audit = { record: jest.fn() } as any;
    const svc = new FixedAssetsService(prisma, posting, {} as any, audit);

    await expect(svc.dispose('asset-1', {
      disposalDate: '2026-06-30',
      disposalType: 'SCRAP',
      idempotencyKey: 'old-request-key',
      proceeds: '0.00',
      lossAccountId: 'loss-account',
    } as any, 'user-1')).rejects.toThrow('This disposal request key was already used');

    expect(tx.fixedAsset.update).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });
});
