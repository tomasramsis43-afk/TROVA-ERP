import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, VisitOutcome, VisitPurpose } from '@prisma/client';
import { AuthUser } from '../../common/decorators/auth.decorators';
import { assertOwnRep, repScope } from '../../common/rep-scope';
import { PrismaService } from '../../database/prisma.service';
import { toDate } from '../accounting/dto/journal.dto';
import { AuditService } from '../audit/audit.service';
import { PushService } from '../notifications/push.service';
import { CreateVisitPlanDto, SaveVisitPlanItemsDto, VisitPlanQueryDto } from './dto/visit-plans.dto';

export type StopStatus = 'VISITED' | 'PENDING' | 'MISSED';

const PLAN_INCLUDE = {
  representative: { select: { id: true, code: true, nameAr: true, nameEn: true, phone: true } },
  items: {
    orderBy: { sequence: 'asc' as const },
    include: { customer: { select: { id: true, code: true, nameAr: true, nameEn: true, phone: true, address: true } } },
  },
} satisfies Prisma.VisitPlanInclude;

type PlanRow = Prisma.VisitPlanGetPayload<{ include: typeof PLAN_INCLUDE }>;

/** Today on the business's own calendar (Egypt by default); kept here because plan code imports it from this module. */
export { businessToday } from '../../common/utils/business-day';
import { businessToday } from '../../common/utils/business-day';

/** A stop is VISITED once a visit is logged for it; it is MISSED when its day has passed without one. */
export function stopStatus(visited: boolean, planDate: Date, today: Date): StopStatus {
  if (visited) return 'VISITED';
  return planDate < today ? 'MISSED' : 'PENDING';
}

