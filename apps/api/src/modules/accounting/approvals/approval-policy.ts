import { Decimal, MoneyInput, dec } from '@erp/accounting-engine';

/**
 * Approval policy (maker-checker). Documents at or above a threshold are not posted by their creator alone.
 * A threshold of 0 switches the control off for that kind of document.
 */
export const DEFAULT_VOUCHER_THRESHOLD = '50000.00';
export const DEFAULT_JOURNAL_THRESHOLD = '50000.00';
export const POLICY_SETTING_PREFIX = 'approval.';
export const VOUCHER_THRESHOLD_KEY = 'approval.voucher.threshold';
export const JOURNAL_THRESHOLD_KEY = 'approval.journal.threshold';

const MONEY = /^\d{1,14}(\.\d{1,2})?$/;

export function isValidThreshold(value: unknown): value is string {
  return typeof value === 'string' && MONEY.test(value.trim());
}

/** Reads a stored setting; anything missing or malformed falls back to the default so the control never silently turns off. */
export function readThreshold(stored: unknown, fallback: string): Decimal {
  const raw = typeof stored === 'number' ? String(stored) : stored;
  return dec(isValidThreshold(raw) ? raw.trim() : fallback);
}

/** True when the amount is at or above an enabled threshold. */
export function requiresApproval(amount: MoneyInput, threshold: Decimal): boolean {
  return threshold.gt(0) && dec(amount).gte(threshold);
}

/** Payments and transfers move money out; receipts never wait for approval. */
export function voucherNeedsApproval(type: string, amount: MoneyInput, threshold: Decimal): boolean {
  return type !== 'RECEIPT' && requiresApproval(amount, threshold);
}
