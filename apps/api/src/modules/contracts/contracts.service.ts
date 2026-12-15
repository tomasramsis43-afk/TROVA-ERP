import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Decimal, dec, roundMoney } from '@erp/accounting-engine';
import { AuthUser } from '../../common/decorators/auth.decorators';
import { repScope, servedCustomerWhere } from '../../common/rep-scope';
import { PageParams } from '../../common/utils/pagination';
import { PrismaService } from '../../database/prisma.service';
import { SystemAccountsService } from '../accounting/accounts/system-accounts.service';
import { JournalPostingService, Tx } from '../accounting/journal/journal-posting.service';
import { StockService } from '../inventory/stock.service';
import { AuditService } from '../audit/audit.service';
import { addMonths, isoDay } from '../filters/filter-schedule';
import { PaymentKindDto, ReturnConditionDto } from '../sales/dto/sales.dto';
import { SalesService } from '../sales/sales.service';
import { VoucherTypeDto } from '../treasury/dto/treasury.dto';
import { VouchersService } from '../treasury/vouchers.service';
import { businessToday } from '../visit-plans/visit-plans.service';
import { TerminationChoice, TerminationFacts, defaultChoice, planTermination } from './termination';
import { allocateFifo, installmentStatus, monthlyDueDates, planVisits, splitByWeight, splitEqual } from './contract-math';
import {
  AdjustInstallmentDto, CollectInstallmentDto, ContractDefaultDto, CompleteVisitDto, ContractKindDto, CreateContractDto, RespreadDto, TerminateContractDto,
  TerminationOptionsDto,
} from './dto/contracts.dto';

const day = (s: string) => new Date(`${s.slice(0, 10)}T00:00:00.000Z`);
const money = (d: Decimal) => d.toFixed(2);

const REP = { select: { id: true, code: true, nameAr: true, nameEn: true } } as const;
const DETAIL = {
  customer: { select: { id: true, code: true, nameAr: true, nameEn: true, phone: true, address: true } },
  originRepresentative: REP,
  customerFilter: { include: { filterModel: { select: { id: true, nameAr: true, nameEn: true } } } },
  installments: { orderBy: { sequence: 'asc' as const }, include: { payments: { orderBy: { createdAt: 'asc' as const } } } },
  visits: { orderBy: { sequence: 'asc' as const } },
  termination: true,
} satisfies Prisma.ContractInclude;

type ContractDetail = Prisma.ContractGetPayload<{ include: typeof DETAIL }>;

