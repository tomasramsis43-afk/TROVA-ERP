import { format, parseScaled } from './money';
import { Receipt } from './receipts';

/**
 * The representative's custody (cash in hand) as the phone can see it. The server balance is the authority; the
 * movements here are the local documents, so the screen can show what changed since the last sync or today.
 */
export interface CustodyMovement {
  opId: string;
  date: string;
  createdAt: string;
  kind: Receipt['kind'];
  customerName: string | null;
  /** Signed, 2 decimals: money in is positive, money out is negative. */
  amount: string;
}

/** Cash effect of one document on the custody, or null when it moves no cash (credit sales, damaged returns on account). */
export function custodyEffect(r: Receipt): bigint | null {
  const total = parseScaled(r.total, 2);
  switch (r.kind) {
    case 'CASH_SALE':
    case 'COLLECTION':
      return total;
    case 'RETURN_GOOD':
    case 'RETURN_DAMAGED':
      return r.cashRefund ? -total : null;
    case 'EXPENSE':
      return -total;
    default:
      return null;
  }
}

/** Newest first. Documents that move no cash are left out. */
export function custodyMovements(receipts: Receipt[]): CustodyMovement[] {
  const rows: CustodyMovement[] = [];
  for (const r of receipts) {
    const effect = custodyEffect(r);
    if (effect === null || effect === 0n) continue;
    rows.push({ opId: r.opId, date: r.date, createdAt: r.createdAt, kind: r.kind, customerName: r.customerName, amount: format(effect, 2) });
  }
  return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export interface CustodyDay {
  date: string;
  moneyIn: string;
  moneyOut: string;
  net: string;
}

/** Totals per day, newest first, so the representative can see how the custody moved over the last days. */
export function custodyByDay(receipts: Receipt[]): CustodyDay[] {
  const days = new Map<string, { inn: bigint; out: bigint }>();
  for (const r of receipts) {
    const effect = custodyEffect(r);
    if (effect === null || effect === 0n) continue;
    const d = days.get(r.date) ?? { inn: 0n, out: 0n };
    if (effect > 0n) d.inn += effect;
    else d.out += -effect;
    days.set(r.date, d);
  }
  return [...days.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([date, d]) => ({ date, moneyIn: format(d.inn, 2), moneyOut: format(d.out, 2), net: format(d.inn - d.out, 2) }));
}
