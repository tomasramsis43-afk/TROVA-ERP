import { Injectable } from '@nestjs/common';
import { AuthUser, branchScope } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../database/prisma.service';
import { toDate } from '../accounting/dto/journal.dto';
import { FinancialAccountsService } from '../treasury/financial-accounts.service';
import { SEVERITY_ORDER, belowCostLoss, clustersAtLeast, discountPercent, duplicateInvoiceGroups } from './anomaly-rules';

export type Severity = 'HIGH' | 'MEDIUM' | 'LOW';
export type Category = 'SALES' | 'REPRESENTATIVE' | 'ENTRY';

export interface Finding {
  id: string;
  rule: string;
  category: Category;
  severity: Severity;
  titleAr: string;
  titleEn: string;
  detailAr: string;
  detailEn: string;
  date: string | null;
  representative: string | null;
  amount: string | null;
}

const MAX_DAYS = 31;
const PER_RULE = 40;
const DAY = 86_400_000;
const num = (v: unknown) => (v == null ? '0' : String(v));
const day = (d: Date) => d.toISOString().slice(0, 10);

function discountThreshold(): number {
  const n = Number(process.env.ANOMALY_DISCOUNT_PCT);
  return Number.isFinite(n) && n > 0 ? n : 20;
}

/**
 * Finds mistakes and suspicious entries from data the system already holds. Everything is computed on demand from
 * posted documents, nothing is stored, and the same organization / branch scoping as the other reads applies. The rules
 * are deterministic on purpose: the AI only explains the result, it never decides what is wrong.
 */
@Injectable()
export class AnomaliesService {
  constructor(private readonly prisma: PrismaService, private readonly accounts: FinancialAccountsService) {}

  range(from?: string, to?: string): { from: string; to: string; start: Date; end: Date } {
    const end = to ? toDate(to) : toDate(day(new Date()));
    const start = from ? toDate(from) : new Date(end.getTime() - 6 * DAY);
    if (start > end) return this.range(undefined, to);
    const limited = end.getTime() - start.getTime() > (MAX_DAYS - 1) * DAY ? new Date(end.getTime() - (MAX_DAYS - 1) * DAY) : start;
    return { from: day(limited), to: day(end), start: limited, end };
  }

