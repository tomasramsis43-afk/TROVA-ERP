import { CartLine, CustomerPrice, Product, isPositiveQuantity, lineTotal, stockShortages } from './cart';
import { addMonths } from './filters';
import { Scaled, format } from './money';
import { OutboxItem } from './outbox';
import { isValidDate, isValidMoney, parseMoney } from './validation';

export type ContractKind = 'DEVICE_SALE' | 'MAINTENANCE';

/** A filter model the technician can install or sell with a contract (from the sync snapshot). */
export interface FilterModelOption {
  id: string;
  nameAr: string;
  nameEn: string | null;
  stages: { stageNo: number; nameAr: string; nameEn: string | null; intervalMonths: number }[];
}

export interface SignForm {
  kind: ContractKind;
  customerId: string;
  contractDate: string;
  months: string;
  /** Empty = one month after the contract date, as the server does. */
  firstDueDate: string;
  downPayment: string;
  note: string;
  /** DEVICE_SALE: items from the van, always at the customer's price. */
  lines: CartLine[];
  installFilterModelId: string | null;
  /** MAINTENANCE: the contract value and the customer's installed filter it maintains. */
  totalValue: string;
  customerFilterId: string | null;
}

export interface SignContext {
  today: string;
  products: Map<string, Product>;
  prices: CustomerPrice[];
  vanStock: Map<string, string>;
}

export type SignError =
  | 'NO_LINES' | 'BAD_QTY' | 'SHORTAGE' | 'BAD_MONTHS' | 'BAD_DATE' | 'FUTURE' | 'BAD_FIRST_DUE'
  | 'BAD_DOWN' | 'DOWN_TOO_MUCH' | 'NO_FILTER' | 'BAD_VALUE';

/** The usual contract lengths offered as one tap; any 1–120 can be typed. */
export const MONTH_CHOICES = [3, 6, 9, 12, 18, 24] as const;

export function parseMonths(value: string): number | null {
  if (!/^\d{1,3}$/.test(value.trim())) return null;
  const n = Number(value.trim());
  return n >= 1 && n <= 120 ? n : null;
}

/** Contract value in piastres: the van items at the customer's price, or the typed maintenance value. */
export function contractTotal(form: SignForm, ctx: Pick<SignContext, 'products' | 'prices'>): Scaled {
  if (form.kind === 'MAINTENANCE') return isValidMoney(form.totalValue, false) ? parseMoney(form.totalValue) : 0n;
  let total = 0n;
  for (const l of form.lines) {
    const p = ctx.products.get(l.productId);
    if (p && isPositiveQuantity(l.quantity)) total += lineTotal(p, l, form.customerId, ctx.prices, 'RETAIL');
  }
  return total;
}

/** Same split as the server: equal parts rounded down to the piastre, the remainder on the last one. */
export function splitEqual(total: Scaled, n: number): Scaled[] {
  if (n < 1) return [];
  const part = total / BigInt(n);
  return Array.from({ length: n }, (_, i) => (i === n - 1 ? total - part * BigInt(n - 1) : part));
}

export interface SignPreview {
  total: string;
  down: string;
  financed: string;
  /** The usual installment and the last one (which carries the rounding). */
  installment: string;
  lastInstallment: string;
  firstDue: string;
  lastDue: string;
}

export function preview(form: SignForm, ctx: Pick<SignContext, 'products' | 'prices'>): SignPreview | null {
  const months = parseMonths(form.months);
  if (!months || !isValidDate(form.contractDate)) return null;
  const total = contractTotal(form, ctx);
  const down = isValidMoney(form.downPayment || '0') ? parseMoney(form.downPayment || '0') : 0n;
  const financed = total - down > 0n ? total - down : 0n;
  const parts = splitEqual(financed, months);
  const firstDue = form.firstDueDate && isValidDate(form.firstDueDate) ? form.firstDueDate : addMonths(form.contractDate, 1);
  return {
    total: format(total, 2),
    down: format(down, 2),
    financed: format(financed, 2),
    installment: format(parts[0] ?? 0n, 2),
    lastInstallment: format(parts[parts.length - 1] ?? 0n, 2),
    firstDue,
    lastDue: addMonths(firstDue, months - 1),
  };
}

