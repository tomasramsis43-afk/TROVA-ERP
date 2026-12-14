import { BadRequestException, Injectable } from '@nestjs/common';
import { AuthUser, branchScope } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../database/prisma.service';
import { toDate } from '../accounting/dto/journal.dto';

const DEFAULT_ANNUAL_DAYS = 21;
const EMPLOYEE_PICK = { id: true, code: true, nameAr: true, nameEn: true, department: { select: { nameAr: true, nameEn: true } } } as const;

@Injectable()
export class HrReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async attendanceMonth(period: string, user: AuthUser) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) throw new BadRequestException('period must be YYYY-MM');
    const branch = branchScope(user);
    const from = toDate(`${period}-01`);
    const to = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 1, 0));
    const employeeWhere = { isActive: true, ...(branch ? { branchId: branch } : {}) };

    const [employees, records] = await Promise.all([
      this.prisma.employee.findMany({ where: employeeWhere, orderBy: { code: 'asc' }, select: EMPLOYEE_PICK }),
      this.prisma.attendance.findMany({
        where: { date: { gte: from, lte: to }, employee: employeeWhere },
        select: { employeeId: true, status: true, checkIn: true, checkOut: true },
      }),
    ]);

    const byEmployee = new Map<string, { present: number; late: number; absent: number; onLeave: number; minutes: number }>();
    for (const r of records) {
      const t = byEmployee.get(r.employeeId) ?? { present: 0, late: 0, absent: 0, onLeave: 0, minutes: 0 };
      if (r.status === 'PRESENT') t.present += 1;
      else if (r.status === 'LATE') t.late += 1;
      else if (r.status === 'ABSENT') t.absent += 1;
      else t.onLeave += 1;
      if (r.checkIn && r.checkOut) t.minutes += Math.max(0, Math.round((r.checkOut.getTime() - r.checkIn.getTime()) / 60_000));
      byEmployee.set(r.employeeId, t);
    }

    const items = employees.map((e) => {
      const t = byEmployee.get(e.id) ?? { present: 0, late: 0, absent: 0, onLeave: 0, minutes: 0 };
      return {
        employeeId: e.id,
        code: e.code,
        nameAr: e.nameAr,
        nameEn: e.nameEn,
        department: e.department?.nameAr ?? null,
        present: t.present,
        late: t.late,
        absent: t.absent,
        onLeave: t.onLeave,
        recorded: t.present + t.late + t.absent + t.onLeave,
        workedHours: Math.round((t.minutes / 60) * 10) / 10,
      };
    });
    const totals = items.reduce(
      (a, i) => ({ present: a.present + i.present, late: a.late + i.late, absent: a.absent + i.absent, onLeave: a.onLeave + i.onLeave, workedHours: a.workedHours + i.workedHours }),
      { present: 0, late: 0, absent: 0, onLeave: 0, workedHours: 0 },
    );
    return { period, items, totals: { ...totals, workedHours: Math.round(totals.workedHours * 10) / 10 } };
  }

  async leaveBalances(year: number, user: AuthUser) {
    if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new BadRequestException('Invalid year');
    const branch = branchScope(user);
    const employeeWhere = { isActive: true, ...(branch ? { branchId: branch } : {}) };

    const [setting, employees, leaves] = await Promise.all([
      this.prisma.setting.findFirst({ where: { key: 'hr.annualLeaveDays' } }),
      this.prisma.employee.findMany({ where: employeeWhere, orderBy: { code: 'asc' }, select: EMPLOYEE_PICK }),
      this.prisma.leaveRequest.findMany({
        where: { status: 'APPROVED', fromDate: { gte: toDate(`${year}-01-01`), lte: toDate(`${year}-12-31`) }, employee: employeeWhere },
        select: { employeeId: true, type: true, days: true },
      }),
    ]);
    const entitled = typeof setting?.value === 'number' ? setting.value : DEFAULT_ANNUAL_DAYS;

    const taken = new Map<string, { ANNUAL: number; SICK: number; UNPAID: number }>();
    for (const l of leaves) {
      const t = taken.get(l.employeeId) ?? { ANNUAL: 0, SICK: 0, UNPAID: 0 };
      t[l.type] += l.days;
      taken.set(l.employeeId, t);
    }
    const items = employees.map((e) => {
      const t = taken.get(e.id) ?? { ANNUAL: 0, SICK: 0, UNPAID: 0 };
      return {
        employeeId: e.id,
        code: e.code,
        nameAr: e.nameAr,
        nameEn: e.nameEn,
        department: e.department?.nameAr ?? null,
        entitled,
        annualTaken: t.ANNUAL,
        remaining: entitled - t.ANNUAL,
        sickTaken: t.SICK,
        unpaidTaken: t.UNPAID,
      };
    });
    return { year, entitled, items };
  }
}
