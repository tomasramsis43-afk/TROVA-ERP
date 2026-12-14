import { ExecutionContext, NotFoundException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PrismaService } from '../../database/prisma.service';
import { tenantStorage } from '../../database/tenant-context';
import { TenantContext } from '../../database/tenant-context';
import { ResourceScopeGuard } from './resource-scope.guard';

const id = '23dd21ce-aa0a-4347-bebe-476efba86051';
const keeper = {
  id: 'a529c5f2-3961-4045-b63b-0e4ecbead5cd',
  email: 'keeper@test.local',
  roles: ['WAREHOUSE_KEEPER'],
  permissions: [],
  branchId: 'b1',
  organizationId: 'o1',
};

const context = (request: Record<string, unknown> = {}) => {
  const req = { params: { id }, headers: {}, user: keeper, ...request };
  return {
    getHandler: () => () => undefined,
    getClass: () => class {},
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
};

const reflector = (model?: string, isPublic = false) =>
  ({
    getAllAndOverride: jest.fn((key: string) =>
      key === 'scopeResource' ? model : key === 'isPublic' ? isPublic : undefined,
    ),
  }) as unknown as Reflector;

const prisma = (visible: boolean) => {
  const seen: { current?: TenantContext } = {};
  const findUnique = jest.fn(async () => {
    seen.current = tenantStorage.getStore();
    return visible ? { id } : null;
  });
  return { prisma: { financialAccount: { findUnique } } as unknown as PrismaService, findUnique, seen };
};

describe('ResourceScopeGuard', () => {
  it('allows a record visible in the caller\'s tenant and branch scope', async () => {
    const { prisma: db, findUnique, seen } = prisma(true);
    const guard = new ResourceScopeGuard(reflector('FinancialAccount'), db);

    await expect(guard.canActivate(context())).resolves.toBe(true);
    expect(findUnique).toHaveBeenCalledTimes(1);
    expect(seen.current).toEqual({ organizationId: 'o1', branchId: 'b1', bypass: false });
  });

  it('answers 404 for a record outside the caller\'s scope', async () => {
    const { prisma: db } = prisma(false);
    const guard = new ResourceScopeGuard(reflector('FinancialAccount'), db);

    await expect(guard.canActivate(context())).rejects.toBeInstanceOf(NotFoundException);
  });

  it('skips routes without a scope decorator', async () => {
    const { prisma: db, findUnique } = prisma(true);
    const guard = new ResourceScopeGuard(reflector(), db);

    await expect(guard.canActivate(context())).resolves.toBe(true);
    expect(findUnique).not.toHaveBeenCalled();
  });

  it('leaves malformed ids to the UUID validation pipe', async () => {
    const { prisma: db, findUnique } = prisma(true);
    const guard = new ResourceScopeGuard(reflector('FinancialAccount'), db);

    await expect(guard.canActivate(context({ params: { id: 'not-a-uuid' } }))).resolves.toBe(true);
    expect(findUnique).not.toHaveBeenCalled();
  });

  it('honours the cross-tenant header for a system administrator', async () => {
    const { prisma: db, findUnique, seen } = prisma(true);
    const guard = new ResourceScopeGuard(reflector('FinancialAccount'), db);
    const admin = { ...keeper, roles: ['SYSTEM_ADMIN'], branchId: null };

    await expect(
      guard.canActivate(context({ user: admin, headers: { 'x-tenant-mode': 'all' } })),
    ).resolves.toBe(true);
    expect(seen.current).toEqual({ organizationId: 'o1', branchId: null, bypass: true });
  });
});
