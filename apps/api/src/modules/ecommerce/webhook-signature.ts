import { createHmac, timingSafeEqual } from 'node:crypto';

/** Header names used by the supported platforms, plus a generic fallback for manual integrations. */
const HEADER_NAMES: Record<string, string[]> = {
  SHOPIFY: ['x-shopify-hmac-sha256'],
  SALLA: ['x-salla-signature', 'x-webhook-signature'],
  ZID: ['x-zid-signature', 'x-webhook-signature'],
};
const GENERIC_HEADERS = ['x-webhook-signature', 'x-signature'];

function headerValue(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  if (Array.isArray(value) && typeof value[0] === 'string') return value[0];
  return undefined;
}

/** Reads the signature header for a platform without depending on Express' lower-casing guarantees. */
export function webhookSignatureHeader(headers: Record<string, unknown>, platform: string): string | undefined {
  const names = [...(HEADER_NAMES[platform.toUpperCase()] ?? []), ...GENERIC_HEADERS];
  for (const name of names) {
    const value = headerValue(headers[name]) ?? headerValue(headers[name.toUpperCase()]);
    if (value) return value;
  }
  return undefined;
}

/**
 * Verifies an HMAC-SHA256 signature over the *raw* request body.
 * Shopify sends base64; Salla/Zid send hex. Both encodings are accepted for
 * manual integrations, but the platform's native encoding is tried first.
 */
export function verifyWebhookSignature(
  secret: string | undefined | null,
  rawBody: Buffer | string,
  providedSignature: string | undefined,
  platform: string,
): boolean {
  if (!secret || !providedSignature) return false;
  const body = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody);
  const signature = providedSignature.trim().replace(/^sha256=/i, '');
  if (!signature) return false;

  const encodings: Array<'base64' | 'hex'> = platform.toUpperCase() === 'SHOPIFY' ? ['base64', 'hex'] : ['hex', 'base64'];
  for (const encoding of encodings) {
    const expected = createHmac('sha256', secret).update(body).digest(encoding);
    const a = Buffer.from(expected, encoding);
    const b = Buffer.from(signature, encoding);
    if (a.length === b.length && a.length > 0 && timingSafeEqual(a, b)) return true;
  }
  return false;
}
