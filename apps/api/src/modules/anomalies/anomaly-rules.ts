import { Decimal, dec } from '@erp/accounting-engine';

/** Pure detection helpers: no database access, so every rule can be unit-tested with plain rows. */

export interface LineRow { lineNet: string; unitCost: string; baseQty: string }

/** Revenue minus cost of the line; negative means the line was sold at a loss. */
export function lineMargin(l: LineRow): Decimal {
  return dec(l.lineNet).minus(dec(l.unitCost).times(dec(l.baseQty)));
}

/** Total loss over the lines sold below cost (a positive number), or zero. */
export function belowCostLoss(lines: LineRow[]): Decimal {
  return lines.reduce((t, l) => {
    const m = lineMargin(l);
    return m.lt(0) ? t.plus(m.abs()) : t;
  }, dec('0'));
}

/** Discount as a percentage of the pre-discount subtotal (0 when there is no subtotal). */
export function discountPercent(subtotal: string, discountTotal: string): number {
  const s = dec(subtotal);
  if (s.lte(0)) return 0;
  return dec(discountTotal).div(s).times(100).toNumber();
}

export interface DupInvoice { id: string; customerId: string | null; representativeId: string | null; invoiceDate: string; total: string }

/** Groups of invoices that look entered twice: same customer, representative, day and total. */
export function duplicateInvoiceGroups<T extends DupInvoice>(rows: T[]): T[][] {
  const groups = new Map<string, T[]>();
  for (const r of rows) {
    if (!r.customerId) continue;
    const key = [r.customerId, r.representativeId ?? '-', r.invoiceDate, dec(r.total).toFixed(2)].join('|');
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return [...groups.values()].filter((g) => g.length > 1);
}

/** Counts per key, keeping only keys that reach the threshold. */
export function clustersAtLeast<T>(rows: T[], keyOf: (r: T) => string | null, threshold: number): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const r of rows) {
    const k = keyOf(r);
    if (!k) continue;
    m.set(k, [...(m.get(k) ?? []), r]);
  }
  return new Map([...m].filter(([, v]) => v.length >= threshold));
}

export const SEVERITY_ORDER = { HIGH: 0, MEDIUM: 1, LOW: 2 } as const;
