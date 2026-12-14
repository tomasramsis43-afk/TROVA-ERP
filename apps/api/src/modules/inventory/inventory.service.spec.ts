import { Prisma } from '@prisma/client';
import { InventoryService } from './inventory.service';

describe('InventoryService low-stock tenant isolation', () => {
  it('applies the tenant predicate to both stock balances and joined products in raw SQL', async () => {
    const queryRaw = jest.fn().mockResolvedValue([]);
    const prisma = {
      representative: { findUnique: jest.fn() },
      tenantId: jest.fn().mockResolvedValue('tenant-a'),
      branchId: jest.fn().mockReturnValue('branch-a'),
      $queryRaw: queryRaw,
      stockBalance: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const service = new InventoryService(
      prisma as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );
    const user = { id: 'user-a', roles: [], permissions: [] } as any;

    await service.balances({ page: 1, pageSize: 10, skip: 0 } as any, { lowOnly: true, productId: 'product-a' }, user);

    expect(queryRaw).toHaveBeenCalledTimes(1);
    const call = queryRaw.mock.calls[0];
    // Tenant/branch predicates are nested Prisma.sql fragments; re-render the call to see the full SQL and values.
    const rendered = Prisma.sql(call[0], ...call.slice(1));
    const query = { sql: rendered.sql, values: rendered.values };
    const sql = query.sql;
    expect(sql).toContain('b."organizationId"');
    expect(sql).toContain('p."organizationId"');
    expect(sql).toContain('b."productId"');
    expect(query.values).toContain('tenant-a');
    expect(query.values).toContain('product-a');
    expect(query.values).toContain('branch-a');
  });
});