  async review(user: AuthUser, q: { from?: string; to?: string } = {}) {
    const { from, to, start, end } = this.range(q.from, q.to);
    const branch = branchScope(user);
    const reps = await this.prisma.representative.findMany({
      select: { id: true, code: true, nameAr: true, financialAccount: { select: { glAccountId: true } } },
    });
    const repName = new Map(reps.map((r) => [r.id, `${r.code} ${r.nameAr}`]));
    const rep = (id: string | null | undefined) => (id ? repName.get(id) ?? null : null);

    const inRange = { gte: start, lte: end };
    const invoices = await this.prisma.salesInvoice.findMany({
      where: { invoiceDate: inRange, ...(branch ? { warehouse: { branchId: branch } } : {}) },
      include: {
        customer: { select: { code: true, nameAr: true } },
        creditOverride: { select: { id: true, balanceBefore: true, creditLimit: true } },
        lines: { select: { lineNet: true, unitCost: true, baseQty: true } },
      },
      orderBy: { number: 'desc' },
      take: 3000,
    });
    const posted = invoices.filter((i) => i.status === 'POSTED');
    const sales = posted.filter((i) => i.kind === 'SALE');
    const out: Finding[] = [];
    const add = (f: Omit<Finding, 'id'> & { ref: string }) => {
      const { ref, ...rest } = f;
      out.push({ id: `${f.rule}:${ref}`, ...rest });
    };
    const label = (i: { number: number; customer?: { code: string; nameAr: string } | null }) =>
      `#${i.number}${i.customer ? ` · ${i.customer.code} ${i.customer.nameAr}` : ''}`;

    // ---- sales ----------------------------------------------------------
    for (const i of sales) {
      const loss = belowCostLoss(i.lines.map((l) => ({ lineNet: num(l.lineNet), unitCost: num(l.unitCost), baseQty: num(l.baseQty) })));
      if (loss.gt(0)) {
        add({ ref: i.id, rule: 'SALE_BELOW_COST', category: 'SALES', severity: loss.gte(500) ? 'HIGH' : 'MEDIUM',
          titleAr: 'بيع بأقل من التكلفة', titleEn: 'Sold below cost',
          detailAr: `فاتورة ${label(i)} فيها أصناف بيعت بأقل من تكلفتها، الخسارة ${loss.toFixed(2)}`,
          detailEn: `Invoice ${label(i)} has items sold below cost, loss ${loss.toFixed(2)}`,
          date: day(i.invoiceDate), representative: rep(i.representativeId), amount: loss.toFixed(2) });
      }
      const pct = discountPercent(num(i.subtotal), num(i.discountTotal));
      if (pct >= discountThreshold()) {
        add({ ref: i.id, rule: 'HIGH_DISCOUNT', category: 'SALES', severity: pct >= 40 ? 'HIGH' : 'MEDIUM',
          titleAr: 'خصم مرتفع', titleEn: 'High discount',
          detailAr: `فاتورة ${label(i)} بخصم ${pct.toFixed(1)}% (${num(i.discountTotal)})`,
          detailEn: `Invoice ${label(i)} discounted ${pct.toFixed(1)}% (${num(i.discountTotal)})`,
          date: day(i.invoiceDate), representative: rep(i.representativeId), amount: num(i.discountTotal) });
      }
      if (i.paymentKind === 'CREDIT' && !i.customerId) {
        add({ ref: i.id, rule: 'CREDIT_NO_CUSTOMER', category: 'SALES', severity: 'HIGH',
          titleAr: 'بيع آجل بدون عميل', titleEn: 'Credit sale without a customer',
          detailAr: `فاتورة #${i.number} آجلة ولا يوجد عميل مسجل عليها`, detailEn: `Invoice #${i.number} is on credit but has no customer`,
          date: day(i.invoiceDate), representative: rep(i.representativeId), amount: num(i.total) });
      }
      if (i.paymentKind === 'CASH' && Number(i.paidAmount) + 0.005 < Number(i.total)) {
        add({ ref: i.id, rule: 'CASH_NOT_PAID', category: 'SALES', severity: 'MEDIUM',
          titleAr: 'فاتورة نقدية غير مسددة بالكامل', titleEn: 'Cash invoice not fully paid',
          detailAr: `فاتورة ${label(i)} إجماليها ${num(i.total)} والمدفوع ${num(i.paidAmount)}`,
          detailEn: `Invoice ${label(i)} totals ${num(i.total)} but only ${num(i.paidAmount)} was paid`,
          date: day(i.invoiceDate), representative: rep(i.representativeId), amount: num(i.total) });
      }
      if (Number(i.total) <= 0) {
        add({ ref: i.id, rule: 'ZERO_TOTAL', category: 'SALES', severity: 'MEDIUM',
          titleAr: 'فاتورة بإجمالي صفر أو سالب', titleEn: 'Zero or negative total',
          detailAr: `فاتورة ${label(i)} إجماليها ${num(i.total)}`, detailEn: `Invoice ${label(i)} totals ${num(i.total)}`,
          date: day(i.invoiceDate), representative: rep(i.representativeId), amount: num(i.total) });
      }
      if (i.creditOverride) {
        add({ ref: i.id, rule: 'CREDIT_OVERRIDE', category: 'SALES', severity: 'MEDIUM',
          titleAr: 'تجاوز حد الائتمان', titleEn: 'Credit limit overridden',
          detailAr: `فاتورة ${label(i)} تجاوزت حد ائتمان العميل (${num(i.creditOverride.creditLimit)})`,
          detailEn: `Invoice ${label(i)} went past the customer's credit limit (${num(i.creditOverride.creditLimit)})`,
          date: day(i.invoiceDate), representative: rep(i.representativeId), amount: num(i.total) });
      }
    }
    for (const i of posted.filter((x) => x.kind === 'RETURN' && !x.originalInvoiceId)) {
      add({ ref: i.id, rule: 'RETURN_NO_ORIGINAL', category: 'SALES', severity: 'MEDIUM',
        titleAr: 'مرتجع بدون فاتورة أصلية', titleEn: 'Return without an original invoice',
        detailAr: `مرتجع ${label(i)} غير مربوط بفاتورة بيع`, detailEn: `Return ${label(i)} is not linked to a sales invoice`,
        date: day(i.invoiceDate), representative: rep(i.representativeId), amount: num(i.total) });
    }
    for (const [key, group] of clustersAtLeast(invoices.filter((i) => i.status === 'CANCELLED'), (i) => i.representativeId, 3)) {
      add({ ref: key, rule: 'MANY_CANCELLATIONS', category: 'REPRESENTATIVE', severity: 'MEDIUM',
        titleAr: 'إلغاءات متكررة', titleEn: 'Repeated cancellations',
        detailAr: `${rep(key) ?? 'مندوب'} ألغى ${group.length} فواتير في الفترة`, detailEn: `${rep(key) ?? 'A representative'} cancelled ${group.length} invoices in the period`,
        date: null, representative: rep(key), amount: null });
    }
    const dupRows = sales.map((i) => ({ id: i.id, number: i.number, customerId: i.customerId, representativeId: i.representativeId, invoiceDate: day(i.invoiceDate), total: num(i.total), customer: i.customer }));
    for (const g of duplicateInvoiceGroups(dupRows)) {
      add({ ref: g[0].id, rule: 'POSSIBLE_DUPLICATE', category: 'ENTRY', severity: 'MEDIUM',
        titleAr: 'فاتورة مكررة محتملة', titleEn: 'Possible duplicate invoice',
        detailAr: `${g.length} فواتير لنفس العميل بنفس الإجمالي ${g[0].total} في نفس اليوم: ${g.map((x) => `#${x.number}`).join('، ')}`,
        detailEn: `${g.length} invoices for the same customer and total ${g[0].total} on one day: ${g.map((x) => `#${x.number}`).join(', ')}`,
        date: g[0].invoiceDate, representative: rep(g[0].representativeId), amount: g[0].total });
    }

    // ---- representatives -------------------------------------------------
    const visits = await this.prisma.routeVisit.findMany({
      where: { visitDate: inRange, outcome: { in: ['SALE', 'COLLECTION'] } },
      include: { customer: { select: { code: true, nameAr: true } } },
      take: 3000,
    });
    const saleKeys = new Set(sales.map((i) => `${i.customerId}|${i.representativeId}|${day(i.invoiceDate)}`));
    const receipts = await this.prisma.voucher.findMany({
      where: { type: 'RECEIPT', status: 'POSTED', voucherDate: inRange, partyType: 'CUSTOMER' },
      select: { partyId: true, representativeId: true, voucherDate: true },
      take: 5000,
    });
    const receiptKeys = new Set(receipts.map((v) => `${v.partyId}|${v.representativeId}|${day(v.voucherDate)}`));
    for (const v of visits) {
      const key = `${v.customerId}|${v.representativeId}|${day(v.visitDate)}`;
      if (v.outcome === 'SALE' && !saleKeys.has(key)) {
        add({ ref: v.id, rule: 'VISIT_SALE_NO_INVOICE', category: 'REPRESENTATIVE', severity: 'MEDIUM',
          titleAr: 'زيارة «بيع» بدون فاتورة', titleEn: 'Sale visit without an invoice',
          detailAr: `سُجّلت زيارة ${v.customer.code} ${v.customer.nameAr} كبيع ولا توجد فاتورة في نفس اليوم`,
          detailEn: `Visit to ${v.customer.code} ${v.customer.nameAr} was logged as a sale but no invoice exists that day`,
          date: day(v.visitDate), representative: rep(v.representativeId), amount: null });
      }
      if (v.outcome === 'COLLECTION' && !receiptKeys.has(key)) {
        add({ ref: v.id, rule: 'VISIT_COLLECTION_NO_RECEIPT', category: 'REPRESENTATIVE', severity: 'MEDIUM',
          titleAr: 'زيارة «تحصيل» بدون إيصال', titleEn: 'Collection visit without a receipt',
          detailAr: `سُجّلت زيارة ${v.customer.code} ${v.customer.nameAr} كتحصيل ولا يوجد إيصال قبض في نفس اليوم`,
          detailEn: `Visit to ${v.customer.code} ${v.customer.nameAr} was logged as a collection but no receipt exists that day`,
          date: day(v.visitDate), representative: rep(v.representativeId), amount: null });
      }
    }
    for (const r of reps) {
      const bal = await this.accounts.glBalance(r.financialAccount.glAccountId);
      if (bal.lt(0)) {
        add({ ref: r.id, rule: 'NEGATIVE_CUSTODY', category: 'REPRESENTATIVE', severity: 'HIGH',
          titleAr: 'عهدة المندوب بالسالب', titleEn: 'Negative representative custody',
          detailAr: `${r.code} ${r.nameAr}: رصيد العهدة ${bal.toFixed(2)}`, detailEn: `${r.code} ${r.nameAr}: custody balance ${bal.toFixed(2)}`,
          date: null, representative: `${r.code} ${r.nameAr}`, amount: bal.toFixed(2) });
      }
    }

    // ---- entry / registration -------------------------------------------
    const closings = await this.prisma.cashboxClosing.findMany({
      where: { status: 'POSTED', closingDate: inRange, NOT: { difference: 0 } },
      include: { financialAccount: { select: { code: true, nameAr: true } } },
      orderBy: { closingDate: 'desc' },
      take: PER_RULE,
    });
    for (const c of closings) {
      const diff = Number(c.difference);
      add({ ref: c.id, rule: 'CASHBOX_DIFFERENCE', category: 'ENTRY', severity: Math.abs(diff) >= 1000 ? 'HIGH' : 'MEDIUM',
        titleAr: diff < 0 ? 'عجز في الخزينة' : 'زيادة في الخزينة', titleEn: diff < 0 ? 'Cashbox shortage' : 'Cashbox surplus',
        detailAr: `${c.financialAccount.code} ${c.financialAccount.nameAr}: العد ${num(c.countedAmount)} مقابل الدفتر ${num(c.systemBalance)} (فرق ${num(c.difference)})`,
        detailEn: `${c.financialAccount.code}: counted ${num(c.countedAmount)} vs books ${num(c.systemBalance)} (difference ${num(c.difference)})`,
        date: day(c.closingDate), representative: null, amount: num(c.difference) });
    }
    const negatives = await this.prisma.stockBalance.findMany({
      where: { quantity: { lt: 0 } },
      include: { product: { select: { code: true, nameAr: true } }, warehouse: { select: { code: true } } },
      take: PER_RULE,
    });
    for (const b of negatives) {
      add({ ref: `${b.warehouseId}-${b.productId}`, rule: 'NEGATIVE_STOCK', category: 'ENTRY', severity: 'HIGH',
        titleAr: 'مخزون بالسالب', titleEn: 'Negative stock',
        detailAr: `${b.product.code} ${b.product.nameAr} في ${b.warehouse.code}: ${num(b.quantity)}`,
        detailEn: `${b.product.code} in ${b.warehouse.code}: ${num(b.quantity)}`,
        date: null, representative: null, amount: null });
    }
    const noPhone = await this.prisma.customer.findMany({
      where: { createdAt: { gte: start, lt: new Date(end.getTime() + DAY) }, OR: [{ phone: null }, { phone: '' }] },
      select: { id: true, code: true, nameAr: true, createdAt: true, representativeId: true },
      take: PER_RULE,
    });
    for (const c of noPhone) {
      add({ ref: c.id, rule: 'CUSTOMER_NO_PHONE', category: 'ENTRY', severity: 'LOW',
        titleAr: 'عميل جديد بدون هاتف', titleEn: 'New customer without a phone',
        detailAr: `${c.code} ${c.nameAr} اتسجل بدون رقم هاتف`, detailEn: `${c.code} was registered without a phone number`,
        date: day(c.createdAt), representative: rep(c.representativeId), amount: null });
    }
    const sharedPhones = await this.prisma.customer.groupBy({ by: ['phone'], where: { phone: { not: null }, isActive: true }, having: { phone: { _count: { gt: 1 } } }, _count: { phone: true }, orderBy: { phone: 'asc' }, take: 20 });
    for (const g of sharedPhones.filter((p) => p.phone && p.phone.trim())) {
      const members = await this.prisma.customer.findMany({ where: { phone: g.phone, isActive: true }, select: { code: true, nameAr: true }, take: 6 });
      add({ ref: g.phone!, rule: 'DUPLICATE_PHONE', category: 'ENTRY', severity: 'LOW',
        titleAr: 'نفس الهاتف لأكثر من عميل', titleEn: 'One phone on several customers',
        detailAr: `الرقم ${g.phone} مسجل على: ${members.map((m) => `${m.code} ${m.nameAr}`).join('، ')}`,
        detailEn: `Phone ${g.phone} is on: ${members.map((m) => `${m.code}`).join(', ')}`,
        date: null, representative: null, amount: null });
    }

    // cap every rule so one noisy rule cannot bury the others
    const perRule = new Map<string, number>();
    const findings = out
      .filter((f) => { const n = (perRule.get(f.rule) ?? 0) + 1; perRule.set(f.rule, n); return n <= PER_RULE; })
      .sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || (b.date ?? '').localeCompare(a.date ?? ''));
    const count = (pred: (f: Finding) => boolean) => findings.filter(pred).length;
    return {
      from, to, generatedAt: new Date().toISOString(),
      totals: { all: findings.length, HIGH: count((f) => f.severity === 'HIGH'), MEDIUM: count((f) => f.severity === 'MEDIUM'), LOW: count((f) => f.severity === 'LOW') },
      byCategory: { SALES: count((f) => f.category === 'SALES'), REPRESENTATIVE: count((f) => f.category === 'REPRESENTATIVE'), ENTRY: count((f) => f.category === 'ENTRY') },
      invoicesReviewed: invoices.length,
      findings,
    };
  }
}
