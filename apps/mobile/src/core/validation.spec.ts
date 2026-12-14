import { isValidDate, isValidMoney, isValidQuantity, moneyDifference, moneyFromInput, parseMoney, parseQuantity } from './validation';

describe('money validation', () => {
  it('accepts only server-compatible money strings', () => {
    expect(isValidMoney('12.34')).toBe(true);
    expect(isValidMoney('0.00')).toBe(true);
    expect(isValidMoney('0', false)).toBe(false);
    expect(isValidMoney('12.345')).toBe(false);
    expect(isValidMoney('1e3')).toBe(false);
    expect(isValidMoney('')).toBe(false);
  });

  it('parses and formats exactly with BigInt', () => {
    expect(parseMoney('0.10').toString()).toBe('10');
    expect(parseQuantity('1.5000').toString()).toBe('15000');
    expect(moneyFromInput('7.1')).toBe('7.10');
    expect(moneyFromInput('0007')).toBe('7.00');
  });

  it('computes variances without floating point', () => {
    expect(moneyDifference('0.3', '0.2')).toBe('0.10');
    expect(moneyDifference('1.1', '2.2')).toBe('-1.10');
    expect(moneyDifference('1.0001', '1.0000', 4)).toBe('0.0001');
  });
});

describe('date and quantity validation', () => {
  it('rejects impossible calendar dates', () => {
    expect(isValidDate('2026-11-27')).toBe(true);
    expect(isValidDate('2026-02-30')).toBe(false);
    expect(isValidDate('27-11-2026')).toBe(false);
  });
  it('rejects zero and negative quantities', () => {
    expect(isValidQuantity('0.5')).toBe(true);
    expect(isValidQuantity('0')).toBe(false);
    expect(isValidQuantity('-1')).toBe(false);
    expect(isValidQuantity('1.00001')).toBe(false);
  });
});
