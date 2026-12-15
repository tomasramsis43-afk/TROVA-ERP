import type { BadgeTone } from '@/components/ui';

type Tr = (ar: string, en: string) => string;

export type ContractKind = 'DEVICE_SALE' | 'MAINTENANCE';
export type ContractStatus = 'ACTIVE' | 'COMPLETED' | 'CANCELLED' | 'DEFAULTED';

export interface Ref { id: string; code: string; nameAr: string; nameEn: string | null; phone?: string | null; address?: string | null }

export interface ContractSummary {
  id: string;
  number: number;
  kind: ContractKind;
  status: ContractStatus;
  origin: 'COMPANY' | 'TECHNICIAN';
  contractDate: string;
  months: number;
  firstDueDate: string;
  totalValue: string;
  downPayment: string;
  financedAmount: string;
  commissionRate: string | null;
  commissionAmount: string;
  salesInvoiceId: string | null;
  note: string | null;
  customer: Ref;
  originRepresentative: Ref | null;
  paid: string;
  unpaid: string;
  overdue: string;
  nextDue: { dueDate: string; amount: string } | null;
}

export interface Installment {
  id: string;
  sequence: number;
  dueDate: string;
  amount: string;
  paidAmount: string;
  status: 'PENDING' | 'PARTIAL' | 'PAID' | 'CANCELLED';
  overdue: boolean;
  isAdjusted: boolean;
}

export interface Visit {
  id: string;
  sequence: number;
  plannedDate: string;
  stageNos: number[];
  allocatedValue: string;
  status: 'PLANNED' | 'DONE' | 'CANCELLED';
  doneAt: string | null;
  overdue: boolean;
}

export interface Termination {
  id: string;
  terminationDate: string;
  refundPolicy: string;
  paidAmount: string;
  deduction: string;
  refundAmount: string;
  deviceReturned: boolean;
  unpaidPolicy: string;
  unpaidAmount: string;
  cancelledAmount: string;
  writtenOffAmount: string;
  commissionPolicy: string;
  commissionReversed: string;
  reason: string;
}

export interface ContractDetail extends ContractSummary {
  filter: { id: string; serialNo: string | null; installedAt: string; model: { id: string; nameAr: string; nameEn: string | null } } | null;
  deliveredValue: string | null;
  installments: Installment[];
  visits: Visit[];
  termination: Termination | null;
}

const STATUS: Record<ContractStatus, [string, string, BadgeTone]> = {
  ACTIVE: ['ساري', 'Active', 'info'],
  COMPLETED: ['مسدد بالكامل', 'Paid in full', 'ok'],
  CANCELLED: ['منتهي مبكرًا', 'Terminated', 'muted'],
  DEFAULTED: ['متعثر', 'Defaulted', 'danger'],
};
export const contractStatus = (s: ContractStatus, tr: Tr) => ({ label: tr(STATUS[s][0], STATUS[s][1]), tone: STATUS[s][2] });

export const kindLabel = (k: ContractKind, tr: Tr) => (k === 'DEVICE_SALE' ? tr('بيع فلتر بالتقسيط', 'Filter on installments') : tr('عقد صيانة', 'Maintenance contract'));

const INST: Record<Installment['status'], [string, string, BadgeTone]> = {
  PENDING: ['لم يُدفع', 'Unpaid', 'muted'],
  PARTIAL: ['مدفوع جزئيًا', 'Part paid', 'warn'],
  PAID: ['مدفوع', 'Paid', 'ok'],
  CANCELLED: ['ملغي', 'Cancelled', 'muted'],
};
export const installmentStatus = (i: Installment, tr: Tr) =>
  i.overdue ? { label: tr('متأخر', 'Overdue'), tone: 'danger' as BadgeTone } : { label: tr(INST[i.status][0], INST[i.status][1]), tone: INST[i.status][2] };

export const name = (x: { nameAr: string; nameEn?: string | null } | null | undefined, lang: string) => (x ? (lang === 'ar' ? x.nameAr : x.nameEn || x.nameAr) : '—');

export const REFUND: Record<string, [string, string]> = { FULL: ['استرداد كامل', 'Full refund'], PARTIAL: ['استرداد مع خصم', 'Refund minus a deduction'], NONE: ['بدون استرداد', 'No refund'] };
export const UNPAID: Record<string, [string, string]> = { CANCEL: ['إلغاء الباقي', 'Cancel it'], KEEP_AS_DEBT: ['يبقى دين على العميل', 'Keep it as a debt'], WRITE_OFF: ['إعدام كدين معدوم', 'Write it off'] };
export const COMMISSION: Record<string, [string, string]> = { REVERSE_PROPORTIONAL: ['خصم بنسبة ما لم تحصله الشركة', 'Reverse in proportion'], REVERSE_FULL: ['خصم العمولة كلها', 'Reverse in full'], KEEP: ['تبقى للفني', 'Keep'] };
