import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthUser, branchScope } from '../../common/decorators/auth.decorators';
import { repScope } from '../../common/rep-scope';
import { PrismaService } from '../../database/prisma.service';

/**
 * Organization and branch isolation come from the Prisma middleware. This adds what it cannot know:
 * representatives only reach their own customers, and assignees must be visible to the caller.
 */
@Injectable()
export class CrmAccessService {
  constructor(private readonly prisma: PrismaService) {}

  async customerFilter(user: AuthUser): Promise<Prisma.CustomerWhereInput | null> {
    const scope = await repScope(this.prisma, user);
    if (!scope.restricted) return null;
    return { OR: [{ representativeId: scope.repId }, ...(scope.routeId ? [{ routeId: scope.routeId }] : [])] };
  }

  async customer(id: string, user: AuthUser) {
    const own = await this.customerFilter(user);
    const customer = await this.prisma.customer.findFirst({ where: { id, ...(own ? { AND: [own] } : {}) } });
    if (!customer) throw new NotFoundException('Customer not found');
    return customer;
  }

  assignees(user: AuthUser) {
    const branch = branchScope(user);
    return this.prisma.user.findMany({
      where: { isActive: true, deletedAt: null, ...(branch ? { branchId: branch } : {}) },
      select: { id: true, fullName: true, branchId: true },
      orderBy: { fullName: 'asc' },
      take: 500,
    });
  }

  /** The assignee (when given) and the branch a new record belongs to. */
  async ownership(assignedToId: string | undefined, user: AuthUser) {
    const branch = branchScope(user);
    if (!assignedToId) return { assignedToId: user.id, branchId: user.branchId };
    const assignee = await this.assignee(assignedToId, user);
    return { assignedToId, branchId: branch ?? assignee.branchId ?? user.branchId };
  }

  async assignee(id: string, user: AuthUser) {
    const branch = branchScope(user);
    const found = await this.prisma.user.findFirst({
      where: { id, isActive: true, deletedAt: null, ...(branch ? { branchId: branch } : {}) },
      select: { id: true, branchId: true },
    });
    if (!found) throw new BadRequestException('Assignee not found or inactive');
    return found;
  }

  async withAssigneeNames<T extends { assignedToId: string | null }>(rows: T[]) {
    const ids = [...new Set(rows.map((r) => r.assignedToId).filter((v): v is string => !!v))];
    const users = ids.length ? await this.prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, fullName: true } }) : [];
    const names = new Map(users.map((u) => [u.id, u.fullName]));
    return rows.map((r) => ({ ...r, assigneeName: r.assignedToId ? names.get(r.assignedToId) ?? null : null }));
  }
}
