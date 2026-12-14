import { Injectable } from '@nestjs/common';
import { AuthUser, branchScope } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../database/prisma.service';
import { toDate } from '../accounting/dto/journal.dto';

export interface HrDashboardSummary {
  asOf: string;
  period: string;
  totalEmployees: number;
  activeEmployees: number;
  inactiveEmployees: number;
  newEmployeesThisMonth: number;
  employeesOnLeaveToday: number;
  absentToday: number;
  pendingLeaveRequests: number;
  openAdvances: number;
  /** Net salaries of this month's payroll run, or "0.00" when it has not been run yet. */
  totalSalariesMonth: string;
  /** Employees on this month's payroll run whose run is marked paid / not yet paid. Both 0 before the run. */
  paidSalaries: number;
  unpaidSalaries: number;
  /** Active employees with a recorded termination date in the next 30 days. */
  upcomingTerminations: number;
}

@Injectable()
export class HrDashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async summary(user: AuthUser): Promise<HrDashboardSummary> {
    const branch = branchScope(user);
    const employeeWhere = branch ? { branchId: branch } : {};
    const asOf = new Date().toISOString().slice(0, 10);
    const period = asOf.slice(0, 7);
    const today = toDate(asOf);
    const monthStart = toDate(`${period}-01`);
    const in30 = new Date(today.getTime() + 30 * 86_400_000);

    const [total, active, newThisMonth, onLeave, absent, pendingLeave, openAdvances, run, terminations] = await Promise.all([
      this.prisma.employee.count({ where: employeeWhere }),
      this.prisma.employee.count({ where: { ...employeeWhere, isActive: true } }),
      this.prisma.employee.count({ where: { ...employeeWhere, hireDate: { gte: monthStart, lte: today } } }),
      this.prisma.leaveRequest.findMany({
        where: { status: 'APPROVED', fromDate: { lte: today }, toDate: { gte: today }, employee: { ...employeeWhere, isActive: true } },
        select: { employeeId: true },
        distinct: ['employeeId'],
      }),
      this.prisma.attendance.count({ where: { date: today, status: 'ABSENT', employee: { ...employeeWhere, isActive: true } } }),
      this.prisma.leaveRequest.count({ where: { status: 'PENDING', employee: employeeWhere } }),
      this.prisma.employeeAdvance.count({ where: { status: 'OPEN', employee: employeeWhere } }),
      branch ? Promise.resolve(null) : this.prisma.payrollRun.findFirst({
        where: { period },
        select: { status: true, totalNet: true, _count: { select: { lines: true } } },
      }),
      this.prisma.employee.count({ where: { ...employeeWhere, isActive: true, terminationDate: { gte: today, lte: in30 } } }),
    ]);

    const lines = run?._count.lines ?? 0;
    return {
      asOf,
      period,
      totalEmployees: total,
      activeEmployees: active,
      inactiveEmployees: total - active,
      newEmployeesThisMonth: newThisMonth,
      employeesOnLeaveToday: onLeave.length,
      absentToday: absent,
      pendingLeaveRequests: pendingLeave,
      openAdvances,
      totalSalariesMonth: run ? run.totalNet.toFixed(2) : '0.00',
      paidSalaries: run?.status === 'PAID' ? lines : 0,
      unpaidSalaries: run && run.status !== 'PAID' ? lines : 0,
      upcomingTerminations: terminations,
    };
  }
}
