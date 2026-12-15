import { businessToday } from '../../common/utils/business-day';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { PartyLedgerService } from '../parties/party-ledger.service';
import { FiltersService } from '../filters/filters.service';
import { RepresentativesService } from '../representatives/representatives.service';
import { VisitPlansService } from '../visit-plans/visit-plans.service';

/**
 * Everything a representative's phone needs to work offline: their customers (with balances and
 * special prices), the product catalogue with unit conversions, and the stock on their van.
 */
@Injectable()
export class SnapshotService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reps: RepresentativesService,
    private readonly ledger: PartyLedgerService,
    private readonly plans: VisitPlansService,
    private readonly filters: FiltersService,
  ) {}

  /**
   * `productsSince` makes the catalogue incremental. The cursor is moved back by this overlap so a row committed just
   * before the previous pull finished is never missed; the phone upserts by id, so repeats are harmless.
   */
  static readonly OVERLAP_MS = 120_000;

  async pull(userId: string, productsSince?: string) {
    // Captured BEFORE reading: the phone stores it as its next cursor, so nothing changed during this read is skipped.
    const asOf = new Date();
    const since = productsSince ? new Date(new Date(productsSince).getTime() - SnapshotService.OVERLAP_MS) : null;
    const profile = await this.reps.forUser(userId);
    const todayDate = businessToday(asOf);
    // Today's plan from the office; its customers are added to the phone's list even when they are off the route.
    const todayPlan = await this.plans.sentPlanFor(profile.id, todayDate);
    const planCustomerIds = todayPlan ? todayPlan.items.map((i) => i.customer.id) : [];
    const customers = await this.prisma.customer.findMany({
      where: {
        isActive: true,
        OR: [
          { representativeId: profile.id },
          ...(profile.routeId ? [{ routeId: profile.routeId }] : []),
          ...(planCustomerIds.length ? [{ id: { in: planCustomerIds } }] : []),
        ],
      },
      select: { id: true, code: true, nameAr: true, nameEn: true, phone: true, address: true, creditLimit: true, routeId: true, routeSequence: true, latitude: true, longitude: true },
      orderBy: [{ routeSequence: { sort: 'asc', nulls: 'last' } }, { code: 'asc' }],
    });
    const ids = customers.map((c) => c.id);
    const [balances, prices, products, visitsToday, contracts, filters, filterModels] = await Promise.all([
      this.ledger.balances('CUSTOMER', ids),
      ids.length ? this.prisma.customerPrice.findMany({ where: { customerId: { in: ids } }, select: { customerId: true, productId: true, price: true } }) : [],
      this.prisma.product.findMany({
        where: since ? { updatedAt: { gt: since } } : { isActive: true },
        select: {
          id: true, isActive: true, code: true, barcode: true, nameAr: true, nameEn: true, baseUnitId: true,
          retailPrice: true, wholesalePrice: true,
          units: { select: { unitId: true, factor: true, barcode: true } },
        },
        orderBy: { code: 'asc' },
      }),
      this.prisma.routeVisit.findMany({ where: { representativeId: profile.id, visitDate: todayDate }, select: { customerId: true, outcome: true } }),
      this.openContracts(ids),
      this.filters.activeUnitsFor(ids),
      this.prisma.filterModel.findMany({
        where: { isActive: true },
        select: { id: true, nameAr: true, nameEn: true, stages: { select: { stageNo: true, nameAr: true, nameEn: true, intervalMonths: true }, orderBy: { stageNo: 'asc' } } },
        orderBy: { createdAt: 'asc' },
      }),
    ]);
    return {
      serverTime: asOf.toISOString(),
      /** FULL replaces the phone's catalogue; DELTA is merged into it (inactive products are removed). */
      productsMode: since ? ('DELTA' as const) : ('FULL' as const),
      representative: {
        id: profile.id,
        code: profile.code,
        nameAr: profile.nameAr,
        nameEn: profile.nameEn,
        routeId: profile.routeId,
        vanWarehouseId: profile.vehicle?.warehouseId ?? null,
        custodyBalance: profile.custodyBalance,
      },
      customers: customers.map((c) => ({ ...c, balance: balances.get(c.id) ?? '0.00' })),
      customerPrices: prices,
      products,
      /** Today's logged visits, so the phone can mark the customers already visited. */
      visitsToday,
      /** The visit plan the office sent for today (null when none). Its stops are in visiting order. */
      todayPlan: todayPlan
        ? {
            id: todayPlan.id,
            planDate: todayPlan.planDate,
            notes: todayPlan.notes,
            items: todayPlan.items.map((i) => ({
              customerId: i.customer.id, sequence: i.sequence, purpose: i.purpose, timeWindow: i.timeWindow, note: i.note,
            })),
          }
        : null,
      /** Open contracts of these customers: unpaid installments to collect and maintenance visits still to do. */
      contracts,
      /** Filters installed at these customers with each cartridge stage's next change, so the technician sees what to bring. */
      filters,
      /** Filter models the technician can install or sell with a contract. */
      filterModels,
      vanStock: profile.vehicleStock.map((s) => ({ productId: s.productId, quantity: s.quantity.toString() })),
    };
  }

  /**
   * The phone's view of its customers' contracts: what is still owed, installment by installment, and the planned
   * maintenance visits with the cartridges each one changes. Settled and cancelled rows are left out.
   */
  private async openContracts(customerIds: string[]) {
    if (!customerIds.length) return [];
    const rows = await this.prisma.contract.findMany({
      where: {
        customerId: { in: customerIds },
        OR: [
          { status: { in: ['ACTIVE', 'DEFAULTED'] }, installments: { some: { status: { in: ['PENDING', 'PARTIAL'] } } } },
          { status: { in: ['ACTIVE', 'COMPLETED', 'DEFAULTED'] }, visits: { some: { status: 'PLANNED' } } },
        ],
      },
      orderBy: { number: 'asc' },
      take: 2000,
      select: {
        id: true, number: true, kind: true, status: true, customerId: true, contractDate: true, months: true, totalValue: true,
        installments: { where: { status: { in: ['PENDING', 'PARTIAL'] } }, orderBy: { sequence: 'asc' }, select: { id: true, sequence: true, dueDate: true, amount: true, paidAmount: true } },
        visits: { where: { status: 'PLANNED' }, orderBy: { sequence: 'asc' }, select: { id: true, sequence: true, plannedDate: true, stageNos: true } },
        customerFilter: { select: { filterModel: { select: { nameAr: true, nameEn: true, stages: { select: { stageNo: true, nameAr: true, nameEn: true, productId: true } } } } } },
      },
    });
    const day = (d: Date) => d.toISOString().slice(0, 10);
    return rows.map((c) => {
      const stages = c.customerFilter?.filterModel.stages ?? [];
      return {
        id: c.id,
        number: c.number,
        kind: c.kind,
        status: c.status,
        customerId: c.customerId,
        contractDate: day(c.contractDate),
        months: c.months,
        totalValue: c.totalValue.toFixed(2),
        filterName: c.customerFilter ? { nameAr: c.customerFilter.filterModel.nameAr, nameEn: c.customerFilter.filterModel.nameEn } : null,
        installments: c.installments.map((i) => ({ id: i.id, sequence: i.sequence, dueDate: day(i.dueDate), amount: i.amount.toFixed(2), paidAmount: i.paidAmount.toFixed(2) })),
        visits: c.visits.map((v) => ({
          id: v.id,
          sequence: v.sequence,
          plannedDate: day(v.plannedDate),
          stages: v.stageNos.map((n) => {
            const s = stages.find((x) => x.stageNo === n);
            return { stageNo: n, nameAr: s?.nameAr ?? String(n), nameEn: s?.nameEn ?? null, productId: s?.productId ?? null };
          }),
        })),
      };
    });
  }
}
