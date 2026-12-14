

export interface FinAcc { id: string; code: string; kind: 'CASHBOX' | 'BANK'; nameAr: string; nameEn: string; bankName?: string | null; accountNumber?: string | null; balance: string }
export interface Voucher {
  id: string; number: number; type: 'RECEIPT' | 'PAYMENT' | 'TRANSFER'; date: string; amount: string; status: string;
  description: string; financialAccountId: string; toFinancialAccountId?: string | null; partyType?: string | null; partyId?: string | null;
  financialAccount?: { code: string; nameAr: string }; representativeId?: string | null;
}
export interface Cheque {
  id: string; number?: number; chequeNumber: string; bankName: string; direction: 'INCOMING' | 'OUTGOING'; status: string;
  amount: string; receivedDate?: string; issueDate?: string; dueDate: string; customerId?: string; supplierId?: string;
  customer?: { code: string; nameAr: string }; supplier?: { code: string; nameAr: string };
}
export interface CashStmtRow {
  entryId: string;
  entryNumber: number;
  entryDate: string;
  createdAt: string;
  source: string;
  description: string;
  debit: string;
  credit: string;
  balance: string;
}
/* ---------------- cheques ---------------- */

/* ---------------- approvals (maker-checker) ---------------- */

export interface ApprovalRequest {
  id: string; number: number; kind: string; amount: string; summary: string; status: 'PENDING' | 'APPROVED' | 'REJECTED';
  requestedById: string; requestedAt: string; decidedAt?: string | null; decisionNote?: string | null;
}
export interface ApprovalPolicy { voucherThreshold: string; journalThreshold: string }
