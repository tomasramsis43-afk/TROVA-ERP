import { Decimal, dec, roundMoney } from './money';

/**
 * Open charges and payment distribution for one party (customer or supplier).
 *
 * This is the same FIFO rule the aging report uses (the opposite side settles the oldest charges first), exposed per
 * charge so a collection can be shown as "this much goes to invoice A, this much to invoice B" before it is saved.
 * It adds no state: the ledger stays the single source of truth.
 */
export interface SettlementLine {
  /** Human reference of the charge, usually the entry number. */
  ref: string;
  /** yyyy-mm-dd */
  date: string;
  description: string;
  debit: { toString(): string };
  credit: { toString(): string };
}

export interface OpenCharge {
  ref: string;
  date: string;
  description: string;
  amount: string;
  remaining: string;
}

export interface Allocation {
  ref: string;
  date: string;
  description: string;
  remainingBefore: string;
  applied: string;
  remainingAfter: string;
}

/** Lines must be in chronological order. Customers charge on debit, suppliers on credit. */
export function openCharges(
  type: 'CUSTOMER' | 'SUPPLIER',
  lines: SettlementLine[],
): { charges: OpenCharge[]; unappliedCredit: string } {
  const charges: { line: SettlementLine; amount: Decimal; remaining: Decimal }[] = [];
  let settlements = new Decimal(0);
  for (const l of lines) {
    const d = dec(l.debit.toString());
    const c = dec(l.credit.toString());
    const [charge, settle] = type === 'CUSTOMER' ? [d, c] : [c, d];
    if (charge.gt(0)) charges.push({ line: l, amount: charge, remaining: charge });
    settlements = settlements.plus(settle);
  }
  for (const ch of charges) {
    if (settlements.lte(0)) break;
    const used = Decimal.min(ch.remaining, settlements);
    ch.remaining = ch.remaining.minus(used);
    settlements = settlements.minus(used);
  }
  return {
    charges: charges
      .filter((c) => c.remaining.gt(0))
      .map((c) => ({
        ref: c.line.ref,
        date: c.line.date,
        description: c.line.description,
        amount: roundMoney(c.amount).toFixed(2),
        remaining: roundMoney(c.remaining).toFixed(2),
      })),
    unappliedCredit: settlements.gt(0) ? roundMoney(settlements).toFixed(2) : '0.00',
  };
}

/** Applies a new payment to open charges, oldest first. Anything beyond the open balance is an advance. */
export function distributePayment(charges: OpenCharge[], amount: { toString(): string }): { allocations: Allocation[]; advance: string } {
  let left = roundMoney(dec(amount.toString()));
  if (left.lt(0)) throw new RangeError('Payment amount cannot be negative');
  const allocations: Allocation[] = [];
  for (const c of charges) {
    if (left.lte(0)) break;
    const remaining = dec(c.remaining);
    if (remaining.lte(0)) continue;
    const applied = Decimal.min(remaining, left);
    allocations.push({
      ref: c.ref,
      date: c.date,
      description: c.description,
      remainingBefore: remaining.toFixed(2),
      applied: applied.toFixed(2),
      remainingAfter: remaining.minus(applied).toFixed(2),
    });
    left = left.minus(applied);
  }
  return { allocations, advance: left.toFixed(2) };
}
