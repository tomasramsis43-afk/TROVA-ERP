import { Injectable, NotFoundException } from '@nestjs/common';
import { AuthUser } from '../../common/decorators/auth.decorators';
import { repScope } from '../../common/rep-scope';
import { PrismaService } from '../../database/prisma.service';
import { toDate } from '../accounting/dto/journal.dto';
import { Lang, L, Table } from '../reports/export-tables';
import { StopStatus, stopStatus, businessToday } from './visit-plans.service';

const DAY = 86_400_000;
const iso = (d: Date) => d.toISOString().slice(0, 10);

const OUTCOMES: Record<string, [string, string]> = {
  SALE: ['بيع', 'Sale'],
  COLLECTION: ['تحصيل', 'Collection'],
  NO_ORDER: ['بدون طلب', 'No order'],
  SHOP_CLOSED: ['مغلق', 'Closed'],
  NOT_REACHED: ['لم يتم الوصول', 'Not reached'],
};
const PURPOSES: Record<string, [string, string]> = {
  MAINTENANCE: ['صيانة وتغيير شمع', 'Maintenance'],
  INSTALLATION: ['تركيب', 'Installation'],
  COLLECTION: ['تحصيل قسط', 'Installment collection'],
  SALE: ['بيع', 'Sale'],
  COMPLAINT: ['شكوى', 'Complaint'],
  FOLLOW_UP: ['متابعة', 'Follow-up'],
};
const STATUSES: Record<StopStatus, [string, string]> = {
  VISITED: ['تمت', 'Done'],
  PENDING: ['مخططة', 'Planned'],
  MISSED: ['فاتت', 'Missed'],
};

export interface VisitReportRow {
  date: string;
  status: StopStatus;
  planned: boolean;
  purpose: string | null;
  timeWindow: string | null;
  officeNote: string | null;
  outcome: string | null;
  visitNote: string | null;
  visitedAt: Date | null;
  representative: { id: string; code: string; nameAr: string; nameEn: string | null } | null;
}

/** Everything that happened, or was planned to happen, at one customer: logged visits merged with sent plan stops. */
@Injectable()
export class VisitReportService {
  constructor(private readonly prisma: PrismaService) {}

