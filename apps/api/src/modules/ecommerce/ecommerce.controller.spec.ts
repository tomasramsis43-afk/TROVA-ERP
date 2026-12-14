import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import { tenantStorage } from '../../database/tenant-context';
import { EcommerceController } from './ecommerce.controller';

const CONNECTION = {
  id: 'conn-1',
  platform: 'SHOPIFY',
  isActive: true,
  webhookSecret: 'webhook-test-secret-1234567890',
  organizationId: 'org-1',
};

function request(body: unknown, signature?: string, rawBody?: Buffer) {
  return {
    headers: signature ? { 'x-shopify-hmac-sha256': signature } : {},
    rawBody: rawBody ?? Buffer.from(JSON.stringify(body)),
  } as any;
}

describe('EcommerceController webhook', () => {
  it('verifies the signature and imports with the connection tenant', async () => {
    const body = { id: 123 };
    const raw = Buffer.from(JSON.stringify(body));
    const signature = createHmac('sha256', CONNECTION.webhookSecret).update(raw).digest('base64');
    let tenant: unknown;
    const svc = {
      findConnection: jest.fn().mockResolvedValue(CONNECTION),
      importOrder: jest.fn(async () => {
        tenant = tenantStorage.getStore();
        return { status: 'IMPORTED' };
      }),
    } as any;

    await new EcommerceController(svc).webhook('SHOPIFY', CONNECTION.id, body, request(body, signature, raw));

    expect(svc.findConnection).toHaveBeenCalledWith(CONNECTION.id);
    expect(svc.importOrder).toHaveBeenCalledWith(CONNECTION.id, body);
    expect(tenant).toEqual({ organizationId: 'org-1', bypass: false });
  });

  it('rejects a bad signature before importing', async () => {
    const body = { id: 123 };
    const svc = { findConnection: jest.fn().mockResolvedValue(CONNECTION), importOrder: jest.fn() } as any;
    await expect(
      new EcommerceController(svc).webhook('SHOPIFY', CONNECTION.id, body, request(body, 'deadbeef')),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(svc.importOrder).not.toHaveBeenCalled();
  });

  it('rejects connections without an active webhook secret', async () => {
    const svc = {
      findConnection: jest.fn().mockResolvedValue({ ...CONNECTION, isActive: false }),
      importOrder: jest.fn(),
    } as any;
    await expect(
      new EcommerceController(svc).webhook('SHOPIFY', CONNECTION.id, {}, request({})),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('requires the raw body for HMAC verification', async () => {
    const svc = { findConnection: jest.fn(), importOrder: jest.fn() } as any;
    await expect(
      new EcommerceController(svc).webhook('SHOPIFY', CONNECTION.id, {}, { headers: {}, rawBody: undefined } as any),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
