import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { ExternalHttpService } from '../../common/http/external-http.service';
import { OperationalSignals } from '../../common/observability/operational-signals.service';
import { RedisService } from '../../infra/redis/redis.service';

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);
  private readonly prisma: PrismaService;
  private readonly http: ExternalHttpService;

  constructor(prisma: PrismaService, http?: ExternalHttpService) {
    this.prisma = prisma;
    this.http = http ?? new ExternalHttpService(new RedisService(null), new OperationalSignals());
  }

  configured(): boolean {
    return Boolean(process.env.GOOGLE_VISION_API_KEY);
  }

  /** Runs OCR on a base64-encoded image and returns extracted text. */
  async ocrImage(base64: string): Promise<{ text: string; provider: string }> {
    if (!this.configured()) throw new BadRequestException('OCR is not configured (set GOOGLE_VISION_API_KEY)');
    const key = process.env.GOOGLE_VISION_API_KEY!;
    const res = await this.http.request('ai', `https://vision.googleapis.com/v1/images:annotate?key=${key}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requests: [{ image: { content: base64 }, features: [{ type: 'TEXT_DETECTION' }] }],
      }),
    });
    const json = (await res.json().catch(() => ({}))) as any;
    if (!res.ok) {
      this.logger.error(`Vision OCR failed: ${JSON.stringify(json)}`);
      throw new BadRequestException(`OCR failed (${res.status}): ${JSON.stringify(json)}`);
    }
    const text = json?.responses?.[0]?.fullTextAnnotation?.text ?? json?.responses?.[0]?.textAnnotations?.[0]?.description ?? '';
    return { text, provider: 'google-vision' };
  }

  /** Best-effort parsing of OCR text into invoice-like fields. */
  parseInvoiceText(text: string): { invoiceNumber?: string; date?: string; total?: string; lines: Array<{ name: string; qty?: string; price?: string }> } {
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const invoiceNumber = text.match(/(?:invoice|فاتورة|inv)[^\n]*?(\d{3,})/i)?.[1];
    const date = text.match(/(\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4})/)?.[1];
    const total = text.match(/(?:total|إجمالي|المجموع)[^\n]*?([\d.,]+)/i)?.[1];
    const parsedLines: Array<{ name: string; qty?: string; price?: string }> = [];
    for (const l of lines) {
      const m = l.match(/^(.+?)\s+(\d+(?:\.\d+)?)\s*[x×]\s*([\d.,]+)$/);
      if (m) parsedLines.push({ name: m[1].trim(), qty: m[2], price: m[3] });
    }
    return { invoiceNumber, date, total, lines: parsedLines };
  }
}