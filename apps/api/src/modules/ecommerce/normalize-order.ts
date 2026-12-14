/** Platform-agnostic order shape used by the webhook importer. */
export interface NormalizedLine {
  sku?: string;
  name: string;
  quantity: number;
  price: number;
}

export interface NormalizedOrder {
  remoteId: string;
  number?: string;
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string;
  total: number;
  currency: string;
  lines: NormalizedLine[];
}

function text(value: unknown): string | undefined {
  return value === undefined || value === null ? undefined : String(value);
}

function number(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/**
 * Converts a raw Salla/Zid/Shopify payload into one shape.
 * Kept pure so webhook payload variations are covered by unit tests without a database.
 */
export function normalizeOrder(platform: string, payload: any): NormalizedOrder | null {
  const p = platform.toUpperCase();
  if (p === 'SHOPIFY') {
    const o = payload ?? {};
    return {
      remoteId: text(o.id) ?? '',
      number: text(o.order_number),
      customerName: o.customer ? `${o.customer.first_name ?? ''} ${o.customer.last_name ?? ''}`.trim() || undefined : undefined,
      customerPhone: text(o.customer?.phone ?? o.phone),
      customerEmail: text(o.customer?.email ?? o.email),
      total: number(o.total_price),
      currency: text(o.currency) ?? 'EGP',
      lines: (o.line_items ?? []).map((l: any) => ({
        sku: text(l.sku),
        name: text(l.title ?? l.name) ?? 'Item',
        quantity: number(l.quantity, 1),
        price: number(l.price),
      })),
    };
  }

  if (p === 'SALLA') {
    const o = payload?.data ?? payload ?? {};
    return {
      remoteId: text(o.id) ?? '',
      number: text(o.reference_id),
      customerName: text(o.customer?.name ?? o.customer_name),
      customerPhone: text(o.customer?.mobile ?? o.customer?.phone),
      customerEmail: text(o.customer?.email),
      total: number(o.amounts?.total?.amount ?? o.total),
      currency: text(o.amounts?.total?.currency ?? o.currency) ?? 'EGP',
      lines: (o.items ?? []).map((l: any) => ({
        sku: text(l.sku),
        name: text(l.name) ?? 'Item',
        quantity: number(l.quantity, 1),
        price: number(l.price?.amount ?? l.price),
      })),
    };
  }

  if (p === 'ZID') {
    const o = payload ?? {};
    return {
      remoteId: text(o.id) ?? '',
      number: text(o.order_number),
      customerName: text(o.customer?.name),
      customerPhone: text(o.customer?.mobile),
      customerEmail: text(o.customer?.email),
      total: number(o.total ?? o.order_total),
      currency: text(o.currency) ?? 'EGP',
      lines: (o.products ?? o.items ?? []).map((l: any) => ({
        sku: text(l.sku),
        name: text(l.name) ?? 'Item',
        quantity: number(l.quantity, 1),
        price: number(l.price),
      })),
    };
  }

  return null;
}
