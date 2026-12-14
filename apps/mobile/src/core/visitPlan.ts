/** The visit plan the office sent for today, as stored from the last sync. */
export type VisitPurpose = 'MAINTENANCE' | 'INSTALLATION' | 'COLLECTION' | 'SALE' | 'COMPLAINT' | 'FOLLOW_UP';

export interface PlanItem {
  customerId: string;
  sequence: number;
  purpose: VisitPurpose;
  timeWindow: string | null;
  note: string | null;
}

export interface TodayPlan {
  id: string;
  planDate: string;
  notes: string | null;
  items: PlanItem[];
}

export interface PlanStop<C> extends PlanItem {
  customer: C | null;
  done: boolean;
  outcome: string | null;
}

/** A plan stored yesterday must not show up today when the phone has not synced since. */
export function activePlan(plan: TodayPlan | null | undefined, todayIso: string): TodayPlan | null {
  if (!plan || !Array.isArray(plan.items) || plan.planDate !== todayIso) return null;
  return plan;
}

/** The plan's stops in visiting order, each with its customer and whether a visit is already logged (on the server or in the outbox). */
export function planStops<C extends { id: string }>(
  plan: TodayPlan | null,
  customers: C[],
  visits: { customerId: string; outcome: string }[],
): { stops: PlanStop<C>[]; done: number; total: number; percent: number; next: PlanStop<C> | null } {
  if (!plan) return { stops: [], done: 0, total: 0, percent: 0, next: null };
  const byId = new Map(customers.map((c) => [c.id, c]));
  const visited = new Map<string, string>();
  for (const v of visits) if (!visited.has(v.customerId)) visited.set(v.customerId, v.outcome);
  const stops = [...plan.items]
    .sort((a, b) => a.sequence - b.sequence)
    .map((item) => ({
      ...item,
      customer: byId.get(item.customerId) ?? null,
      done: visited.has(item.customerId),
      outcome: visited.get(item.customerId) ?? null,
    }));
  const done = stops.filter((s) => s.done).length;
  const total = stops.length;
  return { stops, done, total, percent: total ? Math.round((done / total) * 100) : 0, next: stops.find((s) => !s.done) ?? null };
}
