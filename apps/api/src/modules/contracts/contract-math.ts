import { Decimal, MoneyInput, dec, roundMoney } from '@erp/accounting-engine';
import { addMonths, isoDay } from '../filters/filter-schedule';

/** Splits `total` into `n` equal parts rounded to 2 decimals; the rounding remainder goes to the last part. */
export function splitEqual(total: MoneyInput, n: number): Decimal[] {
  if (n < 1) return [];
  const t = roundMoney(dec(total));
  const part = t.div(n).toDecimalPlaces(2, Decimal.ROUND_DOWN);
  const parts = Array.from({ length: n }, () => part);
  parts[n - 1] = roundMoney(t.minus(part.times(n - 1)));
  return parts;
}

/** Splits `total` in proportion to `weights` (all zero: equally); the remainder goes to the last part. */
export function splitByWeight(total: MoneyInput, weights: MoneyInput[]): Decimal[] {
  const n = weights.length;
  if (n === 0) return [];
  const w = weights.map((x) => Decimal.max(0, dec(x)));
  const sum = w.reduce((a, b) => a.plus(b), new Decimal(0));
  if (sum.isZero()) return splitEqual(total, n);
  const t = roundMoney(dec(total));
  const parts = w.map((x) => t.times(x).div(sum).toDecimalPlaces(2, Decimal.ROUND_DOWN));
  const allocated = parts.slice(0, -1).reduce((a, b) => a.plus(b), new Decimal(0));
  parts[n - 1] = roundMoney(t.minus(allocated));
  return parts;
}

/** Monthly due dates from the first one; a missing day clamps to the end of the month (31 Jan -> 28/29 Feb -> 31 Mar). */
export function monthlyDueDates(first: Date, n: number): Date[] {
  return Array.from({ length: n }, (_, i) => addMonths(first, i));
}

export interface OpenInstallment {
  id: string;
  sequence: number;
  amount: MoneyInput;
  paidAmount: MoneyInput;
}

/** Applies a payment to the open installments in sequence order (first due first). Rejects more than is owed. */
export function allocateFifo(installments: OpenInstallment[], amount: MoneyInput): { id: string; amount: Decimal }[] {
  let left = roundMoney(dec(amount));
  const out: { id: string; amount: Decimal }[] = [];
  for (const i of [...installments].sort((a, b) => a.sequence - b.sequence)) {
    if (left.lte(0)) break;
    const open = roundMoney(dec(i.amount).minus(dec(i.paidAmount)));
    if (open.lte(0)) continue;
    const take = Decimal.min(open, left);
    out.push({ id: i.id, amount: take });
    left = left.minus(take);
  }
  if (left.gt(0)) throw new RangeError(`Payment exceeds the unpaid balance by ${left.toFixed(2)}`);
  return out;
}

export function installmentStatus(amount: MoneyInput, paid: MoneyInput): 'PENDING' | 'PARTIAL' | 'PAID' {
  const p = dec(paid);
  if (p.lte(0)) return 'PENDING';
  return p.gte(dec(amount)) ? 'PAID' : 'PARTIAL';
}

export interface VisitStage {
  stageNo: number;
  intervalMonths: number;
  /** The date this stage is next due. */
  nextDue: Date;
}

/**
 * Maintenance visits in [start, start + months): every due date of every stage inside the period,
 * merged by calendar month so one visit changes all the stages due that month.
 */
export function planVisits(stages: VisitStage[], start: Date, months: number): { date: string; stageNos: number[] }[] {
  const end = addMonths(start, months);
  const byMonth = new Map<string, { date: Date; stageNos: Set<number> }>();
  for (const s of stages) {
    if (s.intervalMonths < 1) continue;
    let due = s.nextDue < start ? start : s.nextDue;
    let k = 0;
    while (due < end && k < 240) {
      const key = isoDay(due).slice(0, 7);
      const visit = byMonth.get(key) ?? { date: due, stageNos: new Set<number>() };
      if (due < visit.date) visit.date = due;
      visit.stageNos.add(s.stageNo);
      byMonth.set(key, visit);
      due = addMonths(due, s.intervalMonths);
      k++;
    }
  }
  return [...byMonth.values()]
    .sort((a, b) => a.date.getTime() - b.date.getTime())
    .map((v) => ({ date: isoDay(v.date), stageNos: [...v.stageNos].sort((a, b) => a - b) }));
}
