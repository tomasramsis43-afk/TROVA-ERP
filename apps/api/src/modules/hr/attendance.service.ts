import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthUser, branchScope } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../database/prisma.service';
import { currentTenant, withOrganizationScope } from '../../database/tenant-context';
import { businessToday } from '../../common/utils/business-day';
import { toDate } from '../accounting/dto/journal.dto';
import { RecordAttendanceDto } from './dto/hr.dto';

@Injectable()
export class AttendanceService {
  constructor(private readonly prisma: PrismaService) {}

  /** One record per employee per day; recording again corrects the day. */
  async record(dto: RecordAttendanceDto, user: AuthUser) {
    const branch = branchScope(user);
    const date = toDate(dto.date);
    if (date > businessToday()) throw new BadRequestException('Cannot record attendance in the future');
    const checkIn = dto.checkIn ? new Date(dto.checkIn) : undefined;
    const checkOut = dto.checkOut ? new Date(dto.checkOut) : undefined;
    if (checkIn && checkOut && checkOut < checkIn) throw new BadRequestException('Check-out is before check-in');
    const period = dto.date.slice(0, 7);

    return this.prisma.$transaction(async (tx) => {
      const employee = await tx.employee.findUnique({ where: { id: dto.employeeId } });
      if (!employee || !employee.isActive || (branch && employee.branchId !== branch)) throw new NotFoundException('Employee not found or inactive');
      if (date < employee.hireDate) throw new BadRequestException('Date is before the hire date');

      const organizationId = employee.organizationId ?? currentTenant()?.organizationId ?? null;
      // The same organization/month lock is acquired by payroll posting and leave approval.
      await tx.$queryRaw`SELECT 1 AS "locked" FROM pg_advisory_xact_lock(1, hashtext(COALESCE(${organizationId}, default_org_id()) || ':' || ${period}))`;
      const closed = await withOrganizationScope(organizationId, () =>
        tx.payrollRun.findFirst({ where: { period }, select: { id: true } }),
      );
      if (closed) throw new BadRequestException('Payroll for this month is already posted; attendance can no longer change');

      const data = { status: dto.status, checkIn, checkOut, note: dto.note };
      return tx.attendance.upsert({
        where: { employeeId_date: { employeeId: dto.employeeId, date } },
        create: { employeeId: dto.employeeId, date, ...data },
        update: data,
      });
    });
  }

  async month(employeeId: string | undefined, period: string, user: AuthUser) {
    const branch = branchScope(user);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) throw new BadRequestException('period must be YYYY-MM');
    const from = toDate(`${period}-01`);
    const to = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 1, 0));
    const rows = await this.prisma.attendance.findMany({
      where: { ...(employeeId ? { employeeId } : {}), ...(branch ? { employee: { branchId: branch } } : {}), date: { gte: from, lte: to } },
      include: { employee: { select: { id: true, code: true, nameAr: true, nameEn: true } } },
      orderBy: [{ employeeId: 'asc' }, { date: 'asc' }],
    });
    const summary: Record<string, number> = { PRESENT: 0, LATE: 0, ABSENT: 0, ON_LEAVE: 0 };
    for (const r of rows) summary[r.status] += 1;
    return { period, summary, rows };
  }
}
