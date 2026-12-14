import { BadRequestException, Injectable } from '@nestjs/common';
import { Decimal, dec } from '@erp/accounting-engine';
import { PrismaService } from '../../database/prisma.service';
import { toDate } from '../accounting/dto/journal.dto';

export type ProfitDimension = 'product' | 'customer' | 'area';

interface Bucket {
  key: string;
  code: string;
  nameAr: string;
  nameEn: string | null;
  quantity: Decimal;
  revenue: Decimal;
  cost: Decimal;
  invoiceIds: Set<string>;
}

/**
 * Gross profitability from posted sales documents, net of returns.
 * Keep all accumulation in Decimal; converting to JS numbers can introduce
 * rounding drift in financial totals when many invoice lines are aggregated.
 */
@Injectable()
export class ProfitabilityService {
  constructor(private readonly prisma: PrismaService) {}

  async report(dimension: ProfitDimension, fromStr: string, toStr: string) {
    const from = toDate(fromStr);
    const to = toDate(toStr);
    if (from > to) throw new BadRequestException('from must not be after to');

    const lines = await this.prisma.salesInvoiceLine.findMany({
      where: { invoice: { status: 'POSTED', invoiceDate: { gte: from, lte: to } } },
      select: {
        productId: true,
        baseQty: true,
        lineNet: true,
        unitCost: true,
        invoice: {
          select: {
            id: true,
            kind: true,
            customer: {
              select: {
                id: true,
                code: true,
                nameAr: true,
                nameEn: true,
                regionId: true,
                region: { select: { id: true, nameAr: true, nameEn: true } },
              },
            },
          },
        },
        product: { select: { id: true, code: true, nameAr: true, nameEn: true } },
      },
    });

    const buckets = new Map<string, Bucket>();
    const touch = (key: string, code: string, nameAr: string, nameEn: string | null) => {
      let b = buckets.get(key);
      if (!b) {
        b = { key, code, nameAr, nameEn, quantity: dec(0), revenue: dec(0), cost: dec(0), invoiceIds: new Set<string>() };
        buckets.set(key, b);
      }
      return b;
    };

    for (const line of lines) {
      const sign = line.invoice.kind === 'RETURN' ? -1 : 1;
      let b: Bucket;
      if (dimension === 'product') {
        b = touch(line.productId, line.product.code, line.product.nameAr, line.product.nameEn);
      } else if (dimension === 'customer') {
        const c = line.invoice.customer;
        b = c
          ? touch(c.id, c.code, c.nameAr, c.nameEn)
          : touch('CASH_WALK_IN', 'CASH', 'عميل نقدي', 'Cash Walk-in');
      } else {
        const r = line.invoice.customer?.region;
        b = r
          ? touch(r.id, '', r.nameAr, r.nameEn)
          : touch('UNASSIGNED', '', 'غير محدد / نقدي', 'Unassigned / Walk-in');
      }
      const signedQty = dec(line.baseQty.toString()).times(sign);
      b.quantity = b.quantity.plus(signedQty);
      b.revenue = b.revenue.plus(dec(line.lineNet.toString()).times(sign));
      b.cost = b.cost.plus(dec(line.baseQty.toString()).times(line.unitCost.toString()).times(sign));
      b.invoiceIds.add(line.invoice.id);
    }

    const rows = [...buckets.values()]
      .map((b) => {
        const profit = b.revenue.minus(b.cost);
        return {
          key: b.key,
          code: b.code,
          nameAr: b.nameAr,
          nameEn: b.nameEn,
          quantity: b.quantity.toFixed(4),
          revenue: b.revenue.toFixed(2),
          cost: b.cost.toFixed(2),
          profit: profit.toFixed(2),
          marginPercent: b.revenue.isZero() ? '0.00' : profit.div(b.revenue).times(100).toFixed(2),
          invoices: b.invoiceIds.size,
        };
      })
      .sort((a, b) => Number(b.profit) - Number(a.profit));

    const totals = buckets.size
      ? [...buckets.values()].reduce(
          (a, b) => ({
            revenue: a.revenue.plus(b.revenue),
            cost: a.cost.plus(b.cost),
            profit: a.profit.plus(b.revenue.minus(b.cost)),
          }),
          { revenue: dec(0), cost: dec(0), profit: dec(0) },
        )
      : { revenue: dec(0), cost: dec(0), profit: dec(0) };

    return {
      from: fromStr.slice(0, 10),
      to: toStr.slice(0, 10),
      dimension,
      rows,
      totals: {
        revenue: totals.revenue.toFixed(2),
        cost: totals.cost.toFixed(2),
        profit: totals.profit.toFixed(2),
        marginPercent: totals.revenue.isZero() ? '0.00' : totals.profit.div(totals.revenue).times(100).toFixed(2),
      },
    };
  }
}
