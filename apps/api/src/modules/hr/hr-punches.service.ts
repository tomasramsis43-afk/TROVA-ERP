import { BadRequestException, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { AuthUser } from '../../common/decorators/auth.decorators';
import { PageParams } from '../../common/utils/pagination';
import { PrismaService } from '../../database/prisma.service';
import { toDate } from '../accounting/dto/journal.dto';
import { AuditService } from '../audit/audit.service';
import { AttendanceService } from './attendance.service';
import { AttendanceStatusDto } from './dto/hr.dto';

const DAY_MS = 86_400_000;
const MAX_IMPORT_ROWS = 5000;
const MAX_PROCESS_DAYS = 62;
const MAX_ABSENCE_DAYS = 31;
const DEFAULT_WEEKEND = [5, 6];
const MAX_REPORTED_SKIPS = 50;
const NAIVE_DATETIME = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(:\d{2})?$/;

/** Device times carry no zone: they are read as wall-clock time and kept as written. */
export function parsePunchTime(value: unknown): Date | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  const naive = NAIVE_DATETIME.exec(text);
  const date = new Date(naive ? `${naive[1]}T${naive[2]}${naive[3] ?? ':00'}Z` : text);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Dates (YYYY-MM-DD) in [from, to] that are strictly before `before` and not a weekend day (0 = Sunday). */
export function workingDays(from: Date, to: Date, before: Date, weekend: number[]): string[] {
  const days: string[] = [];
  for (let t = from.getTime(); t <= to.getTime() && t < before.getTime(); t += DAY_MS) {
    if (!weekend.includes(new Date(t).getUTCDay())) days.push(new Date(t).toISOString().slice(0, 10));
  }
  return days;
}

function minutesOfDay(date: Date): number {
  return date.getUTCHours() * 60 + date.getUTCMinutes();
}

function shiftStartMinutes(startTime: string): number {
  const [h, m] = startTime.split(':').map(Number);
  return h * 60 + m;
}

@Injectable()
export class HrPunchesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly attendance: AttendanceService,
    private readonly audit: AuditService,
  ) {}

  async importRows(rows: Record<string, unknown>[], deviceName: string | undefined, user: AuthUser) {
    if (rows.length > MAX_IMPORT_ROWS) throw new BadRequestException(`At most ${MAX_IMPORT_ROWS} rows per request`);
    const parsed: { employeeCode: string; punchedAt: Date }[] = [];
    let invalid = 0;
    for (const row of rows) {
      const code = typeof row?.employeeCode === 'string' ? row.employeeCode.trim() : '';
      const punchedAt = parsePunchTime(row?.punchedAt);
      if (!code || code.length > 20 || !punchedAt) invalid += 1;
      else parsed.push({ employeeCode: code, punchedAt });
    }

    const codes = [...new Set(parsed.map((r) => r.employeeCode))];
    const employees = codes.length ? await this.prisma.employee.findMany({ where: { code: { in: codes } }, select: { id: true, code: true } }) : [];
    const idByCode = new Map(employees.map((e) => [e.code, e.id]));
    const unknownCodes = codes.filter((c) => !idByCode.has(c));

    const batchId = randomUUID();
    const data = parsed
      .filter((r) => idByCode.has(r.employeeCode))
      .map((r) => ({ employeeCode: r.employeeCode, employeeId: idByCode.get(r.employeeCode)!, punchedAt: r.punchedAt, deviceName: deviceName?.trim() || null, batchId }));
    const created = data.length ? await this.prisma.punchLog.createMany({ data, skipDuplicates: true }) : { count: 0 };

    await this.audit.record({ userId: user.id, action: 'IMPORT', entity: 'PunchLog', entityId: batchId, newData: { received: rows.length, imported: created.count } });
    return {
      received: rows.length,
      imported: created.count,
      duplicates: data.length - created.count,
      invalid,
      unknownCodes: unknownCodes.slice(0, 50),
      unknownRows: parsed.length - data.length,
    };
  }

  /** Turns raw punches of a date range into attendance: first punch is check-in, last is check-out. */
  async process(from: string, to: string, markAbsent: boolean, user: AuthUser) {
    const start = toDate(from);
    const end = toDate(to);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) throw new BadRequestException('Invalid date range');
    if (end < start) throw new BadRequestException('End date is before start date');
    if ((end.getTime() - start.getTime()) / DAY_MS + 1 > MAX_PROCESS_DAYS) throw new BadRequestException(`Range is limited to ${MAX_PROCESS_DAYS} days`);

    if (markAbsent && (end.getTime() - start.getTime()) / DAY_MS + 1 > MAX_ABSENCE_DAYS) {
      throw new BadRequestException(`Marking absences is limited to ${MAX_ABSENCE_DAYS} days`);
    }

    const punches = await this.prisma.punchLog.findMany({
      where: { employeeId: { not: null }, punchedAt: { gte: start, lt: new Date(end.getTime() + DAY_MS) } },
      orderBy: { punchedAt: 'asc' },
      select: { employeeId: true, punchedAt: true },
    });

    const days = new Map<string, { employeeId: string; date: string; first: Date; last: Date; count: number }>();
    for (const p of punches) {
      const date = p.punchedAt.toISOString().slice(0, 10);
      const key = `${p.employeeId}|${date}`;
      const day = days.get(key);
      if (day) {
        day.last = p.punchedAt;
        day.count += 1;
      } else {
        days.set(key, { employeeId: p.employeeId as string, date, first: p.punchedAt, last: p.punchedAt, count: 1 });
      }
    }

    const employeeIds = [...new Set([...days.values()].map((d) => d.employeeId))];
    const [employees, existing] = await Promise.all([
      this.prisma.employee.findMany({
        where: { id: { in: employeeIds } },
        select: { id: true, code: true, isActive: true, shift: { select: { startTime: true, graceMinutes: true } } },
      }),
      this.prisma.attendance.findMany({ where: { employeeId: { in: employeeIds }, date: { gte: start, lte: end } }, select: { employeeId: true, date: true, status: true } }),
    ]);
    const employeeById = new Map(employees.map((e) => [e.id, e]));
    const onLeave = new Set(existing.filter((a) => a.status === 'ON_LEAVE').map((a) => `${a.employeeId}|${a.date.toISOString().slice(0, 10)}`));

    let processed = 0;
    let late = 0;
    const skipped: { code: string; date: string; reason: string }[] = [];
    for (const [key, day] of days) {
      const employee = employeeById.get(day.employeeId);
      const code = employee?.code ?? '';
      if (!employee || !employee.isActive) {
        skipped.push({ code, date: day.date, reason: 'Employee is inactive' });
        continue;
      }
      if (onLeave.has(key)) {
        skipped.push({ code, date: day.date, reason: 'Day is marked as leave' });
        continue;
      }
      const isLate = !!employee.shift && minutesOfDay(day.first) > shiftStartMinutes(employee.shift.startTime) + employee.shift.graceMinutes;
      try {
        await this.attendance.record(
          {
            employeeId: employee.id,
            date: day.date,
            status: isLate ? AttendanceStatusDto.LATE : AttendanceStatusDto.PRESENT,
            checkIn: day.first.toISOString(),
            checkOut: day.count > 1 ? day.last.toISOString() : undefined,
          },
          user,
        );
        processed += 1;
        if (isLate) late += 1;
      } catch (e) {
        skipped.push({ code, date: day.date, reason: e instanceof Error ? e.message : 'Failed' });
      }
    }
    const absent = markAbsent ? await this.markAbsences(start, end, user, skipped) : 0;
    return { days: days.size, processed, late, absent, skipped: skipped.length, skippedDetails: skipped.slice(0, MAX_REPORTED_SKIPS) };
  }

  private async weekendDays(): Promise<number[]> {
    const setting = await this.prisma.setting.findFirst({ where: { key: 'hr.weekendDays' } });
    const value = setting?.value;
    if (!Array.isArray(value)) return DEFAULT_WEEKEND;
    const days = value.filter((d): d is number => typeof d === 'number' && Number.isInteger(d) && d >= 0 && d <= 6);
    return days.length === value.length ? days : DEFAULT_WEEKEND;
  }

  /** Active employees with no attendance record on a past working day are marked absent. Leave days already have a record. */
  private async markAbsences(start: Date, end: Date, user: AuthUser, skipped: { code: string; date: string; reason: string }[]): Promise<number> {
    const dates = workingDays(start, end, toDate(new Date().toISOString()), await this.weekendDays());
    if (!dates.length) return 0;
    const [employees, recorded] = await Promise.all([
      this.prisma.employee.findMany({ where: { isActive: true }, select: { id: true, code: true, hireDate: true } }),
      this.prisma.attendance.findMany({ where: { date: { gte: start, lte: end } }, select: { employeeId: true, date: true } }),
    ]);
    const seen = new Set(recorded.map((a) => `${a.employeeId}|${a.date.toISOString().slice(0, 10)}`));
    let absent = 0;
    for (const employee of employees) {
      for (const date of dates) {
        if (toDate(date) < employee.hireDate || seen.has(`${employee.id}|${date}`)) continue;
        try {
          await this.attendance.record({ employeeId: employee.id, date, status: AttendanceStatusDto.ABSENT, note: 'No punches' }, user);
          absent += 1;
        } catch (e) {
          skipped.push({ code: employee.code, date, reason: e instanceof Error ? e.message : 'Failed' });
        }
      }
    }
    return absent;
  }

  async list(p: PageParams, query: { q?: string; from?: string; to?: string }) {
    const where = {
      ...(query.q ? { employeeCode: { contains: query.q.trim(), mode: 'insensitive' as const } } : {}),
      ...(query.from || query.to
        ? { punchedAt: { ...(query.from ? { gte: toDate(query.from) } : {}), ...(query.to ? { lt: new Date(toDate(query.to).getTime() + DAY_MS) } : {}) } }
        : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.punchLog.findMany({
        where,
        orderBy: { punchedAt: 'desc' },
        skip: p.skip,
        take: p.pageSize,
        include: { employee: { select: { nameAr: true, nameEn: true } } },
      }),
      this.prisma.punchLog.count({ where }),
    ]);
    return { items, total, page: p.page, pageSize: p.pageSize };
  }
}
