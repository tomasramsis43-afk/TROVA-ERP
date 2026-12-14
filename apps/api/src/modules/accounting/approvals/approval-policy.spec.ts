import { dec } from '@erp/accounting-engine';
import { DEFAULT_VOUCHER_THRESHOLD, isValidThreshold, readThreshold, requiresApproval, voucherNeedsApproval } from './approval-policy';

describe('approval policy', () => {
  const t = dec('50000');

  it('requires approval at and above the threshold, not below', () => {
    expect(requiresApproval('49999.99', t)).toBe(false);
    expect(requiresApproval('50000.00', t)).toBe(true);
    expect(requiresApproval('120000', t)).toBe(true);
  });

  it('a threshold of 0 switches the control off', () => {
    expect(requiresApproval('9999999', dec('0'))).toBe(false);
  });

  it('receipts never wait for approval; payments and transfers do', () => {
    expect(voucherNeedsApproval('RECEIPT', '900000', t)).toBe(false);
    expect(voucherNeedsApproval('PAYMENT', '60000', t)).toBe(true);
    expect(voucherNeedsApproval('TRANSFER', '60000', t)).toBe(true);
  });

  it('a missing or malformed stored value falls back to the default instead of disabling the control', () => {
    expect(readThreshold(undefined, DEFAULT_VOUCHER_THRESHOLD).toFixed(2)).toBe('50000.00');
    expect(readThreshold('abc', DEFAULT_VOUCHER_THRESHOLD).toFixed(2)).toBe('50000.00');
    expect(readThreshold('-5', DEFAULT_VOUCHER_THRESHOLD).toFixed(2)).toBe('50000.00');
    expect(readThreshold('0', DEFAULT_VOUCHER_THRESHOLD).toFixed(2)).toBe('0.00');
    expect(readThreshold('25000.50', DEFAULT_VOUCHER_THRESHOLD).toFixed(2)).toBe('25000.50');
  });

  it('validates threshold input', () => {
    expect(isValidThreshold('0')).toBe(true);
    expect(isValidThreshold('100.5')).toBe(true);
    expect(isValidThreshold('-1')).toBe(false);
    expect(isValidThreshold('1.234')).toBe(false);
    expect(isValidThreshold(5)).toBe(false);
  });
});
