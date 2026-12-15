import { OutboxItem } from './outbox';
import { Scaled, format, parseScaled } from './money';

/** One installment still open on the server at the last sync. */
export interface FieldInstallment {
  id: string;
  sequence: number;
  dueDate: string;
  amount: string;
  paidAmount: string;
}

export interface FieldVisitStage {
  stageNo: number;
  nameAr: string;
  nameEn: string | null;
  /** The cartridge product taken from the van when this stage is changed (absent from older servers). */
  productId?: string | null;
}

/** One maintenance visit still planned on the server at the last sync. */
export interface FieldVisit {
  id: string;
  sequence: number;
  plannedDate: string;
  stages: FieldVisitStage[];
}

/** A customer's contract as the phone receives it in the sync snapshot. */
export interface FieldContract {
  id: string;
  number: number;
  kind: 'DEVICE_SALE' | 'MAINTENANCE';
  status: 'ACTIVE' | 'COMPLETED' | 'CANCELLED' | 'DEFAULTED';
  customerId: string;
  contractDate: string;
  months: number;
  totalValue: string;
  filterName: { nameAr: string; nameEn: string | null } | null;
  installments: FieldInstallment[];
  visits: FieldVisit[];
}

export interface OpenInstallment extends FieldInstallment {
  /** What is still owed on it after the phone's own pending collections. */
  open: string;
  overdue: boolean;
}

/** A contract as the technician should see it now: the last sync minus what this phone did since. */
export interface ContractView {
  contract: FieldContract;
  installments: OpenInstallment[];
  visits: (FieldVisit & { overdue: boolean })[];
  /** Total still owed, after pending collections. */
  owed: string;
  /** Collected on this phone and not yet accepted by the server. */
  pendingCollected: string;
  /** Visits confirmed on this phone and not yet accepted by the server. */
  pendingVisits: number;
  nextDue: OpenInstallment | null;
}

const money = (v: string): Scaled => parseScaled(v, 2);
const out = (v: Scaled) => format(v, 2);

/** The phone's own contract operations still waiting for the server (rejected ones changed nothing). */
export function pendingContractOps(outbox: OutboxItem[]): { collected: Map<string, Scaled>; visits: Set<string> } {
  const collected = new Map<string, Scaled>();
  const visits = new Set<string>();
  for (const o of outbox) {
    if (o.status !== 'PENDING') continue;
    if (o.type === 'CONTRACT_COLLECTION') {
      const id = String(o.payload.contractId ?? '');
      try {
        collected.set(id, (collected.get(id) ?? 0n) + money(String(o.payload.amount ?? '0')));
      } catch {
        /* an unreadable amount is ignored; the server will reject it */
      }
    } else if (o.type === 'CONTRACT_VISIT') {
      visits.add(String(o.payload.visitId ?? ''));
    }
  }
  return { collected, visits };
}

/** Applies pending collections to the earliest installments first, as the server will. */
export function viewContract(c: FieldContract, pending: ReturnType<typeof pendingContractOps>, today: string): ContractView {
  let left = pending.collected.get(c.id) ?? 0n;
  const pendingCollected = left;
  const installments: OpenInstallment[] = [];
  let owed = 0n;
  for (const i of [...c.installments].sort((a, b) => a.sequence - b.sequence)) {
    let open = money(i.amount) - money(i.paidAmount);
    const applied = left < open ? left : open;
    open -= applied;
    left -= applied;
    if (open <= 0n) continue;
    owed += open;
    installments.push({ ...i, paidAmount: out(money(i.paidAmount) + applied), open: out(open), overdue: i.dueDate < today });
  }
  const visits = c.visits
    .filter((v) => !pending.visits.has(v.id))
    .sort((a, b) => a.sequence - b.sequence)
    .map((v) => ({ ...v, overdue: v.plannedDate < today }));
  return {
    contract: c,
    installments,
    visits,
    owed: out(owed),
    pendingCollected: out(pendingCollected),
    pendingVisits: c.visits.filter((v) => pending.visits.has(v.id)).length,
    nextDue: installments[0] ?? null,
  };
}

/** A collection must be positive and no more than what is still owed (the server refuses overpayment). */
export function checkCollection(amount: string, owed: string): 'OK' | 'INVALID' | 'TOO_MUCH' {
  let v: Scaled;
  try {
    v = money(amount);
  } catch {
    return 'INVALID';
  }
  if (v <= 0n) return 'INVALID';
  return v > money(owed) ? 'TOO_MUCH' : 'OK';
}

/** yyyy-mm-dd plus whole days, in UTC like the server's dates. */
export function addDays(day: string, days: number): string {
  const d = new Date(`${day}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export interface DueInstallmentRow { view: ContractView; installment: OpenInstallment }
export interface DueVisitRow { view: ContractView; visit: ContractView['visits'][number] }

/** What the technician should act on: installments due within `installmentDays`, visits within `visitDays`; overdue first. */
export function dueWork(views: ContractView[], today: string, installmentDays = 7, visitDays = 14): { installments: DueInstallmentRow[]; visits: DueVisitRow[] } {
  const iLimit = addDays(today, installmentDays);
  const vLimit = addDays(today, visitDays);
  const installments = views
    .flatMap((view) => (view.nextDue && view.nextDue.dueDate <= iLimit ? [{ view, installment: view.nextDue }] : []))
    .sort((a, b) => a.installment.dueDate.localeCompare(b.installment.dueDate));
  const visits = views
    .flatMap((view) => view.visits.filter((v) => v.plannedDate <= vLimit).map((visit) => ({ view, visit })))
    .sort((a, b) => a.visit.plannedDate.localeCompare(b.visit.plannedDate));
  return { installments, visits };
}

/** Cartridges a visit takes from the van: one per stage linked to a product. */
export function visitCartridges(stages: FieldVisitStage[]): Map<string, number> {
  const need = new Map<string, number>();
  for (const s of stages) if (s.productId) need.set(s.productId, (need.get(s.productId) ?? 0) + 1);
  return need;
}

/** Products the van lacks for a visit (the server refuses the visit until they are loaded). */
export function missingCartridges(stages: FieldVisitStage[], vanStock: Map<string, string>): string[] {
  const out: string[] = [];
  for (const [productId, n] of visitCartridges(stages)) {
    if (parseScaled(vanStock.get(productId) ?? '0', 4) < BigInt(n) * 10_000n) out.push(productId);
  }
  return out;
}

/** The van after the visit's cartridges leave it, so later sales on this phone see what is left. */
export function takeCartridges(stages: FieldVisitStage[], vanStock: Map<string, string>): Map<string, string> {
  const next = new Map(vanStock);
  for (const [productId, n] of visitCartridges(stages)) {
    next.set(productId, format(parseScaled(next.get(productId) ?? '0', 4) - BigInt(n) * 10_000n, 4));
  }
  return next;
}
