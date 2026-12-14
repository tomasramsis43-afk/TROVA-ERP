import { BadRequestException, Injectable } from '@nestjs/common';
import { Decimal, dec, roundMoney } from '@erp/accounting-engine';
import { PrismaService } from '../../database/prisma.service';
import { toDate } from '../accounting/dto/journal.dto';

function range(fromStr: string, toStr: string) {
  const from = toDate(fromStr);
  const to = toDate(toStr);
  if (from > to) throw new BadRequestException('from must not be after to');
  return { from, to };
}

@Injectable()
export class TradeReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async salesByProduct(fromStr: string, toStr: string, warehouseId?: string, customerId?: string) {
    const { from, to } = range(fromStr, toStr);
    const lines = await this.prisma.salesInvoiceLine.findMany({
      where: {
        invoice: {
          status: 'POSTED',
          invoiceDate: { gte: from, lte: to },
          ...(customerId ? { customerId } : {}),
        },
        ...(warehouseId ? { OR: [{ warehouseId }, { warehouseId: null, invoice: { warehouseId } }] } : {}),
      },
      include: {
        invoice: { select: { kind: true } },
        product: { select: { id: true, code: true, nameAr: true, nameEn: true } },
      },
    });

    const map = new Map<string, {
      productId: string; code: string; nameAr: string; nameEn: string;
      soldQty: Decimal; returnedQty: Decimal; netSales: Decimal; cost: Decimal;
    }>();

    for (const l of lines) {
      const sign = l.invoice.kind === 'RETURN' ? -1 : 1;
      const cur = map.get(l.productId) ?? {
        productId: l.productId,
        code: l.product.code,
        nameAr: l.product.nameAr,
        nameEn: l.product.nameEn,
        soldQty: new Decimal(0),
        returnedQty: new Decimal(0),
        netSales: new Decimal(0),
        cost: new Decimal(0),
      };
      const baseQty = dec(l.baseQty.toString());
      if (sign > 0) cur.soldQty = cur.soldQty.plus(baseQty);
      else cur.returnedQty = cur.returnedQty.plus(baseQty);
      cur.netSales = cur.netSales.plus(dec(l.lineNet.toString()).times(sign));
      cur.cost = cur.cost.plus(baseQty.times(l.unitCost.toString()).times(sign));
      map.set(l.productId, cur);
    }

    const rows = [...map.values()]
      .sort((a, b) => b.netSales.comparedTo(a.netSales))
      .map((r) => {
        const netQty = r.soldQty.minus(r.returnedQty);
        const profit = r.netSales.minus(r.cost);
        return {
          productId: r.productId,
          code: r.code,
          nameAr: r.nameAr,
          nameEn: r.nameEn,
          soldQty: r.soldQty.toFixed(2),
          returnedQty: r.returnedQty.toFixed(2),
          netQty: netQty.toFixed(2),
          netSales: roundMoney(r.netSales).toFixed(2),
          cost: roundMoney(r.cost).toFixed(2),
          profit: roundMoney(profit).toFixed(2),
        };
      });