/** Everything the server would refuse, checked before the contract is saved on the phone. */
export function checkSign(form: SignForm, ctx: SignContext): SignError | null {
  if (!isValidDate(form.contractDate)) return 'BAD_DATE';
  if (form.contractDate > ctx.today) return 'FUTURE';
  if (!parseMonths(form.months)) return 'BAD_MONTHS';
  if (form.firstDueDate && (!isValidDate(form.firstDueDate) || form.firstDueDate < form.contractDate)) return 'BAD_FIRST_DUE';
  if (form.kind === 'DEVICE_SALE') {
    if (form.lines.length === 0) return 'NO_LINES';
    if (form.lines.some((l) => !isPositiveQuantity(l.quantity))) return 'BAD_QTY';
    if (stockShortages(ctx.products, form.lines, ctx.vanStock).length) return 'SHORTAGE';
  } else {
    if (!form.customerFilterId) return 'NO_FILTER';
    if (!isValidMoney(form.totalValue, false)) return 'BAD_VALUE';
  }
  if (form.downPayment.trim() && !isValidMoney(form.downPayment)) return 'BAD_DOWN';
  if (form.downPayment.trim() && parseMoney(form.downPayment) > contractTotal(form, ctx)) return 'DOWN_TOO_MUCH';
  return null;
}

/** Only fields the server accepts for CONTRACT_SIGN; it adds the van, the custody box and the technician itself. */
export function signPayload(form: SignForm): Record<string, unknown> {
  const down = form.downPayment.trim() && parseMoney(form.downPayment) > 0n ? format(parseMoney(form.downPayment), 2) : null;
  return {
    kind: form.kind,
    customerId: form.customerId,
    contractDate: form.contractDate,
    months: parseMonths(form.months),
    ...(form.firstDueDate ? { firstDueDate: form.firstDueDate } : {}),
    ...(down ? { downPayment: down } : {}),
    ...(form.note.trim() ? { note: form.note.trim().slice(0, 500) } : {}),
    ...(form.kind === 'DEVICE_SALE'
      ? {
          lines: form.lines.map((l) => ({ productId: l.productId, quantity: l.quantity.trim() })),
          ...(form.installFilterModelId ? { installFilterModelId: form.installFilterModelId } : {}),
        }
      : { totalValue: format(parseMoney(form.totalValue), 2), customerFilterId: form.customerFilterId }),
  };
}

export interface PendingSigned { opId: string; customerId: string; kind: ContractKind; contractDate: string; months: number }

/** Contracts signed on this phone that the server has not accepted yet. */
export function pendingSignedContracts(outbox: OutboxItem[]): PendingSigned[] {
  return outbox
    .filter((o) => o.type === 'CONTRACT_SIGN' && o.status === 'PENDING')
    .map((o) => ({
      opId: o.opId,
      customerId: String(o.payload.customerId ?? ''),
      kind: (o.payload.kind === 'MAINTENANCE' ? 'MAINTENANCE' : 'DEVICE_SALE') as ContractKind,
      contractDate: String(o.payload.contractDate ?? ''),
      months: Number(o.payload.months ?? 0),
    }));
}

/** Filters installed on this phone that the server has not accepted yet. */
export function pendingInstalls(outbox: OutboxItem[]): { opId: string; customerId: string; filterModelId: string; installedAt: string }[] {
  return outbox
    .filter((o) => o.type === 'FILTER_INSTALL' && o.status === 'PENDING')
    .map((o) => ({
      opId: o.opId,
      customerId: String(o.payload.customerId ?? ''),
      filterModelId: String(o.payload.filterModelId ?? ''),
      installedAt: String(o.payload.installedAt ?? ''),
    }));
}
