import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthUser } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../database/prisma.service';

const MIN_QUERY = 2;
const MAX_QUERY = 100;
const MAX_PER_GROUP = 10;
const DEFAULT_PER_GROUP = 5;

export interface SearchResult {
  query: string;
  customers: Record<string, unknown>[];
  suppliers: Record<string, unknown>[];
  products: Record<string, unknown>[];
  salesInvoices: Record<string, unknown>[];
  purchaseInvoices: Record<string, unknown>[];
}

/**
 * Cross-entity quick search (Ctrl+K). Each group is only searched when the caller holds the same view permission
 * the matching list endpoint requires, so this never exposes more than the existing screens. Only identifying
 * fields are returned (no balances, costs or prices).
 */
@Injectable()
export class SearchService {
  constructor(private readonly prisma: PrismaService) {}

  async search(rawQuery: string | undefined, rawLimit: string | undefined, user: AuthUser): Promise<SearchResult> {
    const q = (rawQuery ?? '').trim().slice(0, MAX_QUERY);
    const empty: SearchResult = { query: q, customers: [], suppliers: [], products: [], salesInvoices: [], purchaseInvoices: [] };
    if (q.length < MIN_QUERY) return empty;

    const take = Math.min(MAX_PER_GROUP, Math.max(1, Number(rawLimit) || DEFAULT_PER_GROUP));
    const can = (code: string) => user.permissions.includes(code);
    // Document numbers are 32-bit serials; only digit strings that fit are looked up by number.
    const docNumber = /^\d{1,9}$/.test(q) ? Number(q) : null;
    const ci = (field: string) => ({ [field]: { contains: q, mode: 'insensitive' as const } });

    const [customers, suppliers, products, salesInvoices, purchaseInvoices] = await Promise.all([
      can('customers:view')
        ? this.prisma.customer.findMany({
            where: { OR: [ci('code'), ci('nameAr'), ci('nameEn'), { phone: { contains: q } }] } as Prisma.CustomerWhereInput,
            select: { id: true, code: true, nameAr: true, nameEn: true, phone: true, isActive: true },
            orderBy: { code: 'asc' },
            take,
          })
        : [],
      can('suppliers:view')
        ? this.prisma.supplier.findMany({
            where: { OR: [ci('code'), ci('nameAr'), ci('nameEn'), { phone: { contains: q } }] } as Prisma.SupplierWhereInput,
            select: { id: true, code: true, nameAr: true, nameEn: true, phone: true, isActive: true },
            orderBy: { code: 'asc' },
            take,
          })
        : [],
      can('products:view')
        ? this.prisma.product.findMany({
            where: { OR: [ci('code'), { barcode: q }, ci('nameAr'), ci('nameEn')] } as Prisma.ProductWhereInput,
            select: { id: true, code: true, barcode: true, nameAr: true, nameEn: true, isActive: true },
            orderBy: { code: 'asc' },
            take,
          })
        : [],
      can('sales:view') && docNumber !== null
        ? this.prisma.salesInvoice.findMany({
            where: { number: docNumber },
            select: {
              id: true,
              number: true,
              kind: true,
              status: true,
              invoiceDate: true,
              total: true,
              customer: { select: { code: true, nameAr: true } },
            },
            take,
          })
        : [],
      can('purchases:view')
        ? this.prisma.purchaseInvoice.findMany({
            where: { OR: [...(docNumber !== null ? [{ number: docNumber }] : []), ci('supplierRef')] } as Prisma.PurchaseInvoiceWhereInput,
            select: {
              id: true,
              number: true,
              kind: true,
              status: true,
              invoiceDate: true,
              total: true,
              supplierRef: true,
              supplier: { select: { code: true, nameAr: true } },
            },
            orderBy: { number: 'desc' },
            take,
          })
        : [],
    ]);

    return { query: q, customers, suppliers, products, salesInvoices, purchaseInvoices };
  }
}
