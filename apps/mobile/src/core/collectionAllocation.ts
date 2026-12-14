import { format, parseScaled } from './money';

/** A charge (invoice or debit entry) still open on the customer's account, oldest first, as the server reports it. */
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
  remainingBefore: string;
  applied: string;
  remainingAfter: string;
}

export interface OpenChargesResponse {
  charges: OpenCharge[];
  unappliedCredit: string;
}

/**
 * How a collection spreads over the open charges: oldest first, the same FIFO rule the server's aging report uses, so
 * what the representative sees here is what the ledger will show. Money is BigInt-scaled; nothing passes through floats.
 */
export function distributeCollection(charges: OpenCharge[], amount: string): { allocations: Allocation[]; advance: string } {
  let left = parseScaled(amount, 2);
  if (left < 0n) throw new RangeError('Collection amount cannot be negative');
  const allocations: Allocation[] = [];
  for (const c of charges) {
    if (left <= 0n) break;
    const remaining = parseScaled(c.remaining, 2);
    if (remaining <= 0n) continue;
    const applied = remaining < left ? remaining : left;
    allocations.push({
      ref: c.ref,
      date: c.date,
      remainingBefore: format(remaining, 2),
      applied: format(applied, 2),
      remainingAfter: format(remaining - applied, 2),
    });
    left -= applied;
  }
  return { allocations, advance: format(left, 2) };
}

/** Lines printed on the collection receipt: one per charge it settles, plus the advance when the customer overpays. */
export function allocationReceiptLines(
  dist: { allocations: Allocation[]; advance: string },
  labels: { charge: string; advance: string },
): { name: string; quantity: string; amount: string }[] {
  const lines = dist.allocations.map((a) => ({
    name: `${labels.charge} ${a.ref} (${a.date})${a.remainingAfter === '0.00' ? '' : ` · ${a.remainingAfter}`}`,
    quantity: '',
    amount: a.applied,
  }));
  if (parseScaled(dist.advance, 2) > 0n) lines.push({ name: labels.advance, quantity: '', amount: dist.advance });
  return lines;
}
