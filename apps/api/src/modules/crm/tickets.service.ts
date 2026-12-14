import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { CrmPriority, CrmTicketStatus, CrmTicketType, Prisma } from '@prisma/client';
import { AuthUser } from '../../common/decorators/auth.decorators';
import { PageParams } from '../../common/utils/pagination';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CrmAccessService } from './crm-access.service';
import { CreateTicketDto, UpdateTicketDto } from './dto/crm.dto';

export const SLA_HOURS: Record<CrmPriority, number> = { URGENT: 4, HIGH: 24, MEDIUM: 48, LOW: 96 };
export const OPEN_TICKET_STATUSES: CrmTicketStatus[] = ['OPEN', 'IN_PROGRESS', 'WAITING'];

export const slaDueAt = (from: Date, priority: CrmPriority) => new Date(from.getTime() + SLA_HOURS[priority] * 3_600_000);

const CUSTOMER_BRIEF = { select: { id: true, code: true, nameAr: true, nameEn: true, phone: true } };

export interface TicketFilter {
  status?: string;
  priority?: string;
  type?: string;
  customerId?: string;
  overdue?: boolean;
  q?: string;
}

@Injectable()
export class TicketsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CrmAccessService,
    private readonly audit: AuditService,
  ) {}

  async scope(user: AuthUser): Promise<Prisma.CrmTicketWhereInput> {
    const own = await this.access.customerFilter(user);
    return own ? { customer: own } : {};
  }

  async list(p: PageParams, f: TicketFilter, user: AuthUser) {
    const and: Prisma.CrmTicketWhereInput[] = [await this.scope(user)];
    if (f.status === 'ACTIVE') and.push({ status: { in: OPEN_TICKET_STATUSES } });
    else if (f.status && f.status in CrmTicketStatus) and.push({ status: f.status as CrmTicketStatus });
    if (f.priority && f.priority in CrmPriority) and.push({ priority: f.priority as CrmPriority });
    if (f.type && f.type in CrmTicketType) and.push({ type: f.type as CrmTicketType });
    if (f.customerId) and.push({ customerId: f.customerId });
    if (f.overdue) and.push({ status: { in: OPEN_TICKET_STATUSES }, dueAt: { lt: new Date() } });
    if (f.q) {
      const number = /^#?(\d{1,9})$/.exec(f.q)?.[1];
      and.push({
        OR: [
          { subject: { contains: f.q, mode: 'insensitive' } },
          { customer: { nameAr: { contains: f.q, mode: 'insensitive' } } },
          { customer: { code: { contains: f.q, mode: 'insensitive' } } },
          ...(number ? [{ number: Number(number) }] : []),
        ],
      });
    }
    const where = { AND: and };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.crmTicket.findMany({ where, include: { customer: CUSTOMER_BRIEF }, orderBy: [{ createdAt: 'desc' }], skip: p.skip, take: p.pageSize }),
      this.prisma.crmTicket.count({ where }),
    ]);
    return { items: await this.access.withAssigneeNames(rows), total, page: p.page, pageSize: p.pageSize };
  }

  async get(id: string, user: AuthUser) {
    const ticket = await this.find(id, user);
    const activities = await this.prisma.crmActivity.findMany({ where: { ticketId: id }, orderBy: { createdAt: 'asc' } });
    const [withName] = await this.access.withAssigneeNames([ticket]);
    return { ...withName, activities: await this.access.withAssigneeNames(activities) };
  }

  async create(dto: CreateTicketDto, user: AuthUser) {
    await this.access.customer(dto.customerId, user);
    const priority = dto.priority ?? 'MEDIUM';
    const ticket = await this.prisma.crmTicket.create({
      data: {
        ...dto,
        ...(await this.access.ownership(dto.assignedToId, user)),
        priority,
        dueAt: slaDueAt(new Date(), priority),
        createdById: user.id,
      },
    });
    await this.audit.record({ userId: user.id, action: 'CREATE', entity: 'CrmTicket', entityId: ticket.id, newData: { number: ticket.number, priority } });
    return ticket;
  }

  async update(id: string, dto: UpdateTicketDto, user: AuthUser) {
    const current = await this.find(id, user);
    if (dto.assignedToId) await this.access.assignee(dto.assignedToId, user);
    const status = dto.status ?? current.status;
    const done = !OPEN_TICKET_STATUSES.includes(status);
    const resolution = dto.resolution?.trim() || current.resolution;
    if (done && !resolution) throw new BadRequestException('Describe the resolution before closing the ticket');
    if (dto.rating !== undefined && !done) throw new BadRequestException('Only a resolved ticket can be rated');
    const ticket = await this.prisma.crmTicket.update({
      where: { id },
      data: {
        ...dto,
        resolution,
        resolvedAt: done ? current.resolvedAt ?? new Date() : null,
        ...(done ? {} : { rating: null }),
        ...(dto.priority ? { dueAt: slaDueAt(current.createdAt, dto.priority) } : {}),
      },
    });
    await this.audit.record({
      userId: user.id,
      action: 'UPDATE',
      entity: 'CrmTicket',
      entityId: id,
      oldData: { status: current.status, priority: current.priority, assignedToId: current.assignedToId },
      newData: { status: ticket.status, priority: ticket.priority, assignedToId: ticket.assignedToId },
    });
    return ticket;
  }

  async find(id: string, user: AuthUser) {
    const ticket = await this.prisma.crmTicket.findFirst({ where: { AND: [{ id }, await this.scope(user)] }, include: { customer: CUSTOMER_BRIEF } });
    if (!ticket) throw new NotFoundException('Ticket not found');
    return ticket;
  }
}
