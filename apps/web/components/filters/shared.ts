import type { BadgeTone } from '@/components/ui';

type Tr = (ar: string, en: string) => string;

export type StageState = 'OVERDUE' | 'DUE_SOON' | 'OK';

export interface FilterStage {
  id?: string;
  stageNo: number;
  nameAr: string;
  nameEn: string | null;
  intervalMonths: number;
  productId?: string | null;
  product?: { id: string; code: string; nameAr: string; nameEn: string } | null;
}

export interface FilterModel { id: string; nameAr: string; nameEn: string | null; isActive: boolean; stages: FilterStage[] }

export interface StageRow extends FilterStage { lastChangedAt: string | null; dueDate: string; state: StageState }

export interface CustomerFilter {
  id: string;
  customerId: string;
  installedAt: string;
  serialNo: string | null;
  note: string | null;
  isActive: boolean;
  removedAt: string | null;
  model: { id: string; nameAr: string; nameEn: string | null };
  stages: StageRow[];
  nextDue: string | null;
  history?: { id: string; stageNo: number; changedAt: string; note: string | null; representative: { id: string; code: string; nameAr: string; nameEn: string | null } | null }[];
}

const STATE: Record<StageState, [string, string, BadgeTone]> = {
  OVERDUE: ['متأخرة', 'Overdue', 'danger'],
  DUE_SOON: ['قريبًا', 'Due soon', 'warn'],
  OK: ['في موعدها', 'On schedule', 'ok'],
};

export const stageState = (s: StageState, tr: Tr) => ({ label: tr(STATE[s][0], STATE[s][1]), tone: STATE[s][2] });

export const monthsLabel = (n: number, tr: Tr) =>
  tr(n === 1 ? 'كل شهر' : n === 2 ? 'كل شهرين' : n <= 10 ? `كل ${n} شهور` : `كل ${n} شهر`, n === 1 ? 'Every month' : `Every ${n} months`);
