import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { businessToday } from '../visit-plans/visit-plans.service';
import {
  CreateCustomerFilterDto, RecordStageChangeDto, SaveFilterModelDto, UpdateCustomerFilterDto,
} from './dto/filters.dto';
import { DUE_SOON_DAYS, addDays, isoDay, stageSchedule } from './filter-schedule';

const day = (s: string) => new Date(`${s.slice(0, 10)}T00:00:00.000Z`);

const MODEL_INCLUDE = {
  stages: { orderBy: { stageNo: 'asc' as const }, include: { product: { select: { id: true, code: true, nameAr: true, nameEn: true } } } },
} satisfies Prisma.FilterModelInclude;

type UnitWithModel = Prisma.CustomerFilterGetPayload<{ include: { filterModel: { include: { stages: true } } } }>;

@Injectable()
export class FiltersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  listModels(includeInactive = false) {
    return this.prisma.filterModel.findMany({
      where: includeInactive ? {} : { isActive: true },
      include: MODEL_INCLUDE,
      orderBy: { createdAt: 'asc' },
    });
  }

  async createModel(dto: SaveFilterModelDto, actorId: string) {
    await this.assertProducts(dto);
    const model = await this.prisma.filterModel.create({
      data: {
        nameAr: dto.nameAr.trim(),
        nameEn: dto.nameEn?.trim() || null,
        isActive: dto.isActive ?? true,
        stages: { create: this.stageRows(dto) },
      },
      include: MODEL_INCLUDE,
    });
    await this.audit.record({ userId: actorId, action: 'CREATE', entity: 'FilterModel', entityId: model.id, newData: dto as unknown as Prisma.InputJsonValue });
    return model;
  }

  /** Replaces the model's name and stages. Installed filters follow the new intervals from now on; their change history is kept. */
  async updateModel(id: string, dto: SaveFilterModelDto, actorId: string) {
    const before = await this.prisma.filterModel.findUnique({ where: { id }, include: { stages: { orderBy: { stageNo: 'asc' } } } });
    if (!before) throw new NotFoundException('Filter model not found');
    await this.assertProducts(dto);
    const model = await this.prisma.$transaction(async (tx) => {
      await tx.filterStage.deleteMany({ where: { filterModelId: id } });
      return tx.filterModel.update({
        where: { id },
        data: {
          nameAr: dto.nameAr.trim(),
          nameEn: dto.nameEn?.trim() || null,
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          stages: { create: this.stageRows(dto) },
        },
        include: MODEL_INCLUDE,
      });
    });
    await this.audit.record({
      userId: actorId,
      action: 'UPDATE',
      entity: 'FilterModel',
      entityId: id,
      oldData: { nameAr: before.nameAr, stages: before.stages.map((s) => [s.stageNo, s.nameAr, s.intervalMonths]) },
      newData: dto as unknown as Prisma.InputJsonValue,
    });
    return model;
  }

  /** The filters installed at a customer, each with the next change date of every stage. */
  async customerFilters(customerId: string) {
    const customer = await this.prisma.customer.findUnique({ where: { id: customerId }, select: { id: true } });
    if (!customer) throw new NotFoundException('Customer not found');
    const units = await this.prisma.customerFilter.findMany({
      where: { customerId },
      include: {
        filterModel: { include: { stages: true } },
        changes: {
          orderBy: [{ changedAt: 'desc' }, { createdAt: 'desc' }],
          take: 100,
          include: { representative: { select: { id: true, code: true, nameAr: true, nameEn: true } } },
        },
      },
      orderBy: [{ isActive: 'desc' }, { installedAt: 'desc' }],
    });
    const today = businessToday();
    return units.map(({ changes, ...unit }) => ({
      ...this.unitView(unit, this.latestChanges(changes), today),
      history: changes.map((c) => ({
        id: c.id,
        stageNo: c.stageNo,
        changedAt: isoDay(c.changedAt),
        note: c.note,
        representative: c.representative,
      })),
    }));
  }

  /**
   * The active filters installed at these customers, with every stage's interval, last change and next change.
   * One query for the phone's snapshot (the per-customer view above is for a single customer file).
   */
  async activeUnitsFor(customerIds: string[]) {
    if (!customerIds.length) return [];
    const units = await this.prisma.customerFilter.findMany({
      where: { customerId: { in: customerIds }, isActive: true },
      include: { filterModel: { include: { stages: true } } },
      orderBy: { installedAt: 'asc' },
      take: 3000,
    });
    if (!units.length) return [];
    const latest = await this.prisma.filterStageChange.groupBy({
      by: ['customerFilterId', 'stageNo'],
      where: { customerFilterId: { in: units.map((u) => u.id) } },
      _max: { changedAt: true },
    });
    const byUnit = new Map<string, Map<number, Date>>();
    for (const row of latest) {
      if (!row._max.changedAt) continue;
      const m = byUnit.get(row.customerFilterId) ?? new Map<number, Date>();
      m.set(row.stageNo, row._max.changedAt);
      byUnit.set(row.customerFilterId, m);
    }
    const today = businessToday();
    return units.map((u) => {
      const v = this.unitView(u, byUnit.get(u.id) ?? new Map(), today);
      return { id: v.id, customerId: v.customerId, installedAt: v.installedAt, serialNo: v.serialNo, model: v.model, stages: v.stages };
    });
  }

  async createUnit(dto: CreateCustomerFilterDto, actorId: string) {
    const [customer, model] = await Promise.all([
      this.prisma.customer.findUnique({ where: { id: dto.customerId }, select: { id: true } }),
      this.prisma.filterModel.findUnique({ where: { id: dto.filterModelId }, select: { id: true, isActive: true } }),
    ]);
    if (!customer) throw new NotFoundException('Customer not found');
    if (!model || !model.isActive) throw new BadRequestException('Filter model not found or inactive');
    const installedAt = day(dto.installedAt);
    if (installedAt > addDays(businessToday(), 1)) throw new BadRequestException('The installation date cannot be in the future');
    const unit = await this.prisma.customerFilter.create({
      data: {
        customerId: dto.customerId,
        filterModelId: dto.filterModelId,
        installedAt,
        serialNo: dto.serialNo?.trim() || null,
        note: dto.note?.trim() || null,
        createdById: actorId,
      },
    });
    await this.audit.record({ userId: actorId, action: 'CREATE', entity: 'CustomerFilter', entityId: unit.id, newData: dto as unknown as Prisma.InputJsonValue });
    return unit;
  }

  async updateUnit(id: string, dto: UpdateCustomerFilterDto, actorId: string) {
    const unit = await this.prisma.customerFilter.findUnique({ where: { id } });
    if (!unit) throw new NotFoundException('Filter not found');
    const removal =
      dto.removed === true && unit.isActive
        ? { isActive: false, removedAt: businessToday() }
        : dto.removed === false && !unit.isActive
          ? { isActive: true, removedAt: null }
          : {};
    const updated = await this.prisma.customerFilter.update({
      where: { id },
      data: {
        ...(dto.serialNo !== undefined ? { serialNo: dto.serialNo.trim() || null } : {}),
        ...(dto.note !== undefined ? { note: dto.note.trim() || null } : {}),
        ...removal,
      },
    });
    await this.audit.record({ userId: actorId, action: 'UPDATE', entity: 'CustomerFilter', entityId: id, newData: dto as unknown as Prisma.InputJsonValue });
    return updated;
  }

  /** Records that the given stages were changed on a day; the next change of each is then counted from that day. */
  async recordChange(id: string, dto: RecordStageChangeDto, actorId: string) {
    const unit = await this.prisma.customerFilter.findUnique({ where: { id }, include: { filterModel: { include: { stages: true } } } });
    if (!unit) throw new NotFoundException('Filter not found');
    if (!unit.isActive) throw new BadRequestException('This filter was removed from the customer');
    const known = new Set(unit.filterModel.stages.map((s) => s.stageNo));
    const unknown = dto.stageNos.filter((n) => !known.has(n));
    if (unknown.length) throw new BadRequestException(`Unknown stage numbers: ${unknown.join(', ')}`);
    const changedAt = day(dto.changedAt);
    if (changedAt < unit.installedAt) throw new BadRequestException('The change date is before the installation date');
    if (changedAt > addDays(businessToday(), 1)) throw new BadRequestException('The change date cannot be in the future');
    if (dto.representativeId && !(await this.prisma.representative.findUnique({ where: { id: dto.representativeId }, select: { id: true } }))) {
      throw new BadRequestException('Representative not found');
    }
    await this.prisma.filterStageChange.createMany({
      data: dto.stageNos.map((stageNo) => ({
        customerFilterId: id,
        stageNo,
        changedAt,
        representativeId: dto.representativeId ?? null,
        note: dto.note?.trim() || null,
        createdById: actorId,
      })),
    });
    await this.audit.record({ userId: actorId, action: 'CREATE', entity: 'FilterStageChange', entityId: id, newData: dto as unknown as Prisma.InputJsonValue });
    const [view] = (await this.customerFilters(unit.customerId)).filter((u) => u.id === id);
    return view;
  }

  /** Active filters with at least one stage due on or before `until` (overdue first), for customer service to plan visits. */
  async due(until?: string) {
    const today = businessToday();
    const limit = until ? day(until) : addDays(today, DUE_SOON_DAYS);
    const units = await this.prisma.customerFilter.findMany({
      where: { isActive: true, customer: { isActive: true } },
      include: {
        filterModel: { include: { stages: true } },
        customer: { select: { id: true, code: true, nameAr: true, nameEn: true, phone: true, address: true } },
      },
    });
    const latest = units.length
      ? await this.prisma.filterStageChange.groupBy({
          by: ['customerFilterId', 'stageNo'],
          where: { customerFilterId: { in: units.map((u) => u.id) } },
          _max: { changedAt: true },
        })
      : [];
    const byUnit = new Map<string, Map<number, Date>>();
    for (const row of latest) {
      if (!row._max.changedAt) continue;
      const m = byUnit.get(row.customerFilterId) ?? new Map<number, Date>();
      m.set(row.stageNo, row._max.changedAt);
      byUnit.set(row.customerFilterId, m);
    }
    const limitDay = isoDay(limit);
    const rows = units
      .map((u) => {
        const view = this.unitView(u, byUnit.get(u.id) ?? new Map(), today);
        const dueStages = view.stages.filter((s) => s.dueDate <= limitDay);
        return { ...view, customer: u.customer, dueStages, firstDue: dueStages.reduce((min, s) => (s.dueDate < min ? s.dueDate : min), '9999-12-31') };
      })
      .filter((r) => r.dueStages.length > 0)
      .sort((a, b) => a.firstDue.localeCompare(b.firstDue));
    return { until: limitDay, today: isoDay(today), count: rows.length, rows: rows.slice(0, 500) };
  }

  private unitView(unit: UnitWithModel, lastChanges: Map<number, Date>, today: Date) {
    const stages = stageSchedule(unit.filterModel.stages, unit.installedAt, lastChanges, today);
    return {
      id: unit.id,
      customerId: unit.customerId,
      installedAt: isoDay(unit.installedAt),
      serialNo: unit.serialNo,
      note: unit.note,
      isActive: unit.isActive,
      removedAt: unit.removedAt ? isoDay(unit.removedAt) : null,
      model: { id: unit.filterModel.id, nameAr: unit.filterModel.nameAr, nameEn: unit.filterModel.nameEn },
      stages,
      nextDue: unit.isActive && stages.length ? stages.reduce((min, s) => (s.dueDate < min ? s.dueDate : min), stages[0].dueDate) : null,
    };
  }

  private latestChanges(changes: { stageNo: number; changedAt: Date }[]): Map<number, Date> {
    const m = new Map<number, Date>();
    for (const c of changes) if (!m.has(c.stageNo) || c.changedAt > m.get(c.stageNo)!) m.set(c.stageNo, c.changedAt);
    return m;
  }

  private stageRows(dto: SaveFilterModelDto) {
    return dto.stages.map((s, i) => ({
      stageNo: i + 1,
      nameAr: s.nameAr.trim(),
      nameEn: s.nameEn?.trim() || null,
      intervalMonths: s.intervalMonths,
      productId: s.productId ?? null,
    }));
  }

  private async assertProducts(dto: SaveFilterModelDto) {
    const ids = [...new Set(dto.stages.map((s) => s.productId).filter((x): x is string => !!x))];
    if (!ids.length) return;
    const found = await this.prisma.product.count({ where: { id: { in: ids } } });
    if (found !== ids.length) throw new BadRequestException('A cartridge product was not found');
  }
}
