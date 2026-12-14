import type { BadgeTone } from '@/components/ui';

type Tr = (ar: string, en: string) => string;

export type PlanStatus = 'DRAFT' | 'SENT' | 'CANCELLED';
export type StopStatus = 'VISITED' | 'PENDING' | 'MISSED';
export type Purpose = 'MAINTENANCE' | 'INSTALLATION' | 'COLLECTION' | 'SALE' | 'COMPLAINT' | 'FOLLOW_UP';

export interface RepRef { id: string; code: string; nameAr: string; nameEn: string | null; phone?: string | null }
export interface PlanCustomer { id: string; code: string; nameAr: string; nameEn: string | null; phone: string | null; address?: string | null }

export interface PlanSummary {
  id: string;
  planDate: string;
  status: PlanStatus;
  notes: string | null;
  sentAt: string | null;
  createdAt: string;
  representative: RepRef;
  total: number;
  visited: number;
  missed: number;
  pending: number;
}

export interface PlanStop {
  id: string;
  sequence: number;
  purpose: Purpose;
  timeWindow: string | null;
  note: string | null;
  customer: PlanCustomer;
  status: StopStatus;
  outcome: string | null;
  visitedAt: string | null;
  visitNote: string | null;
}

export interface PlanDetail extends PlanSummary {
  cancelledAt: string | null;
  items: PlanStop[];
}

export const PURPOSES: Record<Purpose, [string, string]> = {
  MAINTENANCE: ['صيانة وتغيير شمع', 'Maintenance'],
  INSTALLATION: ['تركيب', 'Installation'],
  COLLECTION: ['تحصيل قسط', 'Installment collection'],
  SALE: ['بيع', 'Sale'],
  COMPLAINT: ['شكوى', 'Complaint'],
  FOLLOW_UP: ['متابعة', 'Follow-up'],
};

const PLAN_STATUS: Record<PlanStatus, [string, string, BadgeTone]> = {
  DRAFT: ['مسودة', 'Draft', 'muted'],
  SENT: ['أُرسلت للمندوب', 'Sent', 'primary'],
  CANCELLED: ['ملغاة', 'Cancelled', 'danger'],
};

const STOP_STATUS: Record<StopStatus, [string, string, BadgeTone]> = {
  VISITED: ['تمت', 'Done', 'ok'],
  PENDING: ['لم تتم بعد', 'Pending', 'info'],
  MISSED: ['فاتت', 'Missed', 'danger'],
};

export const purposeLabel = (p: string, tr: Tr) => (p in PURPOSES ? tr(...PURPOSES[p as Purpose]) : p);
export const planStatus = (s: PlanStatus, tr: Tr) => ({ label: tr(PLAN_STATUS[s][0], PLAN_STATUS[s][1]), tone: PLAN_STATUS[s][2] });
export const stopStatus = (s: StopStatus, tr: Tr) => ({ label: tr(STOP_STATUS[s][0], STOP_STATUS[s][1]), tone: STOP_STATUS[s][2] });

/** The user's calendar day as YYYY-MM-DD. */
export function localDay(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