    return { from: fromStr, to: toStr, rows };
  }

  async salesByCustomer(fromStr: string, toStr: string, areaId?: string, routeId?: string) {
    const { from, to } = range(fromStr, toStr);
    const invoices = await this.prisma.salesInvoice.findMany({
      where: {
        status: 'POSTED',
        invoiceDate: { gte: from, lte: to },
        ...(areaId || routeId ? { customer: { ...(areaId ? { regionId: areaId } : {}), ...(routeId ? { routeId } : {}) } } : {}),
      },
      include: {
        customer: { select: { id: true, code: true, nameAr: true, nameEn: true, region: { select: { nameAr: true, nameEn: true } } } },
      },
    });

    const map = new Map<string, {
      customerId: string; code: string; nameAr: string; nameEn: string; areaNameAr: string; areaNameEn: string;
      invoiceCount: number; returnCount: number; netSales: Decimal; vat: Decimal; total: Decimal; cost: Decimal;
    }>();

    for (const inv of invoices) {
      const key = inv.customerId ?? 'CASH_WALK_IN';
      const sign = inv.kind === 'RETURN' ? -1 : 1;
      const cur = map.get(key) ?? {
        customerId: key,
        code: inv.customer?.code ?? 'CASH',
        nameAr: inv.customer?.nameAr ?? 'عميل نقدي',
        nameEn: inv.customer?.nameEn ?? inv.customer?.nameAr ?? 'Cash Walk-in',
        areaNameAr: inv.customer?.region?.nameAr ?? '—',
        areaNameEn: inv.customer?.region?.nameEn ?? inv.customer?.region?.nameAr ?? '—',
        invoiceCount: 0,
        returnCount: 0,
        netSales: new Decimal(0),
        vat: new Decimal(0),
        total: new Decimal(0),
        cost: new Decimal(0),
      };
      if (sign > 0) cur.invoiceCount += 1;
      else cur.returnCount += 1;
      const net = dec(inv.subtotal.toString()).minus(inv.discountTotal.toString()).times(sign);
      cur.netSales = cur.netSales.plus(net);
      cur.vat = cur.vat.plus(dec(inv.vatTotal.toString()).times(sign));
      cur.total = cur.total.plus(dec(inv.total.toString()).times(sign));
      cur.cost = cur.cost.plus(dec(inv.costTotal.toString()).times(sign));
      map.set(key, cur);
    }

    const rows = [...map.values()]
      .sort((a, b) => b.total.comparedTo(a.total))
      .map((r) => ({
        customerId: r.customerId,
        code: r.code,
        nameAr: r.nameAr,
        nameEn: r.nameEn,
        areaNameAr: r.areaNameAr,
        areaNameEn: r.areaNameEn,
        invoiceCount: r.invoiceCount,
        returnCount: r.returnCount,
        netSales: roundMoney(r.netSales).toFixed(2),
        vat: roundMoney(r.vat).toFixed(2),
        total: roundMoney(r.total).toFixed(2),
        profit: roundMoney(r.netSales.minus(r.cost)).toFixed(2),
      }));

    return { from: fromStr, to: toStr, rows };
  }

  async salesByArea(fromStr: string, toStr: string) {
    const { from, to } = range(fromStr, toStr);
    const invoices = await this.prisma.salesInvoice.findMany({
      where: { status: 'POSTED', invoiceDate: { gte: from, lte: to } },
      include: {
        customer: { select: { regionId: true, region: { select: { id: true, nameAr: true, nameEn: true } } } },
      },
    });

    const map = new Map<string, {
      areaId: string; nameAr: string; nameEn: string;
      invoiceCount: number; netSales: Decimal; vat: Decimal; total: Decimal; cost: Decimal;
    }>();

    for (const inv of invoices) {
      const area = inv.customer?.region;
      const key = area?.id ?? 'UNASSIGNED';
      const sign = inv.kind === 'RETURN' ? -1 : 1;
      const cur = map.get(key) ?? {
        areaId: key,
        nameAr: area?.nameAr ?? 'غير محدد / نقدي',
        nameEn: area?.nameEn ?? 'Unassigned / Walk-in',
        invoiceCount: 0,
        netSales: new Decimal(0),
        vat: new Decimal(0),
        total: new Decimal(0),
        cost: new Decimal(0),
      };
      if (sign > 0) cur.invoiceCount += 1;
      const net = dec(inv.subtotal.toString()).minus(inv.discountTotal.toString()).times(sign);
      cur.netSales = cur.netSales.plus(net);
      cur.vat = cur.vat.plus(dec(inv.vatTotal.toString()).times(sign));
      cur.total = cur.total.plus(dec(inv.total.toString()).times(sign));
      cur.cost = cur.cost.plus(dec(inv.costTotal.toString()).times(sign));
      map.set(key, cur);
    }

    const rows = [...map.values()]
      .sort((a, b) => b.total.comparedTo(a.total))
      .map((r) => ({
        areaId: r.areaId,
        nameAr: r.nameAr,
        nameEn: r.nameEn,
        invoiceCount: r.invoiceCount,
        netSales: roundMoney(r.netSales).toFixed(2),
        vat: roundMoney(r.vat).toFixed(2),
        total: roundMoney(r.total).toFixed(2),
        profit: roundMoney(r.netSales.minus(r.cost)).toFixed(2),
      }));

    return { from: fromStr, to: toStr, rows };
  }

  /** Mixed/Cross reports: Product x Area or Product x Customer. */
  async salesMatrix(fromStr: string, toStr: string, mode: 'product_area' | 'product_customer') {
    const { from, to } = range(fromStr, toStr);
    const lines = await this.prisma.salesInvoiceLine.findMany({
      where: { invoice: { status: 'POSTED', invoiceDate: { gte: from, lte: to } } },
      include: {
        product: { select: { id: true, code: true, nameAr: true, nameEn: true } },
        invoice: {
          select: {
            kind: true,
            customerId: true,
            customer: {
              select: {
                id: true,
                code: true,
                nameAr: true,
                nameEn: true,
                region: { select: { id: true, nameAr: true, nameEn: true } },
              },
            },
          },
        },
      },
    });

    const map = new Map<string, {
      productCode: string; productNameAr: string; productNameEn: string;
      dimCode: string; dimNameAr: string; dimNameEn: string;
      qty: Decimal; netSales: Decimal; cost: Decimal;
    }>();

    for (const l of lines) {
      const sign = l.invoice.kind === 'RETURN' ? -1 : 1;
      const dimId = mode === 'product_area'
        ? (l.invoice.customer?.region?.id ?? 'UNASSIGNED')
        : (l.invoice.customer?.id ?? 'CASH_WALK_IN');
      const dimCode = mode === 'product_area'
        ? ''
        : (l.invoice.customer?.code ?? 'CASH');
      const dimNameAr = mode === 'product_area'
        ? (l.invoice.customer?.region?.nameAr ?? 'غير محدد / نقدي')
        : (l.invoice.customer?.nameAr ?? 'عميل نقدي');
      const dimNameEn = mode === 'product_area'
        ? (l.invoice.customer?.region?.nameEn ?? l.invoice.customer?.region?.nameAr ?? 'Unassigned')
        : (l.invoice.customer?.nameEn ?? l.invoice.customer?.nameAr ?? 'Cash Walk-in');

      const key = `${l.productId}|${dimId}`;
      const cur = map.get(key) ?? {
        productCode: l.product.code,
        productNameAr: l.product.nameAr,
        productNameEn: l.product.nameEn,
        dimCode,
        dimNameAr,
        dimNameEn,
        qty: new Decimal(0),
        netSales: new Decimal(0),
        cost: new Decimal(0),
      };
      const qty = dec(l.baseQty.toString()).times(sign);
      cur.qty = cur.qty.plus(qty);
      cur.netSales = cur.netSales.plus(dec(l.lineNet.toString()).times(sign));
      cur.cost = cur.cost.plus(dec(l.baseQty.toString()).times(l.unitCost.toString()).times(sign));
      map.set(key, cur);
    }

    const rows = [...map.values()]
      .sort((a, b) => b.netSales.comparedTo(a.netSales))
      .map((r) => ({
        productCode: r.productCode,
        productNameAr: r.productNameAr,
        productNameEn: r.productNameEn,
        dimCode: r.dimCode,
        dimNameAr: r.dimNameAr,
        dimNameEn: r.dimNameEn,
        qty: r.qty.toFixed(2),
        netSales: roundMoney(r.netSales).toFixed(2),
        profit: roundMoney(r.netSales.minus(r.cost)).toFixed(2),
      }));

    return { from: fromStr, to: toStr, mode, rows };
  }

  async purchasesByProduct(fromStr: string, toStr: string, supplierId?: string, warehouseId?: string) {
    const { from, to } = range(fromStr, toStr);
    const lines = await this.prisma.purchaseInvoiceLine.findMany({
      where: {
        invoice: {
          status: 'POSTED',
          invoiceDate: { gte: from, lte: to },
          ...(supplierId ? { supplierId } : {}),
        },
        ...(warehouseId ? { OR: [{ warehouseId }, { warehouseId: null, invoice: { warehouseId } }] } : {}),
      },
      include: {
        invoice: { select: { kind: true } },
        product: { select: { id: true, code: true, nameAr: true, nameEn: true } },
      },
    });

    const map = new Map<string, {
      productId: string; code: string; nameAr: string; nameEn: string;
      purchasedQty: Decimal; returnedQty: Decimal; netAmount: Decimal;
    }>();

    for (const l of lines) {
      const sign = l.invoice.kind === 'RETURN' ? -1 : 1;
      const cur = map.get(l.productId) ?? {
        productId: l.productId,
        code: l.product.code,
        nameAr: l.product.nameAr,
        nameEn: l.product.nameEn,
        purchasedQty: new Decimal(0),
        returnedQty: new Decimal(0),
        netAmount: new Decimal(0),
      };
      const baseQty = dec(l.baseQty.toString());
      if (sign > 0) cur.purchasedQty = cur.purchasedQty.plus(baseQty);
      else cur.returnedQty = cur.returnedQty.plus(baseQty);
      cur.netAmount = cur.netAmount.plus(dec(l.lineNet.toString()).times(sign));
      map.set(l.productId, cur);
    }

    const rows = [...map.values()]
      .sort((a, b) => b.netAmount.comparedTo(a.netAmount))
      .map((r) => ({
        productId: r.productId,
        code: r.code,
        nameAr: r.nameAr,
        nameEn: r.nameEn,
        purchasedQty: r.purchasedQty.toFixed(2),
        returnedQty: r.returnedQty.toFixed(2),
        netQty: r.purchasedQty.minus(r.returnedQty).toFixed(2),
        netAmount: roundMoney(r.netAmount).toFixed(2),
      }));

    return { from: fromStr, to: toStr, rows };
  }

  async purchasesBySupplier(fromStr: string, toStr: string) {
    const { from, to } = range(fromStr, toStr);
    const invoices = await this.prisma.purchaseInvoice.findMany({
      where: { status: 'POSTED', invoiceDate: { gte: from, lte: to } },
      include: { supplier: { select: { id: true, code: true, nameAr: true, nameEn: true } } },
    });

    const map = new Map<string, {
      supplierId: string; code: string; nameAr: string; nameEn: string;
      invoiceCount: number; returnCount: number; subtotal: Decimal; vat: Decimal; shipping: Decimal; total: Decimal;
    }>();

    for (const inv of invoices) {
      const sign = inv.kind === 'RETURN' ? -1 : 1;
      const cur = map.get(inv.supplierId) ?? {
        supplierId: inv.supplierId,
        code: inv.supplier.code,
        nameAr: inv.supplier.nameAr,
        nameEn: inv.supplier.nameEn ?? inv.supplier.nameAr,
        invoiceCount: 0,
        returnCount: 0,
        subtotal: new Decimal(0),
        vat: new Decimal(0),
        shipping: new Decimal(0),
        total: new Decimal(0),
      };
      if (sign > 0) cur.invoiceCount += 1;
      else cur.returnCount += 1;
      cur.subtotal = cur.subtotal.plus(dec(inv.subtotal.toString()).times(sign));
      cur.vat = cur.vat.plus(dec(inv.vatTotal.toString()).times(sign));
      cur.shipping = cur.shipping.plus(dec(inv.shippingCost.toString()).times(sign));
      cur.total = cur.total.plus(dec(inv.total.toString()).times(sign));
      map.set(inv.supplierId, cur);
    }

    const rows = [...map.values()]
      .sort((a, b) => b.total.comparedTo(a.total))
      .map((r) => ({
        supplierId: r.supplierId,
        code: r.code,
        nameAr: r.nameAr,
        nameEn: r.nameEn,
        invoiceCount: r.invoiceCount,
        returnCount: r.returnCount,
        subtotal: roundMoney(r.subtotal).toFixed(2),
        vat: roundMoney(r.vat).toFixed(2),
        shipping: roundMoney(r.shipping).toFixed(2),
        total: roundMoney(r.total).toFixed(2),
      }));

    return { from: fromStr, to: toStr, rows };
  }
}
