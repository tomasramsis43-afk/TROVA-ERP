import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { SalesService } from '../sales/sales.service';
import { PaymentKindDto } from '../sales/dto/sales.dto';
import { normalizeOrder } from './normalize-order';

export interface WebhookConnection {
  id: string;
  platform: string;
  isActive: boolean;
  webhookSecret: string | null;
  organizationId: string | null;
}

@Injectable()
export class EcommerceService {
  private readonly logger = new Logger(EcommerceService.name);
  constructor(private readonly prisma: PrismaService, private readonly sales: SalesService) {}

  /** Lists connections. */
  async listConnections() {
    return this.prisma.ecommerceConnection.findMany({ orderBy: { createdAt: 'desc' } });
  }

  /** Used by the public webhook to resolve the owning tenant before a request context exists. */
  async findConnection(id: string): Promise<WebhookConnection | null> {
    return this.prisma.ecommerceConnection.findUnique({
      where: { id },
      select: { id: true, platform: true, isActive: true, webhookSecret: true, organizationId: true },
    });
  }

  async createConnection(data: { platform: string; storeName: string; storeUrl?: string; apiKey?: string; apiSecret?: string; webhookSecret?: string; warehouseId?: string }) {
    return this.prisma.ecommerceConnection.create({ data });
  }

  async updateConnection(id: string, data: Partial<{ storeName: string; storeUrl: string; apiKey: string; apiSecret: string; webhookSecret: string; warehouseId: string; isActive: boolean }>) {
    return this.prisma.ecommerceConnection.update({ where: { id }, data });
  }

  async deleteConnection(id: string) {
    await this.prisma.ecommerceConnection.delete({ where: { id } });
    return { deleted: true };
  }

  /** Imports an incoming order into ERP as a sales invoice (best-effort). */
  async importOrder(connectionId: string, rawPayload: any): Promise<{ status: string; orderId?: string; invoiceId?: string; error?: string }> {
    const conn = await this.prisma.ecommerceConnection.findUnique({ where: { id: connectionId } });
    if (!conn || !conn.isActive) throw new BadRequestException('Connection not found or inactive');
    const order = normalizeOrder(conn.platform, rawPayload);
    if (!order || !order.remoteId) throw new BadRequestException('Unsupported payload for platform ' + conn.platform);

    // idempotency
    const existing = await this.prisma.ecommerceOrder.findUnique({ where: { connectionId_remoteOrderId: { connectionId, remoteOrderId: order.remoteId } } });
    if (existing) return { status: existing.status, orderId: existing.id, invoiceId: existing.localInvoiceId ?? undefined };

    const rec = await this.prisma.ecommerceOrder.create({
      data: {
        connectionId,
        platform: conn.platform,
        remoteOrderId: order.remoteId,
        remoteNumber: order.number,
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        customerEmail: order.customerEmail,
        total: order.total.toFixed(2),
        currency: order.currency,
        payload: rawPayload as any,
        status: 'PENDING',
      },
    });

    try {
      if (!conn.warehouseId) throw new BadRequestException('Connection has no warehouse configured');

      // find or create customer by phone
      let customerId: string | undefined;
      if (order.customerPhone) {
        const cust = await this.prisma.customer.findFirst({ where: { phone: order.customerPhone } });
        if (cust) customerId = cust.id;
        else {
          const created = await this.prisma.customer.create({
            data: { code: `EC-${order.remoteId.slice(0, 8)}`, nameAr: order.customerName ?? 'عميل إلكتروني', nameEn: order.customerName ?? 'Online customer', phone: order.customerPhone, isActive: true },
          });
          customerId = created.id;
        }
      }

      // map lines to products by SKU/code
      const lines: Array<{ productId: string; quantity: string; unitPrice: string }> = [];
      for (const l of order.lines) {
        const product = l.sku ? await this.prisma.product.findFirst({ where: { code: l.sku } }) : null;
        if (!product) {
          this.logger.warn(`Product not found for SKU ${l.sku} (${l.name})`);
          continue;
        }
        lines.push({ productId: product.id, quantity: String(l.quantity), unitPrice: String(l.price) });
      }
      if (lines.length === 0) throw new BadRequestException('No mappable products in order');

      // create sales invoice
      const systemUser = { id: 'system', email: 'system@erp', roles: [], permissions: ['sales:create', 'sales:credit_sale', 'sales:discount', 'sales:approve_discount', 'sales:edit_price'] } as any;
      const invoice = await this.sales.createInvoice({
        idempotencyKey: `ecom:${conn.id}:${order.remoteId}`,
        invoiceDate: new Date().toISOString().slice(0, 10),
        paymentKind: PaymentKindDto.CASH,
        customerId,
        warehouseId: conn.warehouseId!,
        applyVat: true,
        lines,
        note: `E-commerce order ${order.number ?? order.remoteId}`,
      }, systemUser);

      await this.prisma.ecommerceOrder.update({ where: { id: rec.id }, data: { status: 'IMPORTED', localInvoiceId: invoice.id, errorMessage: lines.length < order.lines.length ? 'Some lines skipped (product not found)' : null } });
      return { status: 'IMPORTED', orderId: rec.id, invoiceId: invoice.id };
    } catch (e) {
      await this.prisma.ecommerceOrder.update({ where: { id: rec.id }, data: { status: 'FAILED', errorMessage: (e as Error).message } });
      return { status: 'FAILED', orderId: rec.id, error: (e as Error).message };
    }
  }

  async listOrders(status?: string) {
    return this.prisma.ecommerceOrder.findMany({
      where: status ? { status } : undefined,
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { connection: { select: { platform: true, storeName: true } } },
    });
  }
}
