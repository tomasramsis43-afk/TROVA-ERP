/** Visit rules kept pure so the UI can prevent accidental duplicates without trusting the network. */
import { OutboxItem } from './outbox';

export interface VisitLikeRecord {
  customerId: string;
  visitDate?: string;
  date?: string;
}

/** True when a visit for this customer/date is already on the server snapshot or waiting in the outbox. */
export function isDuplicateVisit(
  customerId: string,
  date: string,
  serverVisits: { customerId: string }[],
  outbox: OutboxItem[],
): boolean {
  if (serverVisits.some((v) => v.customerId === customerId)) return true;
  return outbox.some((op) => {
    if (op.type !== 'VISIT' || op.status === 'REJECTED') return false;
    const p = op.payload as { customerId?: unknown; visitDate?: unknown; date?: unknown };
    const opDate = typeof p.visitDate === 'string' ? p.visitDate : typeof p.date === 'string' ? p.date : '';
    return p.customerId === customerId && (!opDate || opDate === date);
  });
}

/** Stable key so a resumed visit keeps its identity across app restarts. */
export function visitDedupeKey(customerId: string, date: string): string {
  return `${customerId}|${date}`;
}
