import { BadRequestException } from '@nestjs/common';
import { WhatsAppService } from './whatsapp.service';

describe('WhatsAppService', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    jest.restoreAllMocks();
  });

  it('reports configuration without exposing the token', () => {
    process.env.WHATSAPP_TOKEN = '';
    expect(new WhatsAppService({} as any).configured()).toBe(false);
    process.env.WHATSAPP_TOKEN = 'token-value';
    process.env.WHATSAPP_PHONE_NUMBER_ID = 'phone-id';
    const result = JSON.stringify({ configured: new WhatsAppService({} as any).configured() });
    expect(result).not.toContain('token-value');
  });

  it('builds an Arabic invoice summary and sends it to the customer phone', async () => {
    process.env.WHATSAPP_TOKEN = 'token-value';
    process.env.WHATSAPP_PHONE_NUMBER_ID = 'phone-id';
    const prisma = {
      salesInvoice: {
        findUnique: jest.fn().mockResolvedValue({
          number: 'INV-7',
          invoiceDate: new Date('2026-01-02T10:00:00.000Z'),
          total: { toString: () => '575.00' },
          vatTotal: { toString: () => '70.00' },
          customer: { phone: '+20 100 123 4567' },
          lines: [{ baseQty: '2', lineNet: '500.00', product: { nameAr: 'منتج' } }],
        }),
      },
    } as any;
    const svc = new WhatsAppService(prisma);
    const send = jest.spyOn(svc, 'sendText').mockResolvedValue({ messageId: 'wamid.1' });

    const result = await svc.sendInvoice('invoice-id');

    expect(result).toEqual({ messageId: 'wamid.1', to: '+20 100 123 4567' });
    expect(send.mock.calls[0][0]).toBe('+20 100 123 4567');
    expect(send.mock.calls[0][1]).toContain('INV-7');
    expect(send.mock.calls[0][1]).toContain('575.00 EGP');
    expect(send.mock.calls[0][1]).toContain('منتج');
  });

  it('fails clearly when the customer has no phone', async () => {
    const prisma = {
      salesInvoice: { findUnique: jest.fn().mockResolvedValue({ customer: null }) },
    } as any;
    await expect(new WhatsAppService(prisma).sendInvoice('invoice-id')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('posts a text message through the Graph API', async () => {
    process.env.WHATSAPP_TOKEN = 'token-value';
    process.env.WHATSAPP_PHONE_NUMBER_ID = 'phone-id';
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ messages: [{ id: 'wamid.2' }] }),
    });
    (global as any).fetch = fetchMock;

    const result = await new WhatsAppService({} as any).sendText('+20 100 123 4567', 'مرحبا');
    expect(result).toEqual({ messageId: 'wamid.2' });
    expect(fetchMock.mock.calls[0][0]).toContain('v20.0/phone-id/messages');
    expect(JSON.stringify(fetchMock.mock.calls[0][1].body)).toContain('01001234567');
  });
});
