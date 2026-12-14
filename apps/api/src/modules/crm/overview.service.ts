import { Injectable } from '@nestjs/common';
import { AuthUser } from '../../common/decorators/auth.decorators';
import { PageParams } from '../../common/utils/pagination';
import { PrismaService } from '../../database/prisma.service';
import { ActivitiesService, parseDayEnd, viewFilter } from './activities.service';
import { CrmAccessService } from './crm-access.service';
import { LeadsService } from './leads.service';
import { OPEN_TICKET_STATUSES, TicketsService } from './tickets.service';

const DAY = 86_400_000;

@Injectable()
export class OverviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CrmAccessService,
    private readonly tickets: TicketsService,
    private readonly leads: LeadsService,
    private readonly activities: ActivitiesService,
  ) {}

  async summary(dayEndParam: string | undefined, user: AuthUser) {
    const [ticketScope, leadScope, activityScope] = await Promise.all([this.tickets.scope(user), this.leads.scope(user), this.activities.scope(user)]);
    const dayEnd = parseDayEnd(dayEndParam);
    const open = { AND: [ticketScope, { status: { in: OPEN_TICKET_STATUSES } }] };
    const [openTickets, overdueTickets, byType, rating, overdueFollowUps, todayFollowUps, stages] = await Promise.all([
      this.prisma.crmTicket.count({ where: open }),
      this.prisma.crmTicket.count({ where: { AND: [open, { dueAt: { lt: new Date() } }] } }),
      this.prisma.crmTicket.groupBy({ by: ['type'], where: open, _count: { _all: true } }),
      this.prisma.crmTicket.aggregate({ where: { AND: [ticketScope, { rating: { not: null } }] }, _avg: { rating: true }, _count: { rating: true } }),
      this.prisma.crmActivity.count({ where: { AND: [activityScope, viewFilter('overdue', dayEnd)] } }),
      this.prisma.crmActivity.count({ where: { AND: [activityScope, viewFilter('today', dayEnd)] } }),
      this.prisma.crmLead.groupBy({ by: ['stage'], where: leadScope, _count: { _all: true }, _sum: { expectedValue: true } }),
    ]);
    return {
      openTickets,
      overdueTickets,
      overdueFollowUps,
      todayFollowUps,
      satisfaction: { average: rating._avg.rating, count: rating._count.rating },
      ticketsByType: byType.map((t) => ({ type: t.type, count: t._count._all })),
      pipeline: stages.map((s) => ({ stage: s.stage, count: s._count._all, value: (s._sum.expectedValue ?? 0).toString() })),
    };
  }

  /** Active customers who bought before but not within the last `days` days. */
  async inactiveCustomers(daysParam: string | undefined, p: PageParams, user: AuthUser) {
    const days = Math.min(3650, Math.max(1, Number(daysParam) || 60));
    const own = await this.access.customerFilter(user);
    const cutoff = new Date(Date.now() - days * DAY);
    const where = {
      AND: [
        { isActive: true },
        own ?? {},
        { salesInvoices: { some: { kind: 'SALE' as const, status: 'POSTED' as const } } },
        { salesInvoices: { none: { kind: 'SALE' as const, status: 'POSTED' as const, invoiceDate: { gte: cutoff } } } },
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.customer.findMany({ where, select: { id: true, code: true, nameAr: true, nameEn: true, phone: true }, orderBy: { code: 'asc' }, skip: p.skip, take: p.pageSize }),
      this.prisma.customer.count({ where }),
    ]);
    const last = rows.length
      ? await this.prisma.salesInvoice.groupBy({ by: ['customerId'], where: { customerId: { in: rows.map((r) => r.id) }, kind: 'SALE', status: 'POSTED' }, _max: { invoiceDate: true } })
      : [];
    const lastByCustomer = new Map(last.map((l) => [l.customerId, l._max.invoiceDate]));
    return { items: rows.map((r) => ({ ...r, lastInvoiceDate: lastByCustomer.get(r.id) ?? null })), total, page: p.page, pageSize: p.pageSize };
  }

  /** Customer 360. Sections the caller has no permission for are returned as null. */
  async customer(id: string, user: AuthUser) {
    const customer = await this.access.customer(id, user);
    const can = (code: string) => user.permissions.includes(code);
    const posted = { customerId: id, kind: 'SALE' as const, status: 'POSTED' as const };
    const [sales, invoices, visits, tickets, activities] = await Promise.all([
      can('sales:view') ? this.prisma.salesInvoice.aggregate({ where: posted, _count: { _all: true }, _sum: { total: true }, _max: { invoiceDate: true } }) : null,
      can('sales:view')
        ? this.prisma.salesInvoice.findMany({ where: { customerId: id }, select: { id: true, number: true, kind: true, status: true, invoiceDate: true, total: true }, orderBy: { number: 'desc' }, take: 10 })
        : null,
      can('routes:view')
        ? this.prisma.routeVisit.findMany({ where: { customerId: id }, select: { id: true, visitDate: true, outcome: true, note: true }, orderBy: { visitDate: 'desc' }, take: 10 })
        : null,
      this.prisma.crmTicket.findMany({ where: { customerId: id }, orderBy: { createdAt: 'desc' }, take: 20 }),
      this.prisma.crmActivity.findMany({ where: { customerId: id }, orderBy: { dueAt: 'desc' }, take: 20 }),
    ]);
    return {
      customer: { id: customer.id, code: customer.code, nameAr: customer.nameAr, nameEn: customer.nameEn, phone: customer.phone, address: customer.address, isActive: customer.isActive },
      sales: sales ? { count: sales._count._all, total: (sales._sum.total ?? 0).toString(), lastInvoiceDate: sales._max.invoiceDate } : null,
      invoices,
      visits,
      tickets,
      activities: await this.access.withAssigneeNames(activities),
    };
  }
}
