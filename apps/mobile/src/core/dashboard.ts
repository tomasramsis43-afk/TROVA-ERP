import { CustomerPrice, Product, basePrice } from './cart';
import { CustomerLike, isOverLimit, safeScaled, splitRoute } from './fieldDay';
import { Scaled, format, lineAmount, parseScaled } from './money';
import { OutboxItem } from './outbox';
import { Receipt } from './receipts';

/** Pure, testable model behind the Today dashboard. Everything money-related uses BigInt scaled decimals. */

export type AlertKind = 'PENDING_SYNC' | 'REJECTED' | 'LOW_STOCK' | 'OVER_LIMIT' | 'CLOSE_DAY';

export interface KpiInput {
  date: string;
  receipts: Receipt[];
  customers: CustomerLike[];
  visits: { customerId: string; outcome: string }[];
  outbox: OutboxItem[];
  stock: Map<string, string>;
  products: Product[];
  prices: CustomerPrice[];
  /** Authoritative target from the server when available; never invented on the phone. */
  target: string | null;
  hour?: number;
}

export interface DayKpis {
  date: string;
  cashSales: string;
  creditSales: string;
  salesTotal: string;
  collections: string;
  returnsGood: string;
  returnsDamaged: string;
  returnsTotal: string;
  expenses: string;
  netCash: string;
  invoiceCount: number;
  visited: number;
  remaining: number;
  routePercent: number;
  goodsValue: string;
  pendingOps: number;
  rejectedOps: number;
  targetPercent: number;
  yesterdaySales: string;
  salesDelta: string;
  salesDeltaPercent: number;
  hasYesterday: boolean;
  lastOperation: { type: string; at: string; status: string } | null;
  alerts: AlertKind[];
}

const money = (v: string | null | undefined): Scaled => safeScaled(v);
const sale = (r: Receipt): boolean => r.kind === 'CASH_SALE' || r.kind === 'CREDIT_SALE';

/** Sales total (cash + credit) for one calendar day. */
export function salesForDate(receipts: Receipt[], date: string): Scaled {
  return receipts.reduce<Scaled>((sum, r) => (r.date === date && sale(r) ? sum + money(r.total) : sum), 0n);
}

/** Percentage of a target achieved, clamped to 0..100. Uses BigInt, not floating point money. */
export function targetPercent(achieved: string | null, target: string | null): number {
  const goal = money(target);
  if (goal <= 0n) return 0;
  const value = money(achieved);
  const basisPoints = (value * 10_000n) / goal; // 100.00% = 10_000 basis points
  return Math.max(0, Math.min(100, Number(basisPoints) / 100));
}

/** Exact comparison with the previous day; `percent` is a display ratio, never a money value. */
export function compareDays(today: Scaled, yesterday: Scaled): { delta: string; percent: number; hasBaseline: boolean } {
  const delta = today - yesterday;
  const hasBaseline = yesterday !== 0n;
  return {
    delta: format(delta, 2),
    percent: hasBaseline ? Number((delta * 10_000n) / yesterday) / 100 : (today > 0n ? 100 : 0),
    hasBaseline,
  };
}

/** Value of the goods physically on the van, priced with the approved retail/customer price list. */
export function goodsValue(stock: Map<string, string>, products: Product[], prices: CustomerPrice[]): string {
  const byId = new Map(products.map((p) => [p.id, p]));
  let total = 0n;
  for (const [productId, quantity] of stock) {
    const p = byId.get(productId);
    if (!p) continue;
    try {
      total += lineAmount(parseScaled(quantity, 4), basePrice(p, null, prices, 'RETAIL'));
    } catch {
      // A malformed local quantity must never crash the dashboard.
    }
  }
  return format(total, 2);
}

/** Bucketed sales for a simple offline chart; `buckets` must divide 24. */
export function salesByHour(receipts: Receipt[], date: string, buckets = 8): string[] {
  const size = 24 / buckets;
  const out: Scaled[] = Array.from({ length: buckets }, () => 0n);
  if (!Number.isInteger(size) || size <= 0) return out.map((v) => format(v, 2));
  for (const r of receipts) {
    if (r.date !== date || !sale(r)) continue;
    // Receipt timestamps are ISO/UTC; using local hours would shift the chart with the device timezone.
    const hour = new Date(r.createdAt).getUTCHours();
    if (!Number.isFinite(hour)) continue;
    out[Math.floor(hour / size)] += money(r.total);
  }
  return out.map((v) => format(v, 2));
}

