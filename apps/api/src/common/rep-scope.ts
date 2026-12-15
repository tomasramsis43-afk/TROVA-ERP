import { ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthUser } from './decorators/auth.decorators';

export type RepScope =
  | { restricted: false }
  | { restricted: true; repId: string; routeId: string | null; warehouseId: string | null };

type RepLookup = Pick<Prisma.TransactionClient, 'representative'>;

/**
 * A user with the REPRESENTATIVE role who cannot approve representatives' work sees only their own data
 * (their documents, customers, van and closings). Managers and every other role are unrestricted here;
 * their access is governed by permissions alone.
 */
export async function repScope(prisma: RepLookup, user: AuthUser): Promise<RepScope> {
  if (!user.roles.includes('REPRESENTATIVE') || user.permissions.includes('representatives:approve')) {
    return { restricted: false };
  }
  const rep = await prisma.representative.findUnique({
    where: { userId: user.id },
    select: { id: true, routeId: true, vehicle: { select: { warehouseId: true } } },
  });
  if (!rep) throw new ForbiddenException('No representative profile is linked to this user');
  return { restricted: true, repId: rep.id, routeId: rep.routeId, warehouseId: rep.vehicle?.warehouseId ?? null };
}

/**
 * The customers a restricted technician serves: assigned to them, on their route, or on the plan the office sent them
 * for `today`. Their phone lists exactly these, so anything the phone may act on is checked against the same rule.
 */
export async function servedCustomerWhere(
  prisma: Pick<Prisma.TransactionClient, 'visitPlan'>,
  scope: Extract<RepScope, { restricted: true }>,
  today: Date,
): Promise<Prisma.CustomerWhereInput> {
  const plan = await prisma.visitPlan.findFirst({
    where: { representativeId: scope.repId, planDate: today, status: 'SENT' },
    select: { items: { select: { customerId: true } } },
  });
  const planCustomerIds = plan?.items.map((i) => i.customerId) ?? [];
  return {
    OR: [
      { representativeId: scope.repId },
      ...(scope.routeId ? [{ routeId: scope.routeId }] : []),
      ...(planCustomerIds.length ? [{ id: { in: planCustomerIds } }] : []),
    ],
  };
}

/** Throws unless the scope allows access to the given representative's data. */
export function assertOwnRep(scope: RepScope, repId: string | null | undefined): void {
  if (scope.restricted && scope.repId !== repId) throw new ForbiddenException('You can only access your own data');
}
