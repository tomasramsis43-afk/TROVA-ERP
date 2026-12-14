import { dec } from '@erp/accounting-engine';
import { Prisma } from '@prisma/client';
import { StockService } from './stock.service';

describe('StockService tenant-safe stock aggregates', () => {
  const makeTx = () => ({
    $queryRaw: jest.fn().mockResolvedValue([{ total: '10' }]),
    product: { update: jest.fn().mockResolvedValue({}) },
  });

  function expectOrganizationScopedQuery(query: any) {
    const sql = Array.isArray(query) ? query.join('') : String(query.sql);
    expect(sql).toContain('JOIN "Product" p');
    expect(sql).toContain('COALESCE(b."organizationId", default_org_id())');
    expect(sql).toContain('COALESCE(p."organizationId", default_org_id())');
  }

  it('limits total on-hand quantity to the owning product organization', async () => {
    const tx = makeTx();
    const service = new StockService();

    const result = await (service as any).totalOnHand(tx, 'product-a');

    expect(result.toString()).toBe('10');
    expectOrganizationScopedQuery(tx.$queryRaw.mock.calls[0][0]);
  });



  it('locks only products owned by the requested warehouse organizations', async () => {
    const queryRaw = jest.fn()
      .mockResolvedValueOnce([{ id: 'warehouse-a', organizationId: 'tenant-a' }])
      .mockResolvedValue([]);
    const tx = { $queryRaw: queryRaw, $executeRaw: jest.fn().mockResolvedValue(1) };
    const service = new StockService();

    await service.lockBalances(tx as any, [{ warehouseId: 'warehouse-a', productId: 'product-a' }]);

    const productLockQuery = queryRaw.mock.calls
      .map((call: any[]) => { const rendered = Prisma.sql(call[0], ...call.slice(1)); return { sql: rendered.sql, values: rendered.values }; })
       .find((query: any) => String(query.sql).includes('FROM "Product" p')) as { sql: string; values: any[] } | undefined;
    expect(productLockQuery).toBeDefined();
    if (!productLockQuery) throw new Error('Expected product row-lock query');
    const sql = productLockQuery.sql;
    expect(sql).toContain('FROM "Warehouse" w');
    expect(sql).toContain('COALESCE(w."organizationId", default_org_id())');
    expect(sql).toContain('COALESCE(p."organizationId", default_org_id())');
    // Ownership is enforced inside the SQL (warehouse org = product org), not by a tenant parameter: the lock
    // must be limited to the requested products and warehouses, and the balance insert must carry the
    // warehouse's organization.
    expect(productLockQuery.values).toEqual(expect.arrayContaining(['product-a', 'warehouse-a']));
    const insertCall = tx.$executeRaw.mock.calls[0];
    expect(Prisma.sql(insertCall[0], ...insertCall.slice(1)).values).toContain('tenant-a');
  });

  it('does not lock or read a product outside the warehouse organization', async () => {
    const queryRaw = jest.fn().mockResolvedValue([]);
    const tx = {
      warehouse: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'warehouse-a',
          isActive: true,
          organizationId: 'tenant-a',
          branchId: 'branch-a',
        }),
      },
      $queryRaw: queryRaw,
    };
    const service = new StockService();

    await expect(
      service.apply(tx as any, {
        type: 'PURCHASE_IN',
        direction: 'IN',
        warehouseId: 'warehouse-a',
        productId: 'product-from-other-tenant',
        quantity: dec('1'),
        movementDate: new Date('2026-12-02T00:00:00.000Z'),
        source: 'TEST',
      }),
    ).rejects.toThrow('Product not found');

    const call = queryRaw.mock.calls[0];
    const query = { sql: Array.isArray(call[0]) ? call[0].join('') : String(call[0]), values: call.slice(1) };
    const sql = query.sql;
    expect(sql).toContain('COALESCE("organizationId", default_org_id())');
    expect(query.values).toContain('tenant-a');
  });

  it('limits weighted-average cost inputs to the owning product organization', async () => {
    const tx = makeTx();
    const service = new StockService();

    await (service as any).updateAverageCost(tx, 'product-a', dec('10'), dec('2'), dec('12'));

    expectOrganizationScopedQuery(tx.$queryRaw.mock.calls[0][0]);
    expect(tx.product.update).toHaveBeenCalledTimes(1);
  });
});
