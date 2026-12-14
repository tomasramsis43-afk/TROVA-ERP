import { BadRequestException } from '@nestjs/common';
import { SalesService } from './sales.service';

describe('sales return serialization', () => {
  const original = {
    id: 'sale-1',
    kind: 'SALE',
    status: 'POSTED',
    customerId: 'customer-1',
    lines: [],
  };

  function build(secondRead = original) {
    const findUnique = jest.fn()
      .mockResolvedValueOnce(original)
      .mockResolvedValueOnce(secondRead);
    const queryRaw = jest.fn().mockResolvedValue([{ id: 'sale-1' }]);
    const service = new SalesService(
      {} as any, {} as any, {} as any, {} as any, {} as any,
      {} as any, {} as any, {} as any, {} as any, {} as any,
    );
    return { service, tx: { salesInvoice: { findUnique }, $queryRaw: queryRaw }, findUnique, queryRaw };
  }

  it('locks and re-reads the original sale before calculating returned quantities', async () => {
    const { service, tx, findUnique, queryRaw } = build();

    await expect(service['loadOriginal'](tx as any, {
      originalInvoiceId: 'sale-1',
      customerId: 'customer-1',
    } as any)).resolves.toMatchObject({ id: 'sale-1', lines: [] });

    expect(queryRaw).toHaveBeenCalledTimes(1);
    expect(String(queryRaw.mock.calls[0][0].join(''))).toContain('FOR UPDATE');
    expect(queryRaw.mock.invocationCallOrder[0]).toBeGreaterThan(findUnique.mock.invocationCallOrder[0]);
    expect(queryRaw.mock.invocationCallOrder[0]).toBeLessThan(findUnique.mock.invocationCallOrder[1]);
    expect(findUnique).toHaveBeenCalledTimes(2);
  });

  it('rejects a sale that was cancelled while the return waited for its row lock', async () => {
    const { service, tx } = build({ ...original, status: 'CANCELLED' });

    await expect(service['loadOriginal'](tx as any, {
      originalInvoiceId: 'sale-1',
    } as any)).rejects.toBeInstanceOf(BadRequestException);
  });
});
