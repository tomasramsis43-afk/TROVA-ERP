import { PurchaseOrdersService } from '../purchases/purchase-orders.service';
import { SalesOrdersService } from '../sales/sales-orders.service';

describe('tenant and branch scoped order row locks', () => {
  it('locks only a purchase order whose warehouse belongs to the current tenant and branch', async () => {
    const queryRaw = jest.fn().mockResolvedValue([{ id: 'po-1' }]);
    const prisma = {
      tenantId: jest.fn().mockResolvedValue('org-1'),
      branchId: jest.fn().mockReturnValue('branch-1'),
    };
    const service = new PurchaseOrdersService(prisma as any, {} as any, {} as any);

    await expect(service.lock({ $queryRaw: queryRaw } as any, 'po-1')).resolves.toBeUndefined();

    const [sql, ...values] = queryRaw.mock.calls[0];
    const statement = (sql as TemplateStringsArray).join('?');
    expect(statement).toContain('JOIN "Warehouse"');
    expect(statement).toContain('o."organizationId"');
    expect(statement).toContain('w."organizationId"');
    expect(statement).toContain('w."branchId"');
    expect(statement).toContain('FOR UPDATE OF o');
    expect(values).toEqual(expect.arrayContaining(['po-1', 'org-1', 'branch-1']));
  });

  it('does not acquire a lock for an out-of-scope purchase order and leaves validation to the caller', async () => {
    const queryRaw = jest.fn().mockResolvedValue([]);
    const prisma = {
      tenantId: jest.fn().mockResolvedValue('org-1'),
      branchId: jest.fn().mockReturnValue('branch-2'),
    };
    const service = new PurchaseOrdersService(prisma as any, {} as any, {} as any);

    await expect(service.lock({ $queryRaw: queryRaw } as any, 'po-1')).resolves.toBeUndefined();
    expect(queryRaw).toHaveBeenCalledTimes(1);
  });

  it('locks only a sales order whose warehouse belongs to the current tenant and branch', async () => {
    const queryRaw = jest.fn().mockResolvedValue([{ id: 'so-1' }]);
    const prisma = {
      tenantId: jest.fn().mockResolvedValue('org-1'),
      branchId: jest.fn().mockReturnValue('branch-1'),
    };
    const service = new SalesOrdersService(prisma as any, {} as any, {} as any);

    await expect(service.lock({ $queryRaw: queryRaw } as any, 'so-1')).resolves.toBeUndefined();

    const [sql, ...values] = queryRaw.mock.calls[0];
    const statement = (sql as TemplateStringsArray).join('?');
    expect(statement).toContain('JOIN "Warehouse"');
    expect(statement).toContain('o."organizationId"');
    expect(statement).toContain('w."organizationId"');
    expect(statement).toContain('w."branchId"');
    expect(statement).toContain('FOR UPDATE OF o');
    expect(values).toEqual(expect.arrayContaining(['so-1', 'org-1', 'branch-1']));
  });

  it('does not acquire a lock for an out-of-scope sales order and leaves validation to the caller', async () => {
    const queryRaw = jest.fn().mockResolvedValue([]);
    const prisma = {
      tenantId: jest.fn().mockResolvedValue('org-1'),
      branchId: jest.fn().mockReturnValue('branch-2'),
    };
    const service = new SalesOrdersService(prisma as any, {} as any, {} as any);

    await expect(service.lock({ $queryRaw: queryRaw } as any, 'so-1')).resolves.toBeUndefined();
    expect(queryRaw).toHaveBeenCalledTimes(1);
  });
});
