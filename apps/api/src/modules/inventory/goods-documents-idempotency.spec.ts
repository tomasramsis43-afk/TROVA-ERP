import { Prisma } from '@prisma/client';
import { GoodsDocumentsService } from './goods-documents.service';

describe('goods document idempotency races', () => {
  const uniqueConflict = () =>
    new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
      code: 'P2002',
      clientVersion: 'test',
    });

  function build(model: 'goodsReceipt' | 'goodsIssue', existing: any) {
    const findUnique = jest.fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(existing);
    const prisma = {
      [model]: { findUnique },
      $transaction: jest.fn().mockRejectedValue(uniqueConflict()),
    };
    const audit = { record: jest.fn() };
    const service = new GoodsDocumentsService(
      prisma as any, {} as any, {} as any, {} as any, {} as any, audit as any,
    );
    return { service, prisma, audit, findUnique };
  }

  it('returns the winning receipt when a concurrent request wins the unique key', async () => {
    const existing = { id: 'receipt-1', number: 10, lines: [] };
    const { service, audit, findUnique } = build('goodsReceipt', existing);

    const result = await service.createReceipt({
      idempotencyKey: 'retry-1',
      date: '2026-12-02',
      source: 'ADJUSTMENT',
      warehouseId: 'warehouse-1',
      lines: [],
    } as any, 'user-1');

    expect(result).toEqual({ document: existing, created: false });
    expect(findUnique).toHaveBeenCalledTimes(2);
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('returns the winning issue when a concurrent request wins the unique key', async () => {
    const existing = { id: 'issue-1', number: 11, lines: [] };
    const { service, audit, findUnique } = build('goodsIssue', existing);

    const result = await service.createIssue({
      idempotencyKey: 'retry-2',
      date: '2026-12-02',
      source: 'ADJUSTMENT',
      warehouseId: 'warehouse-1',
      lines: [],
    } as any, 'user-1');

    expect(result).toEqual({ document: existing, created: false });
    expect(findUnique).toHaveBeenCalledTimes(2);
    expect(audit.record).not.toHaveBeenCalled();
  });
});
