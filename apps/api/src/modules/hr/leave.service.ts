import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PageParams } from '../../common/utils/pagination';
import { AuthUser, branchScope } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../database/prisma.service';
import { currentTenant, withOrganizationScope } from '../../database/tenant-context';
import { toDate } from '../accounting/dto/journal.dto';
import { AuditService } from '../audit/audit.service';
import { RequestLeaveDto } from './dto/hr.dto';

const DAY = 86_400_000;
const DEFAULT_ANNUAL_DAYS = 21;

@Injectable()
export class LeaveService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private async entitlement(): Promise<number> {
    const s = await this.prisma.setting.findFirst({ where: { key: 'hr.annualLeaveDays' } });
    return typeof s?.value === 'number' ? s.value : DEFAULT_ANNUAL_DAYS;
  }

  /** Remaining annual-leave days of the year (approved requests only count as used). */
  async balance(employeeId: string, year: number, user: AuthUser) {
    await this.assertEmployeeInBranch(this.prisma, employeeId, user);
    const used = await this.prisma.leaveRequest.aggregate({
      where: { employeeId, type: 'ANNUAL', status: 'APPROVED', fromDate: { gte: toDate(`${year}-01-01`), lte: toDate(`${year}-12-31`) } },
      _sum: { days: true },
    });
    const entitled = await this.entitlement();
    const taken = used._sum.days ?? 0;
    return { year, entitled, taken, remaining: entitled - taken };
  }

  async request(dto: RequestLeaveDto, actor: AuthUser | string) {
    const actorId = typeof actor === 'string' ? actor : actor.id;
    const branch = typeof actor === 'string' ? null : branchScope(actor);
    const from = toDate(dto.fromDate);
    const to = toDate(dto.toDate);
    if (to < from) throw new BadRequestException('End date is before start date');
    if (from.getUTCFullYear() !== to.getUTCFullYear()) throw new BadRequestException('A request cannot span two years; split it');
    const days = Math.round((to.getTime() - from.getTime()) / DAY) + 1;

    // Serialize leave creation/approval per employee so concurrent requests cannot
    // both pass the overlap and annual-balance checks before either one commits.
    const leave = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 AS "locked" FROM pg_advisory_xact_lock(0, hashtext(${dto.employeeId}))`;
      const employee = await tx.employee.findUnique({ where: { id: dto.employeeId } });
      if (!employee || !employee.isActive || (branch && employee.branchId !== branch)) throw new NotFoundException('Employee not found or inactive');
      if (from < employee.hireDate) throw new BadRequestException('Leave starts before the hire date');

      const overlap = await tx.leaveRequest.count({
        where: { employeeId: dto.employeeId, status: { in: ['PENDING', 'APPROVED'] }, fromDate: { lte: to }, toDate: { gte: from } },
      });
      if (overlap) throw new ConflictException('Overlaps another leave request');

      if (dto.type === 'ANNUAL') {
        const [used, setting] = await Promise.all([
          tx.leaveRequest.aggregate({
            where: { employeeId: dto.employeeId, type: 'ANNUAL', status: 'APPROVED', fromDate: { gte: toDate(`${from.getUTCFullYear()}-01-01`), lte: toDate(`${from.getUTCFullYear()}-12-31`) } },
            _sum: { days: true },
          }),
          tx.setting.findFirst({ where: { key: 'hr.annualLeaveDays' } }),
        ]);
        const entitled = typeof setting?.value === 'number' ? setting.value : DEFAULT_ANNUAL_DAYS;
        const remaining = entitled - (used._sum.days ?? 0);
        if (days > remaining) throw new BadRequestException(`Only ${remaining} annual leave day(s) remain`);
      }
      return tx.leaveRequest.create({
        data: { employeeId: dto.employeeId, type: dto.type, fromDate: from, toDate: to, days, reason: dto.reason },
      });
    });
    await withOrganizationScope(leave.organizationId, () => this.audit.record({ userId: actorId, action: 'CREATE', entity: 'LeaveRequest', entityId: leave.id, newData: { days, type: dto.type } }));
    return leave;
  }

  /** Approving marks each day ON_LEAVE; a day that was ABSENT becomes leave, never both. */
  async decide(id: string, approve: boolean, actor: AuthUser | string) {
    const actorId = typeof actor === 'string' ? actor : actor.id;
    const branch = typeof actor === 'string' ? null : branchScope(actor);
    const result = await this.prisma.$transaction(async (tx) => {
      const initial = await tx.leaveRequest.findUnique({ where: { id } });
      if (!initial) throw new NotFoundException('Leave request not found');
      await this.assertEmployeeInBranch(tx, initial.employeeId, actor);
      await tx.$queryRaw`SELECT 1 AS "locked" FROM pg_advisory_xact_lock(0, hashtext(${initial.employeeId}))`;

      // Re-read after acquiring the employee lock; another approver may have
      // completed this request while this transaction was waiting.
      const leave = await tx.leaveRequest.findUnique({ where: { id } });
      if (!leave) throw new NotFoundException('Leave request not found');
      if (leave.status !== 'PENDING') throw new ConflictException('Request was already decided');
      if (approve) {
        const employee = await tx.employee.findUnique({ where: { id: leave.employeeId }, select: { organizationId: true } });
        if (!employee) throw new NotFoundException('Employee not found');
        const organizationId = employee.organizationId ?? currentTenant()?.organizationId ?? null;
        const periods = [...new Set(Array.from({ length: leave.days }, (_, i) =>
          new Date(leave.fromDate.getTime() + i * DAY).toISOString().slice(0, 7),
        ))].sort();
        // Serialize this approval against payroll and attendance writes for every affected month.
        for (const period of periods) {
          await tx.$queryRaw`SELECT 1 AS "locked" FROM pg_advisory_xact_lock(1, hashtext(COALESCE(${organizationId}, default_org_id()) || ':' || ${period}))`;
        }
        if (leave.type === 'ANNUAL') {
          const [used, setting] = await Promise.all([
            tx.leaveRequest.aggregate({
              where: { employeeId: leave.employeeId, type: 'ANNUAL', status: 'APPROVED', fromDate: { gte: toDate(`${leave.fromDate.getUTCFullYear()}-01-01`), lte: toDate(`${leave.fromDate.getUTCFullYear()}-12-31`) } },
              _sum: { days: true },
            }),
            tx.setting.findFirst({ where: { key: 'hr.annualLeaveDays' } }),
          ]);
          const entitled = typeof setting?.value === 'number' ? setting.value : DEFAULT_ANNUAL_DAYS;
          if ((used._sum.days ?? 0) + leave.days > entitled) throw new BadRequestException('Annual leave balance exhausted');
        }
        const closed = await withOrganizationScope(organizationId, () =>
          tx.payrollRun.findMany({ where: { period: { in: periods } }, select: { period: true } }),
        );
        for (let i = 0; i < leave.days; i++) {
          const date = new Date(leave.fromDate.getTime() + i * DAY);
          if (closed.some((c) => c.period === date.toISOString().slice(0, 7))) throw new BadRequestException('Leave touches a month whose payroll is already posted');
          await tx.attendance.upsert({
            where: { employeeId_date: { employeeId: leave.employeeId, date } },
            create: { employeeId: leave.employeeId, date, status: 'ON_LEAVE', note: `leave ${leave.id.slice(0, 8)}` },
            update: { status: 'ON_LEAVE', note: `leave ${leave.id.slice(0, 8)}` },
          });
        }
      }
      return tx.leaveRequest.update({
        where: { id },
        data: { status: approve ? 'APPROVED' : 'REJECTED', decidedById: actorId, decidedAt: new Date() },
      });
    });
    await withOrganizationScope(result.organizationId, () => this.audit.record({ userId: actorId, action: approve ? 'APPROVE' : 'REJECT', entity: 'LeaveRequest', entityId: id }));
    return result;
  }

  async list(p: PageParams, f: { employeeId?: string; status?: string }, user: AuthUser) {
    const branch = branchScope(user);
    const where = {
      ...(branch ? { employee: { branchId: branch } } : {}),
      ...(f.employeeId ? { employeeId: f.employeeId } : {}),
      ...(f.status ? { status: f.status as 'PENDING' } : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.leaveRequest.findMany({ where, orderBy: { createdAt: 'desc' }, skip: p.skip, take: p.pageSize }),
      this.prisma.leaveRequest.count({ where }),
    ]);
    return { items, total, page: p.page, pageSize: p.pageSize };
  }

  private async assertEmployeeInBranch(db: { employee: PrismaService['employee'] }, employeeId: string, actor: AuthUser | string): Promise<void> {
    if (typeof actor === 'string') return;
    const branch = branchScope(actor);
    if (!branch) return;
    const employee = await db.employee.findUnique({ where: { id: employeeId }, select: { branchId: true } });
    if (!employee || employee.branchId !== branch) throw new NotFoundException('Employee not found');
  }
}
