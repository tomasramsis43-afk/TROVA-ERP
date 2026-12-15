export type OpType = 'SALE' | 'RETURN' | 'COLLECTION' | 'EXPENSE' | 'VISIT' | 'CUSTOMER' | 'STOCKTAKE' | 'CONTRACT_COLLECTION' | 'CONTRACT_VISIT' | 'FILTER_CHANGE' | 'CUSTOMER_LOCATION' | 'CONTRACT_SIGN' | 'FILTER_INSTALL' | 'FILTER_REMOVE';
export type LocalStatus = 'PENDING' | 'REJECTED';

export interface OutboxItem {
  opId: string;
  type: OpType;
  payload: Record<string, unknown>;
  clientCreatedAt: string;
  status: LocalStatus;
  error: string | null;
  attempts: number;
}

export type ServerResult =
  | { opId: string; status: 'APPLIED' | 'DUPLICATE'; resultId: string | null }
  | { opId: string; status: 'REJECTED'; error: string }
  | { opId: string; status: 'RETRY'; error: string };

/** Operations the next sync should send, oldest first. Rejected ones wait for the user to review them. */
export function sendable(items: OutboxItem[]): OutboxItem[] {
  return items.filter((i) => i.status === 'PENDING').sort((a, b) => a.clientCreatedAt.localeCompare(b.clientCreatedAt));
}

/**
 * Folds the server's answer into the local queue:
 *  APPLIED / DUPLICATE → delete (the server has it, exactly once)
 *  REJECTED            → keep, flagged, with the reason, never resent automatically
 *  RETRY / missing     → keep as is, try again next time
 */
export function applyResults(items: OutboxItem[], results: ServerResult[]): OutboxItem[] {
  const byId = new Map(results.map((r) => [r.opId, r]));
  const next: OutboxItem[] = [];
  for (const item of items) {
    const r = byId.get(item.opId);
    if (!r) {
      next.push(item);
    } else if (r.status === 'APPLIED' || r.status === 'DUPLICATE') {
      continue;
    } else if (r.status === 'REJECTED') {
      next.push({ ...item, status: 'REJECTED', error: r.error, attempts: item.attempts + 1 });
    } else {
      next.push({ ...item, attempts: item.attempts + 1 });
    }
  }
  return next;
}

/** Splits a queue into server-sized batches. */
export function batches<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/**
 * Marks a rejected operation for another attempt WITHOUT changing its opId. The server's idempotency key therefore
 * stays the same: a retry can only produce APPLIED/DUPLICATE, never a second financial document.
 */
export function retryRejected(items: OutboxItem[], opId: string): OutboxItem[] {
  return items.map((i) => (i.opId === opId && i.status === 'REJECTED' ? { ...i, status: 'PENDING' as const, error: null } : i));
}

/** Only legacy duplicates should ever exist; opId is the primary key, but this makes the invariant explicit. */
export function uniqueByOpId(items: OutboxItem[]): OutboxItem[] {
  const seen = new Set<string>();
  return items.filter((i) => (seen.has(i.opId) ? false : (seen.add(i.opId), true)));
}
