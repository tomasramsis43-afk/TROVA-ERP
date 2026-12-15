import { OutboxItem } from './outbox';
import { addDays } from './contracts';

export type StageState = 'OVERDUE' | 'DUE_SOON' | 'OK';
export const DUE_SOON_DAYS = 14;

/** One cartridge stage of an installed filter as the phone receives it in the sync snapshot. */
export interface FieldStage {
  stageNo: number;
  nameAr: string;
  nameEn: string | null;
  intervalMonths: number;
  lastChangedAt: string | null;
  dueDate: string;
  state: StageState;
}

export interface FieldFilter {
  id: string;
  customerId: string;
  installedAt: string;
  serialNo: string | null;
  model: { id: string; nameAr: string; nameEn: string | null };
  stages: FieldStage[];
}

export interface FilterView {
  filter: FieldFilter;
  /** Stages as of today: the last sync plus the changes this phone recorded since. */
  stages: FieldStage[];
  /** Stages due within two weeks (or overdue), earliest first. */
  dueStages: FieldStage[];
  /** Earliest next change of any stage. */
  nextDue: string | null;
  /** Cartridge changes recorded on this phone and not yet accepted by the server. */
  pendingChanges: number;
}

/** yyyy-mm-dd plus calendar months; a day missing from the target month falls back to its last day (31 Jan + 1 = 28/29 Feb). */
export function addMonths(day: string, months: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const target = m - 1 + months;
  const last = new Date(Date.UTC(y, target + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, target, Math.min(d, last))).toISOString().slice(0, 10);
}

export function stageState(due: string, today: string, soonDays = DUE_SOON_DAYS): StageState {
  if (due < today) return 'OVERDUE';
  return due <= addDays(today, soonDays) ? 'DUE_SOON' : 'OK';
}

export interface PendingChange { stageNos: number[]; changedAt: string }

/** The phone's own cartridge changes still waiting for the server, by filter. */
export function pendingFilterChanges(outbox: OutboxItem[]): Map<string, PendingChange[]> {
  const out = new Map<string, PendingChange[]>();
  for (const o of outbox) {
    if (o.type !== 'FILTER_CHANGE' || o.status !== 'PENDING') continue;
    const id = String(o.payload.filterId ?? '');
    const stageNos = Array.isArray(o.payload.stageNos) ? (o.payload.stageNos as unknown[]).map(Number).filter((n) => Number.isInteger(n)) : [];
    const changedAt = String(o.payload.changedAt ?? '').slice(0, 10);
    if (!id || !stageNos.length || !changedAt) continue;
    out.set(id, [...(out.get(id) ?? []), { stageNos, changedAt }]);
  }
  return out;
}

/** Filters this phone already took away from their customer and has not sent yet: they are hidden straight away. */
export function pendingFilterRemovals(outbox: OutboxItem[]): Set<string> {
  return new Set(outbox.filter((o) => o.type === 'FILTER_REMOVE' && o.status === 'PENDING').map((o) => String(o.payload.filterId ?? '')).filter(Boolean));
}

/** The next change of a stage counts from its last change (or the installation day), exactly as the server does. */
export function viewFilter(f: FieldFilter, pending: Map<string, PendingChange[]>, today: string): FilterView {
  const mine = pending.get(f.id) ?? [];
  const stages = [...f.stages]
    .sort((a, b) => a.stageNo - b.stageNo)
    .map((s) => {
      let last = s.lastChangedAt;
      for (const p of mine) if (p.stageNos.includes(s.stageNo) && (!last || p.changedAt > last)) last = p.changedAt;
      const base = last && last > f.installedAt ? last : f.installedAt;
      const dueDate = addMonths(base, s.intervalMonths);
      return { ...s, lastChangedAt: last, dueDate, state: stageState(dueDate, today) };
    });
  const dueStages = stages.filter((s) => s.state !== 'OK').sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  return {
    filter: f,
    stages,
    dueStages,
    nextDue: stages.length ? stages.reduce((min, s) => (s.dueDate < min ? s.dueDate : min), stages[0].dueDate) : null,
    pendingChanges: mine.length,
  };
}

/** A change needs at least one stage, a real day, not before the installation and not in the future. */
export function checkChange(stageNos: number[], changedAt: string, installedAt: string, today: string): 'OK' | 'NO_STAGE' | 'BAD_DATE' | 'BEFORE_INSTALL' | 'FUTURE' {
  if (stageNos.length === 0) return 'NO_STAGE';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(changedAt) || Number.isNaN(Date.parse(`${changedAt}T00:00:00Z`))) return 'BAD_DATE';
  if (changedAt < installedAt) return 'BEFORE_INSTALL';
  if (changedAt > today) return 'FUTURE';
  return 'OK';
}

export interface DueCartridgeRow { view: FilterView }

/** Filters with a stage due within `days` (or overdue), the most urgent first. */
export function dueCartridges(views: FilterView[], today: string, days = DUE_SOON_DAYS): FilterView[] {
  const limit = addDays(today, days);
  return views
    .map((v) => ({ ...v, dueStages: v.stages.filter((s) => s.dueDate <= limit).sort((a, b) => a.dueDate.localeCompare(b.dueDate)) }))
    .filter((v) => v.dueStages.length > 0)
    .sort((a, b) => a.dueStages[0].dueDate.localeCompare(b.dueStages[0].dueDate));
}
