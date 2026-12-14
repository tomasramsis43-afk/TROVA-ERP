import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { ExternalHttpService } from '../../common/http/external-http.service';
import { OperationalSignals } from '../../common/observability/operational-signals.service';
import { RedisService } from '../../infra/redis/redis.service';

@Injectable()
export class WhatsAppService {
  private readonly logger = new Logger(WhatsAppService.name);
  private readonly prisma: PrismaService;
  private readonly http: ExternalHttpService;

  constructor(prisma: PrismaService, http?: ExternalHttpService) {
    this.prisma = prisma;
    this.http = http ?? new ExternalHttpService(new RedisService(null), new OperationalSignals());
  }

  configured(): boolean {
    return Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
  }

  private baseUrl(): string {
    const version = process.env.WHATSAPP_API_VERSION ?? 'v20.0';
    return `https://graph.facebook.com/${version}/${process.env.WHATSAPP_PHONE_NUMBER_ID}`;
  }

  /** Sends a free-form text message (only allowed within the 24h customer service window). */
  async sendText(to: string, text: string): Promise<{ messageId: string }> {
    if (!this.configured()) throw new BadRequestException('WhatsApp is not configured');
    const phone = to.replace(/[^\d]/g, '');
    if (!phone) throw new BadRequestException('Recipient phone is required');
    const res = await this.http.request('whatsapp', `${this.baseUrl()}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: phone,
        type: 'text',
        text: { body: text },
      }),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      this.logger.error(`WhatsApp send failed: ${JSON.stringify(json)}`);
      throw new BadRequestException(`WhatsApp send failed (${res.status}): ${JSON.stringify(json)}`);
    }
    const messageId = String((json as any)?.messages?.[0]?.id ?? '');
    return { messageId };
  }

  /** Builds and sends a sales-invoice summary to the customer's phone. */
  async sendInvoice(invoiceId: string): Promise<{ messageId: string; to: string }> {
    const inv = await this.prisma.salesInvoice.findUnique({
      where: { id: invoiceId },
      include: { customer: true, lines: { include: { product: true } } },
    });
    if (!inv) throw new BadRequestException('Invoice not found');
    if (!inv.customer?.phone) throw new BadRequestException('Customer has no phone number');
    const lines = inv.lines.map((l) => `• ${l.product?.nameAr ?? l.productId} x${l.baseQty} = ${l.lineNet}`).join('\n');
    const text = [
      `فاتورة #${inv.number}`,
      `التاريخ: ${new Date(inv.invoiceDate).toLocaleDateString('ar-EG')}`,
      `الإجمالي: ${inv.total} EGP`,
      `الضريبة: ${inv.vatTotal} EGP`,
      '---',
      lines,
      '---',
      'شكراً لتعاملكم معنا',
    ].join('\n');
    const { messageId } = await this.sendText(inv.customer.phone, text);
    return { messageId, to: inv.customer.phone };
  }
}