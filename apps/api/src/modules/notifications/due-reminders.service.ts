import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { servedCustomerWhere } from '../../common/rep-scope';
import { businessToday } from '../../common/utils/business-day';
import { PrismaService } from '../../database/prisma.service';
import { tenantStorage } from '../../database/tenant-context';
import { PushService, pushOffline } from './push.service';

const ZONE = process.env.BUSINESS_TIMEZONE || 'Africa/Cairo';
/** Hour of the business day (0-23) from which the morning reminder goes out. */
const HOUR = Number(process.env.PUSH_REMINDER_HOUR ?? 8);
const CHECK_EVERY_MS = 10 * 60 * 1000;

export interface RepDueCounts {
  installments: number;
  overdueInstallments: number;
  visits: number;
  planStops: number;
}

/** The Arabic morning summary, or null when there is nothing to do today. */
export function reminderText(c: RepDueCounts): string | null {
  const parts: string[] = [];
  if (c.planStops) parts.push(`${c.planStops} عميل في خطة النهارده`);
  if (c.installments) parts.push(`${c.installments} قسط مستحق${c.overdueInstallments ? ` (منهم ${c.overdueInstallments} متأخر)` : ''}`);
  if (c.visits) parts.push(`${c.visits} زيارة صيانة`);
  return parts.length ? parts.join('، ') : null;
}

export function hourIn(now: Date, zone: string = ZONE): number {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', hourCycle: 'h23' }).format(now));
}

/**
 * Every morning, each technician with the app installed gets one notification summing up today's work:
 * the stops of today's plan, installments due (and overdue), and maintenance visits due, for the customers they serve.
 * A row per day in PushReminderRun makes it run once, whatever the restarts or the number of instances.
 */
@Injectable()
export class DueRemindersService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DueRemindersService.name);
  private timer?: ReturnType<typeof setInterval>;

  constructor(private readonly prisma: PrismaService, private readonly push: PushService) {}

  onModuleInit() {
    if (pushOffline()) return;
    this.timer = setInterval(() => void this.tick(new Date()), CHECK_EVERY_MS);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async tick(now: Date): Promise<number> {
    if (hourIn(now) < HOUR) return 0;
    try {
      return await tenantStorage.run({ organizationId: null, bypass: true, branchId: null }, () => this.sendForDay(businessToday(now)));
    } catch (err) {
      this.logger.warn(`Morning reminders failed: ${(err as Error).message}`);
      return 0;
    }
  }

  /** Sends the reminders of one day unless they were already sent; returns how many technicians were notified. */
  async sendForDay(day: Date): Promise<number> {
    try {
      await this.prisma.pushReminderRun.create({ data: { day } });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') return 0;
      throw err;
    }
    const reps = await this.prisma.representative.findMany({
      where: { isActive: true, userId: { not: null }, user: { isActive: true, pushDevices: { some: {} } } },
      select: { id: true, userId: true, routeId: true },
    });
    let notified = 0;
    for (const rep of reps) {
      const body = reminderText(await this.counts(rep.id, rep.routeId, day));
      if (!body) continue;
      if (await this.push.notifyUsers([rep.userId!], { title: 'شغل النهارده', body, data: { target: 'today' } })) notified++;
    }
    await this.prisma.pushReminderRun.update({ where: { day }, data: { sentCount: notified } });
    return notified;
  }

  async counts(repId: string, routeId: string | null, day: Date): Promise<RepDueCounts> {
    const served = await servedCustomerWhere(this.prisma, { restricted: true, repId, routeId, warehouseId: null }, day);
    const contract = { status: { in: ['ACTIVE', 'DEFAULTED'] as ('ACTIVE' | 'DEFAULTED')[] }, customer: served };
    const open = { status: { in: ['PENDING', 'PARTIAL'] as ('PENDING' | 'PARTIAL')[] } };
    const [installments, overdueInstallments, visits, plan] = await Promise.all([
      this.prisma.contractInstallment.count({ where: { ...open, dueDate: { lte: day }, contract } }),
      this.prisma.contractInstallment.count({ where: { ...open, dueDate: { lt: day }, contract } }),
      this.prisma.contractVisit.count({ where: { status: 'PLANNED', plannedDate: { lte: day }, contract: { ...contract, status: { in: ['ACTIVE', 'COMPLETED', 'DEFAULTED'] } } } }),
      this.prisma.visitPlan.findFirst({ where: { representativeId: repId, planDate: day, status: 'SENT' }, select: { _count: { select: { items: true } } } }),
    ]);
    return { installments, overdueInstallments, visits, planStops: plan?._count.items ?? 0 };
  }
}
