import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthUser } from '../../common/decorators/auth.decorators';
import { PageParams } from '../../common/utils/pagination';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CrmAccessService } from './crm-access.service';
import { CompleteActivityDto, CreateActivityDto } from './dto/crm.dto';
import { LeadsService } from './leads.service';
import { TicketsService } from './tickets.service';

export type ActivityView = 'overdue' | 'today' | 'upcoming' | 'done' | 'open';

/** `dayEnd` is the caller's local end of day, so "today" matches the user's calendar. */
export function viewFilter(view: string | undefined, dayEnd: Date, now = new Date()): Prisma.CrmActivityWhereInput {
  switch (view) {
    case 'overdue':
      return { doneAt: null, dueAt: { lt: now } };
    case 'today':
      return { doneAt: null, dueAt: { gte: now, lte: dayEnd } };
    case 'upcoming':
      return { doneAt: null, dueAt: { gt: dayEnd } };
    case 'done':
      return { doneAt: { not: null } };
    case 'open':
      return { doneAt: null };
    default:
      return {};
  }
}

export function parseDayEnd(value: string | undefined, now = new Date()): Date {
  const parsed = value ? new Date(value) : null;
  if (parsed && !Number.isNaN(parsed.getTime())) return parsed;
  const end = new Date(now);
  end.setUTCHours(23, 59, 59, 999);
  return end;
}

const LINKS = {
  customer: { select: { id: true, code: true, nameAr: true, nameEn: true, phone: true } },
  lead: { select: { id: true, name: true, phone: true } },
  ticket: { select: { id: true, number: true, subject: true } },
};

@Injectable()
export class ActivitiesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CrmAccessService,
    private readonly tickets: TicketsService,
    private readonly leads: LeadsService,
    private readonly audit: AuditService,
  ) {}

  async scope(user: AuthUser): Promise<Prisma.CrmActivityWhereInput> {
    const own = await this.access.customerFilter(user);
    return own ? { OR: [{ assignedToId: user.id }, { customer: own }] } : {};
  }

  async list(p: PageParams, f: { view?: string; dayEnd?: string; customerId?: string; leadId?: string; mine?: boolean }, user: AuthUser) {
    const where: Prisma.CrmActivityWhereInput = {
      AND: [
        await this.scope(user),
        viewFilter(f.view, parseDayEnd(f.dayEnd)),
        f.customerId ? { customerId: f.customerId } : {},
        f.leadId ? { leadId: f.leadId } : {},
        f.mine ? { assignedToId: user.id } : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.crmActivity.findMany({ where, include: LINKS, orderBy: { dueAt: f.view === 'done' ? 'desc' : 'asc' }, skip: p.skip, take: p.pageSize }),
      this.prisma.crmActivity.count({ where }),
    ]);
    return { items: await this.access.withAssigneeNames(rows), total, page: p.page, pageSize: p.pageSize };
  }

  async create(dto: CreateActivityDto, user: AuthUser) {
    let { customerId } = dto;
    if (customerId) await this.access.customer(customerId, user);
    if (dto.ticketId) {
      const ticket = await this.tickets.find(dto.ticketId, user);
      if (customerId && customerId !== ticket.customerId) throw new BadRequestException('The ticket belongs to another customer');
      customerId = ticket.customerId;
    }
    if (dto.leadId) customerId = (await this.leads.find(dto.leadId, user)).customerId ?? customerId;
    if (!customerId && !dto.leadId) throw new BadRequestException('Link the follow-up to a customer, a lead or a ticket');

    const note = dto.type === 'NOTE';
    if (!note && !dto.dueAt) throw new BadRequestException('A follow-up needs a due date');
    const activity = await this.prisma.crmActivity.create({
      data: {
        ...dto,
        customerId,
        ...(await this.access.ownership(dto.assignedToId, user)),
        dueAt: dto.dueAt ? new Date(dto.dueAt) : new Date(),
        doneAt: note ? new Date() : null,
        createdById: user.id,
      },
    });
    await this.audit.record({ userId: user.id, action: 'CREATE', entity: 'CrmActivity', entityId: activity.id, newData: { type: activity.type } });
    return activity;
  }

  /** Closes a follow-up with its outcome and optionally schedules the next one. */
  async complete(id: string, dto: CompleteActivityDto, user: AuthUser) {
    const current = await this.prisma.crmActivity.findFirst({ where: { AND: [{ id }, await this.scope(user)] } });
    if (!current) throw new NotFoundException('Follow-up not found');
    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.crmActivity.updateMany({ where: { id, doneAt: null }, data: { doneAt: new Date(), outcome: dto.outcome } });
      if (claimed.count !== 1) throw new ConflictException('This follow-up is already done');
      if (!dto.nextDueAt) return;
      const { type, subject, customerId, leadId, ticketId, assignedToId, branchId } = current;
      await tx.crmActivity.create({
        data: { type, subject, customerId, leadId, ticketId, assignedToId, branchId, dueAt: new Date(dto.nextDueAt), createdById: user.id },
      });
    });
    await this.audit.record({ userId: user.id, action: 'COMPLETE', entity: 'CrmActivity', entityId: id });
    return { ok: true };
  }
}
