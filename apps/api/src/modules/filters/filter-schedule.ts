/** Pure date arithmetic for the cartridge change schedule. All dates are UTC calendar days. */

export type StageState = 'OVERDUE' | 'DUE_SOON' | 'OK';

export interface StageRule {
  stageNo: number;
  nameAr: string;
  nameEn: string | null;
  intervalMonths: number;
}

export interface StageScheduleRow extends StageRule {
  lastChangedAt: string | null;
  dueDate: string;
  state: StageState;
}

export const DUE_SOON_DAYS = 14;

export const isoDay = (d: Date): string => d.toISOString().slice(0, 10);

/** Adds calendar months; a day that does not exist in the target month falls back to its last day (31 Jan + 1 = 28/29 Feb). */
export function addMonths(date: Date, months: number): Date {
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth() + months;
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(date.getUTCDate(), lastDay)));
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86_400_000);
}

export function stageState(due: Date, today: Date, soonDays = DUE_SOON_DAYS): StageState {
  if (due < today) return 'OVERDUE';
  if (due <= addDays(today, soonDays)) return 'DUE_SOON';
  return 'OK';
}

/**
 * The next change of each stage: its last recorded change (or the installation date) plus the stage's interval.
 * `lastChanges` maps stageNo to the latest change date of that stage.
 */
export function stageSchedule(
  stages: StageRule[],
  installedAt: Date,
  lastChanges: Map<number, Date>,
  today: Date,
  soonDays = DUE_SOON_DAYS,
): StageScheduleRow[] {
  return [...stages]
    .sort((a, b) => a.stageNo - b.stageNo)
    .map((s) => {
      const last = lastChanges.get(s.stageNo) ?? null;
      const due = addMonths(last && last > installedAt ? last : installedAt, s.intervalMonths);
      return {
        stageNo: s.stageNo,
        nameAr: s.nameAr,
        nameEn: s.nameEn,
        intervalMonths: s.intervalMonths,
        lastChangedAt: last ? isoDay(last) : null,
        dueDate: isoDay(due),
        state: stageState(due, today, soonDays),
      };
    });
}