/** The most recent thing the rep did, from local receipts and the outbox. */
export function lastOperation(outbox: OutboxItem[], receipts: Receipt[]): DayKpis['lastOperation'] {
  const candidates: { type: string; at: string; status: string }[] = [
    ...outbox.map((o) => ({ type: o.type, at: o.clientCreatedAt, status: o.status })),
    ...receipts.map((r) => ({ type: r.kind, at: r.createdAt, status: 'LOCAL_SAVED' })),
  ];
  candidates.sort((a, b) => b.at.localeCompare(a.at));
  return candidates[0] ?? null;
}

export function dashboardAlerts(
  outbox: OutboxItem[],
  stock: Map<string, string>,
  customers: CustomerLike[],
  hour: number,
): AlertKind[] {
  const out: AlertKind[] = [];
  if (outbox.some((o) => o.status === 'REJECTED')) out.push('REJECTED');
  if (outbox.some((o) => o.status === 'PENDING')) out.push('PENDING_SYNC');
  if ([...stock.values()].some((q) => safeScaled(q) > 0n && safeScaled(q) < safeScaled('5'))) out.push('LOW_STOCK');
  if (customers.some((c) => isOverLimit(c))) out.push('OVER_LIMIT');
  if (hour >= 17) out.push('CLOSE_DAY');
  return out;
}

/** Builds every Today KPI from local data. No figure is fabricated when the source is missing. */
export function buildDayKpis(input: KpiInput): DayKpis {
  const { date, receipts, customers, visits, outbox, stock, products, prices, target } = input;
  const today = receipts.filter((r) => r.date === date);
  const previous = new Date(`${date}T00:00:00Z`);
  previous.setUTCDate(previous.getUTCDate() - 1);
  const previousDate = previous.toISOString().slice(0, 10);
  let cash = 0n, credit = 0n, collections = 0n, good = 0n, damaged = 0n, refunds = 0n, expenses = 0n, invoices = 0;
  for (const r of today) {
    const amount = money(r.total);
    switch (r.kind) {
      case 'CASH_SALE': cash += amount; invoices += 1; break;
      case 'CREDIT_SALE': credit += amount; invoices += 1; break;
      case 'COLLECTION': collections += amount; break;
      case 'RETURN_GOOD': good += amount; if (r.cashRefund) refunds += amount; break;
      case 'RETURN_DAMAGED': damaged += amount; if (r.cashRefund) refunds += amount; break;
      case 'EXPENSE': expenses += amount; break;
    }
  }
  const sales = cash + credit;
  const previousSales = salesForDate(receipts, previousDate);
  const comparison = compareDays(sales, previousSales);
  const route = splitRoute(customers, visits);
  return {
    date,
    cashSales: format(cash, 2),
    creditSales: format(credit, 2),
    salesTotal: format(sales, 2),
    collections: format(collections, 2),
    returnsGood: format(good, 2),
    returnsDamaged: format(damaged, 2),
    returnsTotal: format(good + damaged, 2),
    expenses: format(expenses, 2),
    netCash: format(cash + collections - refunds - expenses, 2),
    invoiceCount: invoices,
    visited: route.visitedCount,
    remaining: route.pending.length,
    routePercent: route.percent,
    goodsValue: goodsValue(stock, products, prices),
    pendingOps: outbox.filter((o) => o.status === 'PENDING').length,
    rejectedOps: outbox.filter((o) => o.status === 'REJECTED').length,
    targetPercent: targetPercent(format(sales, 2), target),
    yesterdaySales: format(previousSales, 2),
    salesDelta: comparison.delta,
    salesDeltaPercent: comparison.percent,
    hasYesterday: comparison.hasBaseline,
    lastOperation: lastOperation(outbox, receipts),
    alerts: dashboardAlerts(outbox, stock, customers, input.hour ?? new Date().getHours()),
  };
}

export type CustomerCategory = 'NEW' | 'OVER_LIMIT' | 'NOT_VISITED' | 'DUE' | 'ACTIVE';

/**
 * Classification limited to data the phone actually has. "Overdue" in the accounting sense needs a due date from
 * the server; it is deliberately not inferred from a balance so the UI never presents a guessed fact as confirmed.
 */
export function customerCategory(c: CustomerLike, visited: boolean, isNew: boolean): CustomerCategory {
  if (isNew) return 'NEW';
  if (isOverLimit(c)) return 'OVER_LIMIT';
  if (!visited) return 'NOT_VISITED';
  return money(c.balance) > 0n ? 'DUE' : 'ACTIVE';
}
