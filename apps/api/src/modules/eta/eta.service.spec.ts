import { BadRequestException } from '@nestjs/common';
import * as forge from 'node-forge';
import { EtaService } from './eta.service';

function dec(value: number): any {
  return {
    toString: () => String(value),
    toFixed: (digits: number) => value.toFixed(digits),
    gt: (other: unknown) => value > Number(other),
    minus: (other: unknown) => dec(value - Number(other)),
    times: (other: unknown) => dec(value * Number(other)),
    dividedBy: (other: unknown) => dec(value / Number(other)),
  };
}

function service() {
  const prisma = {
    salesInvoice: { findUnique: jest.fn(), update: jest.fn() },
  } as any;
  const admin = { companyProfile: jest.fn().mockResolvedValue({ nameAr: 'شركتنا', address: 'القاهرة' }) } as any;
  return { svc: new EtaService(prisma, admin), prisma, admin };
}

describe('EtaService', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    jest.restoreAllMocks();
  });

  it('reports missing configuration without echoing secrets', () => {
    process.env.ETA_CLIENT_ID = '';
    const { svc } = service();
    expect(svc.configured()).toBe(false);
  });

  it('builds an ETA document with invoice-level VAT distributed over lines', async () => {
    const { svc, prisma } = service();
    prisma.salesInvoice.findUnique.mockResolvedValue({
      status: 'POSTED',
      invoiceDate: new Date('2026-01-02T10:00:00.000Z'),
      number: 'INV-1',
      customer: null,
      subtotal: dec(100),
      discountTotal: dec(0),
      vatTotal: dec(14),
      total: dec(114),
      lines: [{ baseQty: dec(2), unitPrice: dec(50), lineNet: dec(100), product: { code: 'P1', nameAr: 'منتج' } }],
    });

    const doc = await svc.buildInvoiceDocument('invoice-id') as any;

    expect(doc.issuer.name).toBe('شركتنا');
    expect(doc.internalId).toBe('INV-1');
    expect(doc.totalAmount).toBe(114);
    expect(doc.taxTotals).toEqual([{ taxType: 'T1', amount: 14 }]);
    expect(doc.invoiceLines[0].taxableItems).toEqual([{ taxType: 'T1', amount: 14, subType: 'V009', rate: 14 }]);
  });

  it('rejects drafts and missing invoices', async () => {
    const { svc, prisma } = service();
    prisma.salesInvoice.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({ status: 'DRAFT' });
    await expect(svc.buildInvoiceDocument('missing')).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.buildInvoiceDocument('draft')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('signs a document with a generated test eSeal', () => {
    const keys = forge.pki.rsa.generateKeyPair(1024);
    const cert = forge.pki.createCertificate();
    cert.publicKey = keys.publicKey;
    cert.serialNumber = '01';
    cert.validity.notBefore = new Date(Date.now() - 60_000);
    cert.validity.notAfter = new Date(Date.now() + 86_400_000);
    const attrs = [{ name: 'commonName', value: 'ERP test eSeal' }];
    cert.setSubject(attrs);
    cert.setIssuer(attrs);
    cert.sign(keys.privateKey, forge.md.sha256.create());
    const p12 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, cert, 'test-pass');
    process.env.ETA_CERT_PFX_BASE64 = forge.util.encode64(forge.asn1.toDer(p12).getBytes());
    process.env.ETA_CERT_PASSWORD = 'test-pass';

    const signature = (service().svc as any).signDocument({ documentType: 'i', internalId: 'INV-1' });
    expect(typeof signature).toBe('string');
    expect(signature.length).toBeGreaterThan(100);
    expect(() => Buffer.from(signature, 'base64')).not.toThrow();
  });

  it('caches the OAuth client-credentials token', async () => {
    process.env.ETA_CLIENT_ID = 'client';
    process.env.ETA_CLIENT_SECRET = 'secret';
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ access_token: 'token-value', expires_in: 3600 }),
    });
    (global as any).fetch = fetchMock;

    const { svc } = service();
    expect(await svc.accessToken()).toBe('token-value');
    expect(await svc.accessToken()).toBe('token-value');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain('/connect/token');
  });
});