  async customerReport(customerId: string, user: AuthUser, q: { from?: string; to?: string }) {
    const customer = await this.prisma.customer.findUnique({ where: { id: customerId }, select: { id: true, code: true, nameAr: true, nameEn: true, phone: true, address: true } });
    if (!customer) throw new NotFoundException('Customer not found');
    const today = businessToday();
    const from = q.from ? toDate(q.from) : new Date(today.getTime() - 180 * DAY);
    const to = q.to ? toDate(q.to) : new Date(today.getTime() + 30 * DAY);
    const scope = await repScope(this.prisma, user);
    const onlyRep = scope.restricted ? scope.repId : undefined;
    const rep = { select: { id: true, code: true, nameAr: true, nameEn: true } };

    const [visits, stops, next] = await Promise.all([
      this.prisma.routeVisit.findMany({
        where: { customerId, visitDate: { gte: from, lte: to }, ...(onlyRep ? { representativeId: onlyRep } : {}) },
        include: { representative: rep },
        orderBy: [{ visitDate: 'desc' }, { visitedAt: 'desc' }],
        take: 1000,
      }),
      this.prisma.visitPlanItem.findMany({
        where: { customerId, plan: { status: 'SENT', planDate: { gte: from, lte: to }, ...(onlyRep ? { representativeId: onlyRep } : {}) } },
        include: { plan: { select: { planDate: true, representativeId: true, representative: rep } } },
        take: 1000,
      }),
      this.prisma.visitPlanItem.findFirst({
        where: { customerId, plan: { status: 'SENT', planDate: { gte: today }, ...(onlyRep ? { representativeId: onlyRep } : {}) } },
        include: { plan: { select: { planDate: true, representativeId: true, representative: rep } } },
        orderBy: { plan: { planDate: 'asc' } },
      }),
    ]);

    const key = (repId: string, day: Date) => `${repId}|${iso(day)}`;
    const stopByKey = new Map(stops.map((s) => [key(s.plan.representativeId, s.plan.planDate), s]));
    const visitKeys = new Set(visits.map((v) => key(v.representativeId, v.visitDate)));

    const rows: VisitReportRow[] = visits.map((v) => {
      const stop = stopByKey.get(key(v.representativeId, v.visitDate));
      return {
        date: iso(v.visitDate), status: 'VISITED', planned: Boolean(stop), purpose: stop?.purpose ?? null, timeWindow: stop?.timeWindow ?? null,
        officeNote: stop?.note ?? null, outcome: v.outcome, visitNote: v.note, visitedAt: v.visitedAt, representative: v.representative,
      };
    });
    for (const s of stops) {
      if (visitKeys.has(key(s.plan.representativeId, s.plan.planDate))) continue;
      rows.push({
        date: iso(s.plan.planDate), status: stopStatus(false, s.plan.planDate, today), planned: true, purpose: s.purpose, timeWindow: s.timeWindow,
        officeNote: s.note, outcome: null, visitNote: null, visitedAt: null, representative: s.plan.representative,
      });
    }
    rows.sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? 1 : -1));

    const byOutcome: Record<string, number> = {};
    for (const v of visits) byOutcome[v.outcome] = (byOutcome[v.outcome] ?? 0) + 1;
    const planned = rows.filter((r) => r.planned);
    const plannedDue = planned.filter((r) => r.status !== 'PENDING');
    const plannedDone = planned.filter((r) => r.status === 'VISITED').length;
    return {
      customer,
      from: iso(from),
      to: iso(to),
      summary: {
        visits: visits.length,
        byOutcome,
        planned: planned.length,
        plannedDone,
        missed: rows.filter((r) => r.status === 'MISSED').length,
        upcoming: rows.filter((r) => r.status === 'PENDING').length,
        /** Planned stops whose day has come, and the share of them that were visited. */
        completionRate: plannedDue.length ? Math.round((plannedDone / plannedDue.length) * 100) : null,
        lastVisit: visits[0] ? { date: iso(visits[0].visitDate), outcome: visits[0].outcome, representative: visits[0].representative } : null,
        nextPlanned: next ? { date: iso(next.plan.planDate), purpose: next.purpose, timeWindow: next.timeWindow, representative: next.plan.representative } : null,
      },
      rows,
    };
  }

  /** The same report as a flat table for the Excel/PDF exporters. */
  async customerTable(customerId: string, user: AuthUser, q: { from?: string; to?: string }, lang: Lang): Promise<Table> {
    const r = await this.customerReport(customerId, user, q);
    const tr = (pair: [string, string] | undefined, fallback = '') => (pair ? L(lang, pair[0], pair[1]) : fallback);
    const name = (x: { nameAr: string; nameEn: string | null } | null) => (x ? (lang === 'ar' ? x.nameAr : x.nameEn || x.nameAr) : '');
    const s = r.summary;
    return {
      title: `${L(lang, 'تقرير زيارات العميل', 'Customer visit report')}: ${name(r.customer)} (${r.customer.code})`,
      subtitle: [
        `${L(lang, 'الفترة', 'Period')}: ${r.from} → ${r.to}`,
        `${L(lang, 'الزيارات', 'Visits')}: ${s.visits}`,
        `${L(lang, 'المخططة', 'Planned')}: ${s.planned}`,
        `${L(lang, 'فاتت', 'Missed')}: ${s.missed}`,
        s.completionRate === null ? '' : `${L(lang, 'نسبة الالتزام', 'Completion')}: ${s.completionRate}%`,
      ].filter(Boolean).join('  ·  '),
      columns: [
        { key: 'date', header: L(lang, 'التاريخ', 'Date'), width: 12 },
        { key: 'rep', header: L(lang, 'المندوب', 'Representative'), width: 18 },
        { key: 'status', header: L(lang, 'الحالة', 'Status'), width: 10 },
        { key: 'purpose', header: L(lang, 'الغرض', 'Purpose'), width: 18 },
        { key: 'outcome', header: L(lang, 'النتيجة', 'Outcome'), width: 14 },
        { key: 'note', header: L(lang, 'ملاحظات', 'Notes'), width: 36 },
      ],
      rows: r.rows.map((row) => ({
        date: row.date,
        rep: name(row.representative),
        status: tr(STATUSES[row.status]),
        purpose: row.purpose ? tr(PURPOSES[row.purpose], row.purpose) + (row.timeWindow ? ` (${row.timeWindow})` : '') : '',
        outcome: row.outcome ? tr(OUTCOMES[row.outcome], row.outcome) : '',
        note: [row.officeNote, row.visitNote].filter(Boolean).join(' / '),
      })),
    };
  }
}
