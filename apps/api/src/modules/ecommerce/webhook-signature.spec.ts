import { createHmac } from 'node:crypto';
import { verifyWebhookSignature, webhookSignatureHeader } from './webhook-signature';

const SECRET = 'webhook-test-secret-1234567890';
const BODY = Buffer.from(JSON.stringify({ id: 42, total: '100.00' }));

describe('webhook signature verification', () => {
  it('accepts Shopify base64 HMAC over the exact raw body', () => {
    const signature = createHmac('sha256', SECRET).update(BODY).digest('base64');
    expect(verifyWebhookSignature(SECRET, BODY, signature, 'SHOPIFY')).toBe(true);
  });

  it('accepts Salla/Zid hex HMAC with the sha256= prefix', () => {
    const signature = createHmac('sha256', SECRET).update(BODY).digest('hex');
    expect(verifyWebhookSignature(SECRET, BODY, `sha256=${signature}`, 'SALLA')).toBe(true);
    expect(verifyWebhookSignature(SECRET, BODY, signature, 'ZID')).toBe(true);
  });

  it('rejects a wrong secret, missing signature and tampered body', () => {
    const signature = createHmac('sha256', SECRET).update(BODY).digest('hex');
    expect(verifyWebhookSignature('wrong-secret', BODY, signature, 'SALLA')).toBe(false);
    expect(verifyWebhookSignature(SECRET, BODY, undefined, 'SALLA')).toBe(false);
    expect(verifyWebhookSignature(SECRET, Buffer.from('{}'), signature, 'SALLA')).toBe(false);
  });

  it('reads platform-specific and generic signature headers', () => {
    expect(webhookSignatureHeader({ 'x-shopify-hmac-sha256': 'abc' }, 'shopify')).toBe('abc');
    expect(webhookSignatureHeader({ 'X-SALLA-SIGNATURE': ['def', 'ghi'] }, 'SALLA')).toBe('def');
    expect(webhookSignatureHeader({ 'x-webhook-signature': 'jkl' }, 'ZID')).toBe('jkl');
    expect(webhookSignatureHeader({}, 'SHOPIFY')).toBeUndefined();
  });
});