@Injectable()
export class VisitPlansService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly push: PushService,
  ) {}

  /** Lookup for the plan form: active representatives without their custody or financial data. */
  representatives() {
    return this.prisma.representative.findMany({
      where: { isActive: true },
      select: { id: true, code: true, nameAr: true, nameEn: true, routeId: true },
      orderBy: { code: 'asc' },
    });
  }

  async list(q: VisitPlanQueryDto, user: AuthUser) {
    const scope = await repScope(this.prisma, user);
    const where: Prisma.VisitPlanWhereInput = {
      ...(scope.restricted ? { representativeId: scope.repId, status: { not: 'DRAFT' } } : {}),
      ...(!scope.restricted && q.representativeId ? { representativeId: q.representativeId } : {}),
      ...(q.status ? { status: q.status } : {}),
      ...((q.from || q.to) ? { planDate: { ...(q.from ? { gte: toDate(q.from) } : {}), ...(q.to ? { lte: toDate(q.to) } : {}) } } : {}),
    };
    const plans = await this.prisma.visitPlan.findMany({ where, include: PLAN_INCLUDE, orderBy: [{ planDate: 'desc' }, { createdAt: 'desc' }], take: 200 });
    const progress = await this.progress(plans);
    return plans.map((p) => {
      const stops = progress.get(p.id) ?? [];
      const visited = stops.filter((s) => s.status === 'VISITED').length;
      const missed = stops.filter((s) => s.status === 'MISSED').length;
      return {
        id: p.id, planDate: p.planDate.toISOString().slice(0, 10), status: p.status, notes: p.notes,
        sentAt: p.sentAt, createdAt: p.createdAt, representative: p.representative,
        total: stops.length, visited, missed, pending: stops.length - visited - missed,
      };
    });
  }

  async get(id: string, user: AuthUser) {
    const plan = await this.prisma.visitPlan.findUnique({ where: { id }, include: PLAN_INCLUDE });
    if (!plan) throw new NotFoundException('Visit plan not found');
    const scope = await repScope(this.prisma, user);
    assertOwnRep(scope, plan.representativeId);
    if (scope.restricted && plan.status === 'DRAFT') throw new NotFoundException('Visit plan not found');
    return this.present(plan);
  }

  /** The sent plan of a representative for a day, with each stop's progress (used by the phone sync). */
  async sentPlanFor(representativeId: string, day: Date) {
    const plan = await this.prisma.visitPlan.findFirst({ where: { representativeId, planDate: day, status: 'SENT' }, include: PLAN_INCLUDE });
    return plan ? this.present(plan) : null;
  }

  async create(dto: CreateVisitPlanDto, user: AuthUser) {
    const planDate = toDate(dto.planDate);
    if (planDate < businessToday()) throw new BadRequestException('A visit plan cannot be made for a past day');
    const rep = await this.prisma.representative.findUnique({ where: { id: dto.representativeId }, select: { id: true, isActive: true } });
    if (!rep || !rep.isActive) throw new BadRequestException('Representative not found or inactive');
    await this.assertCustomers(dto.items.map((i) => i.customerId));
    const existing = await this.prisma.visitPlan.findFirst({ where: { representativeId: rep.id, planDate }, select: { id: true, status: true } });
    if (existing && existing.status !== 'CANCELLED') throw new ConflictException('This representative already has a plan for that day; edit it instead');
    const plan = await this.prisma.$transaction(async (tx) => {
      // A cancelled plan for the same day is replaced so the office can start over.
      if (existing) await tx.visitPlan.delete({ where: { id: existing.id } });
      return tx.visitPlan.create({
        data: {
          planDate, representativeId: rep.id, notes: dto.notes?.trim() || null, createdById: user.id,
          items: { create: this.itemRows(dto) },
        },
        include: PLAN_INCLUDE,
      });
    });
    await this.audit.record({ userId: user.id, action: 'CREATE', entity: 'VisitPlan', entityId: plan.id, newData: { representativeId: rep.id, planDate: dto.planDate.slice(0, 10), stops: dto.items.length } });
    return this.present(plan);
  }

  /** Replaces the stops and notes. A sent plan can still be corrected for today or later; the phone picks it up on its next sync. */
  async update(id: string, dto: SaveVisitPlanItemsDto, user: AuthUser) {
    const plan = await this.editable(id);
    await this.assertCustomers(dto.items.map((i) => i.customerId));
    const saved = await this.prisma.$transaction(async (tx) => {
      await tx.visitPlanItem.deleteMany({ where: { planId: plan.id } });
      return tx.visitPlan.update({
        where: { id: plan.id },
        data: { notes: dto.notes?.trim() || null, items: { create: this.itemRows(dto) } },
        include: PLAN_INCLUDE,
      });
    });
    await this.audit.record({ userId: user.id, action: 'UPDATE', entity: 'VisitPlan', entityId: plan.id, newData: { stops: dto.items.length } });
    if (plan.status === 'SENT') await this.notifyPlan(saved.representativeId, saved.planDate, saved.items.length, true);
    return this.present(saved);
  }

  async send(id: string, user: AuthUser) {
    const plan = await this.editable(id);
    if (plan.status === 'SENT') return this.get(id, user);
    const saved = await this.prisma.visitPlan.update({ where: { id: plan.id }, data: { status: 'SENT', sentAt: new Date(), sentById: user.id }, include: PLAN_INCLUDE });
    await this.audit.record({ userId: user.id, action: 'SEND', entity: 'VisitPlan', entityId: plan.id });
    await this.notifyPlan(saved.representativeId, saved.planDate, saved.items.length, false);
    return this.present(saved);
  }

  /** Tells the technician's phone that a plan arrived or changed; the phone loads it on its next sync. */
  private async notifyPlan(representativeId: string, planDate: Date, stops: number, edited: boolean) {
    const rep = await this.prisma.representative.findUnique({ where: { id: representativeId }, select: { userId: true } });
    if (!rep?.userId) return;
    const day = planDate.toISOString().slice(0, 10);
    const when = day === businessToday().toISOString().slice(0, 10) ? 'النهارده' : `يوم ${day}`;
    await this.push.notifyUsers([rep.userId], {
      title: edited ? 'خطة الزيارات اتعدلت' : 'خطة زيارات جديدة',
      body: `خطة ${when}: ${stops} عميل. افتح التطبيق عشان تتحدث.`,
      data: { target: 'today' },
    });
  }

  async cancel(id: string, user: AuthUser) {
    const plan = await this.prisma.visitPlan.findUnique({ where: { id }, select: { id: true, status: true } });
    if (!plan) throw new NotFoundException('Visit plan not found');
    if (plan.status === 'CANCELLED') throw new BadRequestException('The plan is already cancelled');
    const saved = await this.prisma.visitPlan.update({ where: { id }, data: { status: 'CANCELLED', cancelledAt: new Date() }, include: PLAN_INCLUDE });
    await this.audit.record({ userId: user.id, action: 'CANCEL', entity: 'VisitPlan', entityId: id });
    return this.present(saved);
  }

  private async editable(id: string) {
    const plan = await this.prisma.visitPlan.findUnique({ where: { id }, select: { id: true, status: true, planDate: true } });
    if (!plan) throw new NotFoundException('Visit plan not found');
    if (plan.status === 'CANCELLED') throw new BadRequestException('A cancelled plan cannot be changed');
    if (plan.planDate < businessToday()) throw new BadRequestException('A plan for a past day cannot be changed');
    return plan;
  }

  private itemRows(dto: SaveVisitPlanItemsDto): Prisma.VisitPlanItemUncheckedCreateWithoutPlanInput[] {
    const seen = new Set<string>();
    for (const item of dto.items) {
      if (seen.has(item.customerId)) throw new BadRequestException('A customer appears twice in the plan');
      seen.add(item.customerId);
    }
    return dto.items.map((item, i) => ({
      customerId: item.customerId,
      sequence: i + 1,
      purpose: (item.purpose ?? 'MAINTENANCE') as VisitPurpose,
      timeWindow: item.timeWindow?.trim() || null,
      note: item.note?.trim() || null,
    }));
  }

  private async assertCustomers(ids: string[]) {
    const found = await this.prisma.customer.count({ where: { id: { in: [...new Set(ids)] }, isActive: true } });
    if (found !== new Set(ids).size) throw new BadRequestException('Every customer in the plan must exist and be active');
  }

  /** Per plan, every stop with the visit logged for it (same representative, customer and day). */
  private async progress(plans: PlanRow[]) {
    const result = new Map<string, Array<{ itemId: string; status: StopStatus; outcome: VisitOutcome | null; visitedAt: Date | null; visitNote: string | null }>>();
    if (!plans.length) return result;
    const visits = await this.prisma.routeVisit.findMany({
      where: { OR: plans.map((p) => ({ representativeId: p.representativeId, visitDate: p.planDate, customerId: { in: p.items.map((i) => i.customerId) } })) },
      select: { representativeId: true, customerId: true, visitDate: true, outcome: true, visitedAt: true, note: true },
    });
    const key = (rep: string, customer: string, day: Date) => `${rep}|${customer}|${day.toISOString().slice(0, 10)}`;
    const byKey = new Map(visits.map((v) => [key(v.representativeId, v.customerId, v.visitDate), v]));
    const today = businessToday();
    for (const p of plans) {
      result.set(p.id, p.items.map((item) => {
        const v = byKey.get(key(p.representativeId, item.customerId, p.planDate));
        return { itemId: item.id, status: stopStatus(Boolean(v), p.planDate, today), outcome: v?.outcome ?? null, visitedAt: v?.visitedAt ?? null, visitNote: v?.note ?? null };
      }));
    }
    return result;
  }

  private async present(plan: PlanRow) {
    const stops = (await this.progress([plan])).get(plan.id) ?? [];
    const byItem = new Map(stops.map((s) => [s.itemId, s]));
    const items = plan.items.map((item) => {
      const s = byItem.get(item.id);
      return {
        id: item.id, sequence: item.sequence, purpose: item.purpose, timeWindow: item.timeWindow, note: item.note, customer: item.customer,
        status: s?.status ?? 'PENDING', outcome: s?.outcome ?? null, visitedAt: s?.visitedAt ?? null, visitNote: s?.visitNote ?? null,
      };
    });
    const visited = items.filter((i) => i.status === 'VISITED').length;
    const missed = items.filter((i) => i.status === 'MISSED').length;
    return {
      id: plan.id, planDate: plan.planDate.toISOString().slice(0, 10), status: plan.status, notes: plan.notes,
      sentAt: plan.sentAt, cancelledAt: plan.cancelledAt, createdAt: plan.createdAt, representative: plan.representative,
      total: items.length, visited, missed, pending: items.length - visited - missed, items,
    };
  }
}