@Injectable()
export class ContractsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sales: SalesService,
    private readonly vouchers: VouchersService,
    private readonly posting: JournalPostingService,
    private readonly accounts: SystemAccountsService,
    private readonly audit: AuditService,
    private readonly stock: StockService,
  ) {}

  // ---------------------------------------------------------------- create

  async create(dto: CreateContractDto, user: AuthUser) {
    const existing = await this.prisma.contract.findUnique({ where: { idempotencyKey: dto.idempotencyKey }, select: { id: true } });
    if (existing) return this.get(existing.id, user);
    await this.validate(dto, user);

    let created: { id: string };
    try {
      created = dto.kind === ContractKindDto.DEVICE_SALE ? await this.createDeviceSale(dto, user) : await this.createMaintenance(dto, user);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        const winner = await this.prisma.contract.findUnique({ where: { idempotencyKey: dto.idempotencyKey }, select: { id: true } });
        if (winner) return this.get(winner.id, user);
      }
      throw e;
    }
    await this.audit.record({ userId: user.id, action: 'CREATE', entity: 'Contract', entityId: created.id, newData: dto as unknown as Prisma.InputJsonValue });
    return this.get(created.id, user);
  }

  private async validate(dto: CreateContractDto, user: AuthUser) {
    const customer = await this.prisma.customer.findUnique({ where: { id: dto.customerId }, select: { isActive: true } });
    if (!customer || !customer.isActive) throw new BadRequestException('Customer not found or inactive');
    if (dto.origin === 'TECHNICIAN') {
      if (!dto.originRepresentativeId) throw new BadRequestException('Choose the technician who brought the customer');
      const rep = await this.prisma.representative.findUnique({ where: { id: dto.originRepresentativeId }, select: { isActive: true } });
      if (!rep || !rep.isActive) throw new BadRequestException('Technician not found or inactive');
    } else if (dto.originRepresentativeId) {
      throw new BadRequestException('A company contract has no originating technician');
    }
    const down = dec(dto.downPayment ?? '0');
    if (down.gt(0) && !dto.downPaymentAccountId) throw new BadRequestException('Choose where the down payment was received');
    if (dto.firstDueDate && day(dto.firstDueDate) < day(dto.contractDate)) throw new BadRequestException('The first installment cannot be due before the contract date');
    if (dto.kind === ContractKindDto.DEVICE_SALE) {
      if (!dto.warehouseId || !dto.lines?.length) throw new BadRequestException('A device sale needs a warehouse and at least one item');
      if (dto.totalValue || dto.customerFilterId) throw new BadRequestException('A device sale takes its value from the invoice lines');
      if (dto.installFilterModelId) {
        const model = await this.prisma.filterModel.findUnique({ where: { id: dto.installFilterModelId }, select: { isActive: true } });
        if (!model || !model.isActive) throw new BadRequestException('Filter model not found or inactive');
      }
    } else {
      if (!dto.totalValue) throw new BadRequestException('A maintenance contract needs its value');
      if (dto.lines?.length || dto.warehouseId || dto.installFilterModelId) throw new BadRequestException('A maintenance contract has no invoice lines');
      if (!dto.customerFilterId) throw new BadRequestException('Choose the customer filter the contract maintains');
      const unit = await this.prisma.customerFilter.findUnique({ where: { id: dto.customerFilterId }, select: { customerId: true, isActive: true } });
      if (!unit || !unit.isActive || unit.customerId !== dto.customerId) throw new BadRequestException('The filter does not belong to this customer');
      if (down.gt(dto.totalValue)) throw new BadRequestException('The down payment cannot exceed the contract value');
    }
    if (dto.commissionRate && dto.origin !== 'TECHNICIAN') throw new BadRequestException('Only a technician contract earns a commission');
    // A representative can sign only their own customers' contracts.
    const scope = await repScope(this.prisma, user);
    if (scope.restricted && dto.originRepresentativeId !== scope.repId) throw new ForbiddenException('You can only sign contracts as yourself');
  }

  /** The credit sales invoice is posted first (idempotent by key); a retry with the same key completes the contract. */
  private async createDeviceSale(dto: CreateContractDto, user: AuthUser) {
    const invoice = await this.sales.createInvoice(
      {
        idempotencyKey: `contract:${dto.idempotencyKey}`,
        invoiceDate: dto.contractDate.slice(0, 10),
        paymentKind: PaymentKindDto.CREDIT,
        customerId: dto.customerId,
        warehouseId: dto.warehouseId!,
        financialAccountId: dto.downPaymentAccountId,
        paidAmount: dto.downPayment,
        applyVat: dto.applyVat,
        creditOverrideReason: dto.creditOverrideReason,
        note: dto.note ? `Installment contract: ${dto.note}` : 'Installment contract',
        lines: dto.lines!.map((l) => ({ productId: l.productId, quantity: l.quantity, unitPrice: l.unitPrice })),
      },
      user,
    );
    const total = roundMoney(dec(invoice.total.toString()));
    const down = roundMoney(dec(invoice.paidAmount.toString()));
    return this.prisma.$transaction(async (tx) => {
      const linked = await tx.contract.findUnique({ where: { salesInvoiceId: invoice.id }, select: { id: true } });
      if (linked) return linked;
      let customerFilterId: string | null = null;
      if (dto.installFilterModelId) {
        customerFilterId = (await tx.customerFilter.create({
          data: { customerId: dto.customerId, filterModelId: dto.installFilterModelId, installedAt: day(dto.contractDate), createdById: user.id, note: `Contract invoice #${invoice.number}` },
        })).id;
      }
      const contract = await this.insertContract(tx, dto, user, { total, down, salesInvoiceId: invoice.id, customerFilterId });
      await this.accrueCommission(tx, contract, user.id);
      return contract;
    });
  }

  private async createMaintenance(dto: CreateContractDto, user: AuthUser) {
    const total = roundMoney(dec(dto.totalValue!));
    const down = roundMoney(dec(dto.downPayment ?? '0'));
    const date = day(dto.contractDate);
    return this.prisma.$transaction(async (tx) => {
      const contract = await this.insertContract(tx, dto, user, { total, down, salesInvoiceId: null, customerFilterId: dto.customerFilterId! });
      const acc = await this.accounts.resolve(['RECEIVABLES', 'DEFERRED_REVENUE'], tx);
      const { entry } = await this.posting.post(
        {
          entryDate: date,
          description: `Maintenance contract #${contract.number}: deferred revenue`,
          source: 'CONTRACT_DEFERRAL',
          sourceId: contract.id,
          idempotencyKey: `journal:contract-deferral:${contract.id}`,
          createdById: user.id,
          lines: [
            { accountId: acc.RECEIVABLES, debit: total, credit: 0, partyType: 'CUSTOMER', partyId: dto.customerId },
            { accountId: acc.DEFERRED_REVENUE, debit: 0, credit: total },
          ],
        },
        tx,
      );
      let downPaymentVoucherId: string | null = null;
      if (down.gt(0)) {
        const { voucher } = await this.vouchers.createWithinTransaction(
          tx,
          {
            idempotencyKey: `contract:${dto.idempotencyKey}:down`,
            type: VoucherTypeDto.RECEIPT,
            date: dto.contractDate.slice(0, 10),
            amount: money(down),
            financialAccountId: dto.downPaymentAccountId!,
            partyType: 'CUSTOMER',
            partyId: dto.customerId,
            representativeId: await this.custodyOwner(tx, dto.downPaymentAccountId!),
            description: `Down payment, maintenance contract #${contract.number}`,
          },
          user.id,
        );
        downPaymentVoucherId = voucher.id;
      }
      await tx.contract.update({ where: { id: contract.id }, data: { deferralEntryId: entry.id, downPaymentVoucherId } });
      await this.planMaintenanceVisits(tx, contract.id, dto.customerFilterId!, date, dto.months, total);
      await this.accrueCommission(tx, contract, user.id);
      return contract;
    });
  }

  private async insertContract(
    tx: Tx,
    dto: CreateContractDto,
    user: AuthUser,
    v: { total: Decimal; down: Decimal; salesInvoiceId: string | null; customerFilterId: string | null },
  ) {
    const financed = roundMoney(v.total.minus(v.down));
    const contractDate = day(dto.contractDate);
    const firstDue = dto.firstDueDate ? day(dto.firstDueDate) : addMonths(contractDate, 1);
    const rate = dto.origin === 'TECHNICIAN' ? dec(dto.commissionRate ?? (await this.defaultCommissionPercent(tx))) : null;
    const contract = await tx.contract.create({
      data: {
        kind: dto.kind,
        status: financed.gt(0) ? 'ACTIVE' : 'COMPLETED',
        customerId: dto.customerId,
        origin: dto.origin,
        originRepresentativeId: dto.originRepresentativeId ?? null,
        contractDate,
        totalValue: money(v.total),
        downPayment: money(v.down),
        financedAmount: money(financed),
        months: dto.months,
        firstDueDate: firstDue,
        customerFilterId: v.customerFilterId,
        commissionRate: rate ? rate.toFixed(2) : null,
        commissionAmount: rate ? money(roundMoney(v.total.times(rate).div(100))) : '0',
        salesInvoiceId: v.salesInvoiceId,
        idempotencyKey: dto.idempotencyKey,
        note: dto.note?.trim() || null,
        createdById: user.id,
      },
    });
    if (financed.gt(0)) {
      const amounts = splitEqual(financed, dto.months);
      const dates = monthlyDueDates(firstDue, dto.months);
      await tx.contractInstallment.createMany({
        data: amounts.map((a, i) => ({ contractId: contract.id, sequence: i + 1, dueDate: dates[i], amount: money(a) })),
      });
    }
    return contract;
  }

  /** Visits over the contract period from the filter's stage schedule; the value is shared by the cartridges' selling prices. */
  private async planMaintenanceVisits(tx: Tx, contractId: string, customerFilterId: string, start: Date, months: number, total: Decimal) {
    const unit = await tx.customerFilter.findUniqueOrThrow({
      where: { id: customerFilterId },
      include: { filterModel: { include: { stages: { include: { product: { select: { retailPrice: true } } } } } } },
    });
    const latest = await tx.filterStageChange.groupBy({ by: ['stageNo'], where: { customerFilterId }, _max: { changedAt: true } });
    const last = new Map(latest.map((l) => [l.stageNo, l._max.changedAt!]));
    const stages = unit.filterModel.stages.map((s) => {
      const from = last.get(s.stageNo);
      return { stageNo: s.stageNo, intervalMonths: s.intervalMonths, nextDue: addMonths(from && from > unit.installedAt ? from : unit.installedAt, s.intervalMonths) };
    });
    const visits = planVisits(stages, start, months);
    if (!visits.length) throw new BadRequestException('No cartridge falls due during the contract period; lengthen it or check the filter model');
    const price = new Map(unit.filterModel.stages.map((s) => [s.stageNo, dec(s.product?.retailPrice?.toString() ?? '0')]));
    const weights = visits.map((v) => v.stageNos.reduce((a, n) => a.plus(price.get(n) ?? 0), new Decimal(0)));
    const values = splitByWeight(total, weights.some((w) => w.gt(0)) ? weights : visits.map((v) => v.stageNos.length));
    await tx.contractVisit.createMany({
      data: visits.map((v, i) => ({
        contractId, sequence: i + 1, plannedDate: day(v.date), customerFilterId, stageNos: v.stageNos, allocatedValue: money(values[i]),
      })),
    });
  }

  private async accrueCommission(tx: Tx, contract: { id: string; number: number; originRepresentativeId: string | null; commissionAmount: Prisma.Decimal; contractDate: Date }, actorId: string) {
    const amount = dec(contract.commissionAmount.toString());
    if (!contract.originRepresentativeId || amount.lte(0)) return;
    const acc = await this.accounts.resolve(['COMMISSION_EXPENSE', 'ACCRUED_LIABILITIES'], tx);
    const { entry } = await this.posting.post(
      {
        entryDate: contract.contractDate,
        description: `Commission, contract #${contract.number}`,
        source: 'CONTRACT_COMMISSION',
        sourceId: contract.id,
        idempotencyKey: `journal:contract-commission:${contract.id}`,
        createdById: actorId,
        lines: [
          { accountId: acc.COMMISSION_EXPENSE, debit: amount, credit: 0 },
          { accountId: acc.ACCRUED_LIABILITIES, debit: 0, credit: amount },
        ],
      },
      tx,
    );
    await tx.commissionEntry.create({
      data: {
        representativeId: contract.originRepresentativeId,
        sourceKey: `CONTRACT:${contract.id}`,
        sourceType: 'CONTRACT',
        sourceId: contract.id,
        amount: money(amount),
        journalEntryId: entry.id,
      },
    });
  }

  private async defaultCommissionPercent(tx: Tx): Promise<string> {
    const s = await tx.setting.findFirst({ where: { key: 'contracts.commissionPercent' } });
    const v = Number(s?.value);
    return Number.isFinite(v) && v >= 0 && v <= 100 ? String(v) : '0';
  }

  /** A receipt into a technician's custody box is recorded as that technician's collection. */
  private async custodyOwner(tx: Tx, financialAccountId: string): Promise<string | undefined> {
    const rep = await tx.representative.findFirst({ where: { financialAccountId }, select: { id: true } });
    return rep?.id;
  }

  // ---------------------------------------------------------------- scope

  /**
   * What a restricted technician may see and act on: the contracts they brought in, and the contracts of the customers
   * they serve (assigned to them, on their route, or on the plan the office sent them for today), the same customers
   * their phone lists. Null when the user is not restricted.
   */
  private async scopeWhere(user: AuthUser): Promise<Prisma.ContractWhereInput | null> {
    const scope = await repScope(this.prisma, user);
    if (!scope.restricted) return null;
    return { OR: [{ originRepresentativeId: scope.repId }, { customer: await servedCustomerWhere(this.prisma, scope, businessToday()) }] };
  }

  private async assertInScope(user: AuthUser, contractId: string): Promise<void> {
    const where = await this.scopeWhere(user);
    if (!where) return;
    if (!(await this.prisma.contract.count({ where: { AND: [{ id: contractId }, where] } }))) {
      throw new ForbiddenException("You can only access your own customers' contracts");
    }
  }

  // ---------------------------------------------------------------- read

  async list(p: PageParams, f: { status?: string; kind?: string; customerId?: string; representativeId?: string }, user: AuthUser) {
    const scoped = await this.scopeWhere(user);
    const where: Prisma.ContractWhereInput = {
      AND: scoped ? [scoped] : [],
      ...(f.status ? { status: f.status as Prisma.EnumContractStatusFilter['equals'] } : {}),
      ...(f.kind ? { kind: f.kind as Prisma.EnumContractKindFilter['equals'] } : {}),
      ...(f.customerId ? { customerId: f.customerId } : {}),
      ...(f.representativeId ? { originRepresentativeId: f.representativeId } : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.contract.count({ where }),
      this.prisma.contract.findMany({
        where,
        orderBy: { number: 'desc' },
        skip: p.skip,
        take: p.pageSize,
        include: {
          customer: { select: { id: true, code: true, nameAr: true, nameEn: true, phone: true } },
          originRepresentative: REP,
          installments: { select: { amount: true, paidAmount: true, dueDate: true, status: true } },
        },
      }),
    ]);
    const today = businessToday();
    return {
      total,
      page: p.page,
      pageSize: p.pageSize,
      items: rows.map(({ installments, ...c }) => ({ ...this.header(c), ...this.money(c, installments, today) })),
    };
  }

  async get(id: string, user: AuthUser) {
    const c = await this.prisma.contract.findUnique({ where: { id }, include: DETAIL });
    if (!c) throw new NotFoundException('Contract not found');
    await this.assertInScope(user, id);
    return this.detail(c);
  }

  /** Installments due on or before `until` (overdue first) on active contracts, for collection follow-up. */
  async dueInstallments(until: string | undefined, user: AuthUser) {
    const scoped = await this.scopeWhere(user);
    const today = businessToday();
    const limit = until ? day(until) : addMonths(today, 0);
    const rows = await this.prisma.contractInstallment.findMany({
      where: {
        status: { in: ['PENDING', 'PARTIAL'] },
        dueDate: { lte: limit },
        contract: { status: { in: ['ACTIVE', 'DEFAULTED'] }, ...(scoped ?? {}) },
      },
      orderBy: [{ dueDate: 'asc' }, { sequence: 'asc' }],
      take: 500,
      include: {
        contract: {
          select: {
            id: true, number: true, kind: true, months: true,
            customer: { select: { id: true, code: true, nameAr: true, nameEn: true, phone: true, address: true } },
            originRepresentative: REP,
          },
        },
      },
    });
    return {
      until: isoDay(limit),
      rows: rows.map((r) => ({
        id: r.id,
        sequence: r.sequence,
        dueDate: isoDay(r.dueDate),
        amount: r.amount.toFixed(2),
        paidAmount: r.paidAmount.toFixed(2),
        open: money(dec(r.amount.toString()).minus(r.paidAmount.toString())),
        overdue: r.dueDate < today,
        contract: r.contract,
      })),
    };
  }

  async dueVisits(until: string | undefined, user: AuthUser) {
    const scoped = await this.scopeWhere(user);
    const today = businessToday();
    const limit = until ? day(until) : addMonths(today, 0);
    const rows = await this.prisma.contractVisit.findMany({
      where: { status: 'PLANNED', plannedDate: { lte: limit }, contract: { status: { in: ['ACTIVE', 'COMPLETED', 'DEFAULTED'] }, ...(scoped ?? {}) } },
      orderBy: [{ plannedDate: 'asc' }],
      take: 500,
      include: {
        contract: { select: { id: true, number: true, customer: { select: { id: true, code: true, nameAr: true, nameEn: true, phone: true, address: true } } } },
        customerFilter: { include: { filterModel: { include: { stages: { select: { stageNo: true, nameAr: true, nameEn: true } } } } } },
      },
    });
    return {
      until: isoDay(limit),
      rows: rows.map((v) => ({
        id: v.id,
        sequence: v.sequence,
        plannedDate: isoDay(v.plannedDate),
        overdue: v.plannedDate < today,
        stages: v.stageNos.map((n) => v.customerFilter?.filterModel.stages.find((s) => s.stageNo === n) ?? { stageNo: n, nameAr: `${n}`, nameEn: null }),
        allocatedValue: v.allocatedValue.toFixed(2),
        contract: v.contract,
        filter: v.customerFilter ? { id: v.customerFilter.id, model: { nameAr: v.customerFilter.filterModel.nameAr, nameEn: v.customerFilter.filterModel.nameEn } } : null,
      })),
    };
  }

  private header(c: Prisma.ContractGetPayload<{ include: { customer: { select: { id: true; code: true; nameAr: true; nameEn: true; phone: true } }; originRepresentative: typeof REP } }>) {
    return {
      id: c.id,
      number: c.number,
      kind: c.kind,
      status: c.status,
      origin: c.origin,
      contractDate: isoDay(c.contractDate),
      months: c.months,
      firstDueDate: isoDay(c.firstDueDate),
      totalValue: c.totalValue.toFixed(2),
      downPayment: c.downPayment.toFixed(2),
      financedAmount: c.financedAmount.toFixed(2),
      commissionRate: c.commissionRate?.toFixed(2) ?? null,
      commissionAmount: c.commissionAmount.toFixed(2),
      salesInvoiceId: c.salesInvoiceId,
      note: c.note,
      customer: c.customer,
      originRepresentative: c.originRepresentative,
    };
  }

  private money(c: { downPayment: Prisma.Decimal; totalValue: Prisma.Decimal; status: string }, inst: { amount: Prisma.Decimal; paidAmount: Prisma.Decimal; dueDate: Date; status: string }[], today: Date) {
    const live = inst.filter((i) => i.status !== 'CANCELLED');
    const paidInst = live.reduce((a, i) => a.plus(i.paidAmount.toString()), new Decimal(0));
    const unpaid = live.reduce((a, i) => a.plus(dec(i.amount.toString()).minus(i.paidAmount.toString())), new Decimal(0));
    const overdue = live
      .filter((i) => i.dueDate < today && i.status !== 'PAID')
      .reduce((a, i) => a.plus(dec(i.amount.toString()).minus(i.paidAmount.toString())), new Decimal(0));
    const next = live.filter((i) => i.status !== 'PAID').sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime())[0];
    return {
      paid: money(dec(c.downPayment.toString()).plus(paidInst)),
      unpaid: money(unpaid),
      overdue: money(overdue),
      nextDue: next ? { dueDate: isoDay(next.dueDate), amount: money(dec(next.amount.toString()).minus(next.paidAmount.toString())) } : null,
    };
  }

  private detail(c: ContractDetail) {
    const today = businessToday();
    const delivered = c.visits.filter((v) => v.status === 'DONE').reduce((a, v) => a.plus(v.allocatedValue.toString()), new Decimal(0));
    return {
      ...this.header(c),
      ...this.money(c, c.installments, today),
      customer: c.customer,
      filter: c.customerFilter
        ? { id: c.customerFilter.id, serialNo: c.customerFilter.serialNo, installedAt: isoDay(c.customerFilter.installedAt), model: c.customerFilter.filterModel }
        : null,
      deliveredValue: c.kind === 'MAINTENANCE' ? money(delivered) : null,
      installments: c.installments.map((i) => ({
        id: i.id,
        sequence: i.sequence,
        dueDate: isoDay(i.dueDate),
        amount: i.amount.toFixed(2),
        paidAmount: i.paidAmount.toFixed(2),
        status: i.status,
        overdue: i.status !== 'PAID' && i.status !== 'CANCELLED' && i.dueDate < today,
        isAdjusted: i.isAdjusted,
        payments: i.payments.map((p) => ({ voucherId: p.voucherId, amount: p.amount.toFixed(2), at: p.createdAt })),
      })),
      visits: c.visits.map((v) => ({
        id: v.id,
        sequence: v.sequence,
        plannedDate: isoDay(v.plannedDate),
        stageNos: v.stageNos,
        allocatedValue: v.allocatedValue.toFixed(2),
        status: v.status,
        doneAt: v.doneAt ? isoDay(v.doneAt) : null,
        representativeId: v.representativeId,
        /** Where the cartridges came from, and the entry booking their cost (null when none moved). */
        stockWarehouseId: v.stockWarehouseId,
        costEntryId: v.costEntryId,
        overdue: v.status === 'PLANNED' && v.plannedDate < today,
      })),
      termination: c.termination
        ? {
            ...c.termination,
            terminationDate: isoDay(c.termination.terminationDate),
            paidAmount: c.termination.paidAmount.toFixed(2),
            deduction: c.termination.deduction.toFixed(2),
            refundAmount: c.termination.refundAmount.toFixed(2),
            unpaidAmount: c.termination.unpaidAmount.toFixed(2),
            cancelledAmount: c.termination.cancelledAmount.toFixed(2),
            writtenOffAmount: c.termination.writtenOffAmount.toFixed(2),
            commissionReversed: c.termination.commissionReversed.toFixed(2),
          }
        : null,
    };
  }

  // ---------------------------------------------------------------- collect

  /** Collects a payment against the contract; it settles the earliest open installments first. */
  async collect(id: string, dto: CollectInstallmentDto, user: AuthUser) {
    const scope = await repScope(this.prisma, user);
    if (scope.restricted && dto.representativeId !== scope.repId) throw new ForbiddenException('A technician collects into their own custody');
    const prior = await this.prisma.voucher.findUnique({ where: { idempotencyKey: dto.idempotencyKey }, select: { id: true } });
    if (prior) return this.get(id, user);
    await this.assertInScope(user, id);
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Contract" WHERE "id" = ${id} FOR UPDATE`;
      const c = await tx.contract.findUnique({ where: { id }, include: { installments: true } });
      if (!c) throw new NotFoundException('Contract not found');
      if (c.status === 'CANCELLED') throw new BadRequestException('This contract was cancelled');
      const open = c.installments.filter((i) => i.status === 'PENDING' || i.status === 'PARTIAL');
      let allocations: { id: string; amount: Decimal }[];
      try {
        allocations = allocateFifo(open.map((i) => ({ id: i.id, sequence: i.sequence, amount: i.amount.toString(), paidAmount: i.paidAmount.toString() })), dto.amount);
      } catch (e) {
        if (e instanceof RangeError) throw new BadRequestException('The amount is more than what is still owed on this contract');
        throw e;
      }
      const { voucher } = await this.vouchers.createWithinTransaction(
        tx,
        {
          idempotencyKey: dto.idempotencyKey,
          type: VoucherTypeDto.RECEIPT,
          date: dto.date.slice(0, 10),
          amount: dto.amount,
          financialAccountId: dto.financialAccountId,
          partyType: 'CUSTOMER',
          partyId: c.customerId,
          representativeId: dto.representativeId ?? (await this.custodyOwner(tx, dto.financialAccountId)),
          description: `Installment, contract #${c.number}${dto.note ? `: ${dto.note}` : ''}`,
        },
        user.id,
      );
      for (const a of allocations) {
        const inst = open.find((i) => i.id === a.id)!;
        const paid = dec(inst.paidAmount.toString()).plus(a.amount);
        await tx.contractInstallmentPayment.create({ data: { installmentId: a.id, voucherId: voucher.id, amount: money(a.amount) } });
        await tx.contractInstallment.update({ where: { id: a.id }, data: { paidAmount: money(paid), status: installmentStatus(inst.amount.toString(), paid) } });
      }
      const stillOpen = await tx.contractInstallment.count({ where: { contractId: id, status: { in: ['PENDING', 'PARTIAL'] } } });
      if (stillOpen === 0 && c.status !== 'COMPLETED') await tx.contract.update({ where: { id }, data: { status: 'COMPLETED' } });
    });
    return this.get(id, user);
  }

  // ---------------------------------------------------------------- schedule edits

  /** Changes one unpaid installment; a new amount moves the difference onto the later unpaid installments, so the total stays the same. */
  async adjustInstallment(installmentId: string, dto: AdjustInstallmentDto, user: AuthUser) {
    if (!dto.amount && !dto.dueDate) throw new BadRequestException('Nothing to change');
    const contractId = await this.prisma.$transaction(async (tx) => {
      const inst = await tx.contractInstallment.findUnique({ where: { id: installmentId } });
      if (!inst) throw new NotFoundException('Installment not found');
      await tx.$queryRaw`SELECT "id" FROM "Contract" WHERE "id" = ${inst.contractId} FOR UPDATE`;
      const c = await tx.contract.findUniqueOrThrow({ where: { id: inst.contractId }, include: { installments: { orderBy: { sequence: 'asc' } } } });
      if (c.status !== 'ACTIVE' && c.status !== 'DEFAULTED') throw new BadRequestException('Only an active contract can be rescheduled');
      const fresh = c.installments.find((i) => i.id === installmentId)!;
      if (fresh.status === 'PAID' || fresh.status === 'CANCELLED') throw new BadRequestException('A paid installment cannot be changed');
      const data: Prisma.ContractInstallmentUpdateInput = { isAdjusted: true };
      if (dto.dueDate) {
        if (day(dto.dueDate) < c.contractDate) throw new BadRequestException('An installment cannot be due before the contract date');
        data.dueDate = day(dto.dueDate);
      }
      if (dto.amount) {
        if (fresh.status !== 'PENDING') throw new BadRequestException('Only the date of a partly paid installment can change');
        const later = c.installments.filter((i) => i.sequence > fresh.sequence && i.status === 'PENDING');
        if (!later.length) throw new BadRequestException('There is no later unpaid installment to take the difference; use re-spread instead');
        const diff = dec(fresh.amount.toString()).minus(dto.amount);
        const laterTotal = later.reduce((a, i) => a.plus(i.amount.toString()), new Decimal(0)).plus(diff);
        if (laterTotal.lt(later.length * 0.01)) throw new BadRequestException('The later installments cannot absorb this amount');
        const spread = splitEqual(laterTotal, later.length);
        for (const [k, i] of later.entries()) {
          await tx.contractInstallment.update({ where: { id: i.id }, data: { amount: money(spread[k]), isAdjusted: true } });
        }
        data.amount = money(roundMoney(dec(dto.amount)));
      }
      await tx.contractInstallment.update({ where: { id: installmentId }, data });
      await this.assertScheduleSum(tx, c.id, c.financedAmount);
      return c.id;
    });
    await this.audit.record({ userId: user.id, action: 'UPDATE', entity: 'ContractInstallment', entityId: installmentId, newData: dto as unknown as Prisma.InputJsonValue, reason: dto.reason });
    return this.get(contractId, user);
  }

  /** Flags an active contract as defaulted, or a defaulted one (not one ended by termination) as active again. */
  async setDefaulted(id: string, dto: ContractDefaultDto, user: AuthUser) {
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Contract" WHERE "id" = ${id} FOR UPDATE`;
      const c = await tx.contract.findUnique({ where: { id }, include: { termination: { select: { id: true } } } });
      if (!c) throw new NotFoundException('Contract not found');
      const target = dto.defaulted ? 'DEFAULTED' : 'ACTIVE';
      if (c.status === target) return false;
      if (dto.defaulted && c.status !== 'ACTIVE') throw new BadRequestException('Only an active contract can be marked as defaulted');
      if (!dto.defaulted && (c.status !== 'DEFAULTED' || c.termination)) throw new BadRequestException('Only a defaulted contract that was not terminated can be reactivated');
      await tx.contract.update({ where: { id }, data: { status: target } });
      return true;
    });
    if (updated) await this.audit.record({ userId: user.id, action: 'UPDATE', entity: 'Contract', entityId: id, newData: { status: dto.defaulted ? 'DEFAULTED' : 'ACTIVE' }, reason: dto.reason });
    return this.get(id, user);
  }

  /** Spreads everything still unpaid equally over a new number of months. Paid amounts never move. */
  async respread(id: string, dto: RespreadDto, user: AuthUser) {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Contract" WHERE "id" = ${id} FOR UPDATE`;
      const c = await tx.contract.findUnique({ where: { id }, include: { installments: { orderBy: { sequence: 'asc' } } } });
      if (!c) throw new NotFoundException('Contract not found');
      if (c.status !== 'ACTIVE' && c.status !== 'DEFAULTED') throw new BadRequestException('Only an active contract can be rescheduled');
      const open = c.installments.filter((i) => i.status === 'PENDING' || i.status === 'PARTIAL');
      const unpaid = open.reduce((a, i) => a.plus(dec(i.amount.toString()).minus(i.paidAmount.toString())), new Decimal(0));
      if (unpaid.lte(0)) throw new BadRequestException('Nothing is left to pay');
      // A partly paid installment is closed at what was paid; the rest of it joins the new schedule.
      for (const i of open) {
        if (i.status === 'PARTIAL') await tx.contractInstallment.update({ where: { id: i.id }, data: { amount: i.paidAmount.toFixed(2), status: 'PAID', isAdjusted: true } });
      }
      await tx.contractInstallment.deleteMany({ where: { id: { in: open.filter((i) => i.status === 'PENDING').map((i) => i.id) } } });
      const nextSeq = Math.max(0, ...c.installments.map((i) => i.sequence)) + 1;
      const today = businessToday();
      const first = dto.firstDueDate ? day(dto.firstDueDate) : addMonths(today, 1);
      if (first < c.contractDate) throw new BadRequestException('An installment cannot be due before the contract date');
      const amounts = splitEqual(unpaid, dto.months);
      const dates = monthlyDueDates(first, dto.months);
      await tx.contractInstallment.createMany({
        data: amounts.map((a, k) => ({ contractId: id, sequence: nextSeq + k, dueDate: dates[k], amount: money(a), isAdjusted: true })),
      });
      await this.assertScheduleSum(tx, id, c.financedAmount);
    });
    await this.audit.record({ userId: user.id, action: 'UPDATE', entity: 'Contract', entityId: id, newData: { respread: dto.months, firstDueDate: dto.firstDueDate ?? null }, reason: dto.reason });
    return this.get(id, user);
  }

  private async assertScheduleSum(tx: Tx, contractId: string, financed: Prisma.Decimal) {
    const rows = await tx.contractInstallment.findMany({ where: { contractId, status: { not: 'CANCELLED' } }, select: { amount: true } });
    const sum = rows.reduce((a, r) => a.plus(r.amount.toString()), new Decimal(0));
    if (!sum.eq(financed.toString())) throw new ConflictException(`The schedule no longer adds up to the financed amount (${sum.toFixed(2)} vs ${financed.toFixed(2)})`);
  }

  // ---------------------------------------------------------------- maintenance visits

  /** Confirms a maintenance visit: records the cartridge changes and moves the visit's value from deferred revenue to sales. */
  async completeVisit(visitId: string, dto: CompleteVisitDto, user: AuthUser) {
    // A technician confirms only visits on their own customers' contracts, and always as themselves.
    const scope = await repScope(this.prisma, user);
    if (scope.restricted) {
      if (dto.representativeId && dto.representativeId !== scope.repId) throw new ForbiddenException('A technician confirms visits as themselves');
      if (dto.warehouseId || dto.skipStock) throw new ForbiddenException("A technician's cartridges always come from their own van");
      dto = { ...dto, representativeId: scope.repId };
      const visit = await this.prisma.contractVisit.findUnique({ where: { id: visitId }, select: { contractId: true } });
      if (!visit) throw new NotFoundException('Visit not found');
      await this.assertInScope(user, visit.contractId);
    }
    const contractId = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "ContractVisit" WHERE "id" = ${visitId} FOR UPDATE`;
      const v = await tx.contractVisit.findUnique({ where: { id: visitId }, include: { contract: true } });
      if (!v) throw new NotFoundException('Visit not found');
      if (v.status !== 'PLANNED') throw new BadRequestException('This visit is already closed');
      if (v.contract.status === 'CANCELLED') throw new BadRequestException('This contract was cancelled');
      const doneAt = day(dto.doneAt);
      if (doneAt < v.contract.contractDate) throw new BadRequestException('A visit cannot be done before the contract date');
      if (doneAt > businessToday()) throw new BadRequestException('A visit cannot be confirmed for a future day');
      const rep = dto.representativeId
        ? await tx.representative.findUnique({ where: { id: dto.representativeId }, select: { id: true, vehicle: { select: { warehouseId: true } } } })
        : null;
      if (dto.representativeId && !rep) throw new BadRequestException('Technician not found');
      const value = dec(v.allocatedValue.toString());
      let revenueEntryId: string | null = null;
      if (value.gt(0)) {
        const acc = await this.accounts.resolve(['DEFERRED_REVENUE', 'SALES'], tx);
        const { entry } = await this.posting.post(
          {
            entryDate: doneAt,
            description: `Maintenance visit ${v.sequence}, contract #${v.contract.number}`,
            source: 'CONTRACT_VISIT',
            sourceId: v.id,
            idempotencyKey: `journal:contract-visit:${v.id}`,
            createdById: user.id,
            lines: [
              { accountId: acc.DEFERRED_REVENUE, debit: value, credit: 0 },
              { accountId: acc.SALES, debit: 0, credit: value },
            ],
          },
          tx,
        );
        revenueEntryId = entry.id;
      }
      if (v.customerFilterId && v.stageNos.length) {
        await tx.filterStageChange.createMany({
          data: v.stageNos.map((stageNo) => ({
            customerFilterId: v.customerFilterId!, stageNo, changedAt: doneAt, representativeId: dto.representativeId ?? null,
            note: dto.note?.trim() || `Contract #${v.contract.number}, visit ${v.sequence}`, createdById: user.id,
          })),
        });
      }
      // The cartridges changed leave stock: the office's chosen warehouse, else the technician's van.
      if (dto.skipStock && dto.warehouseId) throw new BadRequestException('Choose a warehouse or skip the stock, not both');
      const warehouseId = dto.skipStock ? null : dto.warehouseId ?? rep?.vehicle?.warehouseId ?? null;
      const costEntryId = warehouseId ? await this.issueCartridges(tx, v, warehouseId, doneAt, user.id) : null;
      await tx.contractVisit.update({
        where: { id: visitId },
        data: { status: 'DONE', doneAt, representativeId: dto.representativeId ?? null, revenueEntryId, stockWarehouseId: warehouseId, costEntryId },
      });
      return v.contractId;
    });
    await this.audit.record({ userId: user.id, action: 'UPDATE', entity: 'ContractVisit', entityId: visitId, newData: dto as unknown as Prisma.InputJsonValue });
    return this.get(contractId, user);
  }

  /**
   * One cartridge per changed stage whose filter stage names a catalogue product, at the current average cost:
   * cost of sales against inventory (or van stock for a vehicle). Stock may not go negative: load the van first.
   */
  private async issueCartridges(
    tx: Tx,
    v: { id: string; sequence: number; customerFilterId: string | null; stageNos: number[]; contract: { number: number } },
    warehouseId: string,
    doneAt: Date,
    actorId: string,
  ): Promise<string | null> {
    if (!v.customerFilterId || !v.stageNos.length) return null;
    const unit = await tx.customerFilter.findUniqueOrThrow({
      where: { id: v.customerFilterId },
      select: { filterModel: { select: { stages: { where: { stageNo: { in: v.stageNos }, productId: { not: null } }, select: { stageNo: true, productId: true } } } } },
    });
    const items = unit.filterModel.stages.sort((a, b) => a.stageNo - b.stageNo);
    if (!items.length) return null;
    const warehouse = await tx.warehouse.findUnique({ where: { id: warehouseId }, select: { type: true, isActive: true } });
    if (!warehouse || !warehouse.isActive) throw new BadRequestException('Warehouse not found or inactive');
    await this.stock.lockBalances(tx, items.map((i) => ({ warehouseId, productId: i.productId! })));
    let cost = new Decimal(0);
    for (const i of items) {
      const r = await this.stock.apply(tx, {
        type: 'SALE_OUT',
        direction: 'OUT',
        warehouseId,
        productId: i.productId!,
        quantity: new Decimal(1),
        movementDate: doneAt,
        source: 'CONTRACT_VISIT',
        sourceId: v.id,
        idempotencyKey: `contract-visit:${v.id}:stage:${i.stageNo}`,
        note: `Contract #${v.contract.number}, visit ${v.sequence}, stage ${i.stageNo}`,
        createdById: actorId,
      });
      cost = cost.plus(dec(r.movement.unitCost.toString()));
    }
    const value = roundMoney(cost);
    if (value.lte(0)) return null;
    const acc = await this.accounts.resolve(['COGS', 'INVENTORY', 'VEHICLE_STOCK'], tx);
    const { entry } = await this.posting.post(
      {
        entryDate: doneAt,
        description: `Cartridges, contract #${v.contract.number} visit ${v.sequence}`,
        source: 'CONTRACT_VISIT',
        sourceId: v.id,
        idempotencyKey: `journal:contract-visit-cost:${v.id}`,
        createdById: actorId,
        lines: [
          { accountId: acc.COGS, debit: value, credit: 0 },
          { accountId: warehouse.type === 'VEHICLE' ? acc.VEHICLE_STOCK : acc.INVENTORY, debit: 0, credit: value },
        ],
      },
      tx,
    );
    return entry.id;
  }

  // ---------------------------------------------------------------- early termination (ADR 0002, 5B)

  private async terminationFacts(tx: Tx | PrismaService, id: string) {
    const c = await tx.contract.findUnique({ where: { id }, include: { installments: true, visits: true, termination: { select: { id: true } } } });
    if (!c) throw new NotFoundException('Contract not found');
    const live = c.installments.filter((i) => i.status !== 'CANCELLED');
    const paid = live.reduce((a, i) => a.plus(i.paidAmount.toString()), dec(c.downPayment.toString()));
    const unpaid = live.reduce((a, i) => a.plus(dec(i.amount.toString()).minus(i.paidAmount.toString())), new Decimal(0));
    const delivered = c.visits.filter((v) => v.status === 'DONE').reduce((a, v) => a.plus(v.allocatedValue.toString()), new Decimal(0));
    const fee = await tx.setting.findFirst({ where: { key: 'contracts.terminationFeePercent' } });
    const feeValue = Number(fee?.value);
    const facts: TerminationFacts = {
      kind: c.kind,
      total: c.totalValue.toString(),
      paid,
      unpaid,
      delivered,
      commission: c.commissionAmount.toString(),
      feePercent: Number.isFinite(feeValue) && feeValue >= 0 && feeValue <= 100 ? String(feeValue) : '10',
    };
    return { c, facts };
  }

  private choice(kind: TerminationFacts['kind'], o: TerminationOptionsDto): TerminationChoice {
    const base = defaultChoice(kind, o.deviceReturned ?? kind === 'DEVICE_SALE');
    return {
      refundPolicy: o.refundPolicy ?? base.refundPolicy,
      deduction: o.deduction,
      deviceReturned: o.deviceReturned ?? base.deviceReturned,
      unpaidPolicy: o.unpaidPolicy ?? base.unpaidPolicy,
      commissionPolicy: o.commissionPolicy ?? base.commissionPolicy,
    };
  }

  private plan(facts: TerminationFacts, choice: TerminationChoice) {
    try {
      return planTermination(facts, choice);
    } catch (e) {
      if (e instanceof RangeError) throw new BadRequestException(e.message);
      throw e;
    }
  }

  /** The numbers of an early termination for the chosen options (the usual ones when none are given). Posts nothing. */
  async terminationPreview(id: string, o: TerminationOptionsDto) {
    const { c, facts } = await this.terminationFacts(this.prisma, id);
    const p = this.plan(facts, this.choice(c.kind, o));
    return {
      contractId: c.id,
      kind: c.kind,
      status: c.status,
      total: c.totalValue.toFixed(2),
      delivered: money(dec(facts.delivered)),
      feePercent: String(facts.feePercent),
      commission: c.commissionAmount.toFixed(2),
      refundPolicy: p.refundPolicy,
      deviceReturned: p.deviceReturned,
      unpaidPolicy: p.unpaidPolicy,
      commissionPolicy: p.commissionPolicy,
      paid: money(p.paid),
      suggestedDeduction: money(p.suggestedDeduction),
      deduction: money(p.deduction),
      refund: money(p.refund),
      kept: money(p.kept),
      unpaid: money(p.unpaid),
      cancelled: money(p.cancelled),
      keptAsDebt: money(p.keptAsDebt),
      writtenOff: money(p.writtenOff),
      commissionReversed: money(p.commissionReversed),
    };
  }

  async terminate(id: string, dto: TerminateContractDto, user: AuthUser) {
    const first = await this.terminationFacts(this.prisma, id);
    if (first.c.termination) return this.get(id, user);
    if (first.c.status === 'CANCELLED') throw new BadRequestException('This contract is already closed');
    const choice = this.choice(first.c.kind, dto);
    const plan = this.plan(first.facts, choice);
    if (plan.writtenOff.gt(0) && !user.permissions.includes('contracts:approve')) throw new ForbiddenException('Writing off a debt needs contracts:approve');
    if (plan.refund.gt(0) && !dto.refundAccountId) throw new BadRequestException('Choose the cash box or bank the refund is paid from');
    const date = dto.terminationDate ? dto.terminationDate.slice(0, 10) : isoDay(businessToday());
    if (day(date) < first.c.contractDate) throw new BadRequestException('A contract cannot end before it starts');

    // A returned device goes back through the ordinary sales return (idempotent by key), which credits the whole sale.
    let returnInvoiceId: string | null = null;
    if (plan.deviceReturned) {
      const original = await this.prisma.salesInvoice.findUnique({ where: { id: first.c.salesInvoiceId! }, include: { lines: true } });
      if (!original) throw new BadRequestException('The contract invoice was not found');
      const ret = await this.sales.createReturn(
        {
          idempotencyKey: `contract-termination:${id}:return`,
          invoiceDate: date,
          paymentKind: PaymentKindDto.CREDIT,
          customerId: first.c.customerId,
          warehouseId: dto.returnWarehouseId ?? original.warehouseId,
          originalInvoiceId: original.id,
          condition: ReturnConditionDto.GOOD,
          applyVat: dec(original.vatTotal.toString()).gt(0),
          note: `Contract #${first.c.number} terminated: ${dto.reason}`,
          lines: original.lines.map((l) => ({ productId: l.productId, quantity: l.enteredQty.toString(), unitId: l.unitId ?? undefined, unitPrice: l.unitPrice.toString() })),
        },
        user,
      );
      returnInvoiceId = ret.id;
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Contract" WHERE "id" = ${id} FOR UPDATE`;
      const { c, facts } = await this.terminationFacts(tx, id);
      if (c.termination) return;
      const p = this.plan(facts, choice);
      const acc = await this.accounts.resolve(['RECEIVABLES', 'DEFERRED_REVENUE', 'SALES_RETURNS', 'OTHER_INCOME', 'BAD_DEBT_EXPENSE', 'COMMISSION_EXPENSE', 'ACCRUED_LIABILITIES'], tx);
      const party = { partyType: 'CUSTOMER' as const, partyId: c.customerId };
      const lines: { accountId: string; debit: Decimal | number; credit: Decimal | number; partyType?: 'CUSTOMER'; partyId?: string }[] = [];
      const dr = (accountId: string, amount: Decimal, withParty = false) => amount.gt(0) && lines.push({ accountId, debit: amount, credit: 0, ...(withParty ? party : {}) });
      const cr = (accountId: string, amount: Decimal, withParty = false) => amount.gt(0) && lines.push({ accountId, debit: 0, credit: amount, ...(withParty ? party : {}) });

      if (c.kind === 'DEVICE_SALE' && p.deviceReturned) {
        // After the return the customer is owed what they paid; the refund voucher pays part of it, the rest is kept as income.
        dr(acc.RECEIVABLES, p.kept, true);
        cr(acc.OTHER_INCOME, p.kept);
      } else if (c.kind === 'DEVICE_SALE') {
        dr(acc.SALES_RETURNS, p.refund.plus(p.cancelled));
        dr(acc.BAD_DEBT_EXPENSE, p.writtenOff);
        cr(acc.RECEIVABLES, p.refund.plus(p.cancelled).plus(p.writtenOff), true);
      } else {
        const undelivered = roundMoney(dec(facts.total).minus(dec(facts.delivered)));
        const fromUnpaid = Decimal.min(p.unpaid, undelivered);
        if (p.unpaidPolicy === 'CANCEL') {
          dr(acc.DEFERRED_REVENUE, fromUnpaid);
          dr(acc.SALES_RETURNS, p.unpaid.minus(fromUnpaid));
          cr(acc.RECEIVABLES, p.unpaid, true);
        } else {
          dr(acc.DEFERRED_REVENUE, fromUnpaid);
          cr(acc.OTHER_INCOME, fromUnpaid);
        }
        const paidUndelivered = Decimal.max(0, undelivered.minus(fromUnpaid));
        const refundFromDeferred = Decimal.min(p.refund, paidUndelivered);
        dr(acc.DEFERRED_REVENUE, refundFromDeferred);
        dr(acc.SALES_RETURNS, p.refund.minus(refundFromDeferred));
        cr(acc.RECEIVABLES, p.refund, true);
        dr(acc.DEFERRED_REVENUE, paidUndelivered.minus(refundFromDeferred));
        cr(acc.OTHER_INCOME, paidUndelivered.minus(refundFromDeferred));
      }
      dr(acc.ACCRUED_LIABILITIES, p.commissionReversed);
      cr(acc.COMMISSION_EXPENSE, p.commissionReversed);

      let journalEntryId: string | null = null;
      if (lines.length) {
        const { entry } = await this.posting.post(
          {
            entryDate: day(date),
            description: `Contract #${c.number} terminated: ${dto.reason}`,
            source: 'CONTRACT_TERMINATION',
            sourceId: c.id,
            idempotencyKey: `journal:contract-termination:${c.id}`,
            createdById: user.id,
            lines,
          },
          tx,
        );
        journalEntryId = entry.id;
      }

      let refundVoucherId: string | null = null;
      if (p.refund.gt(0)) {
        const { voucher } = await this.vouchers.createWithinTransaction(
          tx,
          {
            idempotencyKey: `contract-termination:${c.id}:refund`,
            type: VoucherTypeDto.PAYMENT,
            date,
            amount: money(p.refund),
            financialAccountId: dto.refundAccountId!,
            partyType: 'CUSTOMER',
            partyId: c.customerId,
            description: `Refund, contract #${c.number} terminated`,
          },
          user.id,
        );
        refundVoucherId = voucher.id;
      }

      if (p.commissionReversed.gt(0) && c.originRepresentativeId) {
        await tx.commissionEntry.create({
          data: {
            representativeId: c.originRepresentativeId,
            sourceKey: `CONTRACT_TERMINATION:${c.id}`,
            sourceType: 'REVERSAL',
            sourceId: c.id,
            amount: money(p.commissionReversed.negated()),
            journalEntryId,
          },
        });
      }

      if (p.unpaidPolicy !== 'KEEP_AS_DEBT') {
        for (const i of c.installments.filter((x) => x.status === 'PENDING' || x.status === 'PARTIAL')) {
          await tx.contractInstallment.update({
            where: { id: i.id },
            data: i.status === 'PARTIAL' ? { amount: i.paidAmount.toFixed(2), status: 'PAID' } : { status: 'CANCELLED' },
          });
        }
      }
      await tx.contractVisit.updateMany({ where: { contractId: c.id, status: 'PLANNED' }, data: { status: 'CANCELLED' } });
      await tx.contract.update({ where: { id: c.id }, data: { status: p.keptAsDebt.gt(0) ? 'DEFAULTED' : 'CANCELLED' } });
      await tx.contractTermination.create({
        data: {
          contractId: c.id,
          terminationDate: day(date),
          refundPolicy: p.refundPolicy,
          paidAmount: money(p.paid),
          deduction: money(p.deduction),
          refundAmount: money(p.refund),
          refundVoucherId,
          deviceReturned: p.deviceReturned,
          returnInvoiceId,
          unpaidPolicy: p.unpaidPolicy,
          unpaidAmount: money(p.unpaid),
          cancelledAmount: money(p.cancelled),
          writtenOffAmount: money(p.writtenOff),
          commissionPolicy: p.commissionPolicy,
          commissionReversed: money(p.commissionReversed),
          journalEntryId,
          reason: dto.reason.trim(),
          createdById: user.id,
        },
      });
    });
    await this.audit.record({ userId: user.id, action: 'UPDATE', entity: 'Contract', entityId: id, newData: { terminated: true, ...choice }, reason: dto.reason });
    return this.get(id, user);
  }
}
