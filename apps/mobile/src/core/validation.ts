/** Shared input validation. All money goes through the BigInt decimal helpers; screens must not use Number(). */
import { Scaled, format, parseScaled } from './money';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const MONEY = /^-?\d{1,14}(?:\.\d{1,2})?$/;
const QUANTITY = /^\d{1,10}(?:\.\d{1,4})?$/;

export function isValidDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function isValidMoney(value: string, allowZero = true): boolean {
  if (!MONEY.test(value.trim())) return false;
  const parsed = parseMoney(value);
  return allowZero ? true : parsed > 0n;
}

export function isValidQuantity(value: string): boolean {
  return QUANTITY.test(value.trim()) && parseQuantity(value) > 0n;
}

export function parseMoney(value: string): Scaled {
  return parseScaled(value.trim(), 2);
}

export function parseQuantity(value: string): Scaled {
  return parseScaled(value.trim(), 4);
}

export function moneyFromInput(value: string): string {
  return format(parseMoney(value), 2);
}

/** Exact difference of two decimal strings; used for cash/stock variance instead of JS floats. */
export function moneyDifference(actual: string, expected: string, scale = 2): string {
  return format(parseScaled(actual.trim() || '0', scale) - parseScaled(expected.trim() || '0', scale), scale);
}

export function isPositiveInteger(value: string): boolean {
  return /^\d{1,10}$/.test(value.trim());
}
