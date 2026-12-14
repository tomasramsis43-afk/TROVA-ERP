import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { GoodsDocStatus, Prisma } from '@prisma/client';
import { Decimal, dec, roundMoney } from '@erp/accounting-engine';
import { PageParams } from '../../common/utils/pagination';
import { PrismaService } from '../../database/prisma.service';
import { SystemAccountsService } from '../accounting/accounts/system-accounts.service';
import { JournalPostingService } from '../accounting/journal/journal-posting.service';
import { toDate } from '../accounting/dto/journal.dto';
import { AuditService } from '../audit/audit.service';
import { UnitConversionService } from '../catalog/unit-conversion.service';
import {
  CancelGoodsDocumentDto,
  CreateGoodsIssueDto,
  CreateGoodsReceiptDto,
  GoodsLineDto,
  SetGoodsLinesDto,
} from './dto/goods-documents.dto';
import { StockService } from './stock.service';

type Kind = 'RECEIPT' | 'ISSUE';

interface ResolvedLine {
  productId: string;
  enteredQty: Decimal;
  baseQty: Decimal;
  unitId?: string;
  /** Cost per base unit. Zero until posting when the user gave none (the real cost is written back on post). */
  unitCost: Decimal;
  batchNo?: string;
  expiryDate?: Date;
  binId?: string;
}

const POST_TX = { timeout: 30_000, maxWait: 10_000 } as const;

/**
 * Standalone goods receipts and issues (opening stock, stock corrections, damaged goods, internal use, samples).
 *
 * Lifecycle: DRAFT -> APPROVED -> POSTED, or CANCELLED before posting. Nothing touches stock or the ledger until
 * POST; posting moves stock exclusively through StockService (so weighted-average cost, FIFO/FEFO layers, the
 * negative-stock guard and idempotency all apply) and posts one balanced journal entry in the same transaction.
 * Purchases, sales and transfers keep using their own documents, which already move stock and post to the ledger.
 */
@Injectable()
export class GoodsDocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stock: StockService,
    private readonly conversion: UnitConversionService,
    private readonly posting: JournalPostingService,
    private readonly accounts: SystemAccountsService,
    private readonly audit: AuditService,
  ) {}

  /* ============================== Receipts ============================== */

  async createReceipt(dto: CreateGoodsReceiptDto, actorId: string) {
    const key = dto.idempotencyKey ? `goods-receipt:${dto.idempotencyKey}` : undefined;
    if (key) {
      const existing = await this.prisma.goodsReceipt.findUnique({ where: { idempotencyKey: key }, include: { lines: true } });
      if (existing) return { document: existing, created: false };
    }
    const date = toDate(dto.date);
    let created = true;
    const doc = await this.prisma.$transaction(async (tx) => {
      await this.assertWarehouse(tx, dto.warehouseId);
      const lines = await this.resolveLines(tx, dto.lines, 'RECEIPT', dto.source);
      await this.assertBins(tx, dto.warehouseId, lines);
      return tx.goodsReceipt.create({
        data: {
          source: dto.source,
          warehouseId: dto.warehouseId,
          receiptDate: date,
          note: dto.note,
          idempotencyKey: key,
          createdById: actorId,
          lines: { create: lines.map((l) => this.receiptLineData(l)) },
        },
        include: { lines: true },
      });
    }).catch(async (e) => {
      if (key && e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        const existing = await this.prisma.goodsReceipt.findUnique({ where: { idempotencyKey: key }, include: { lines: true } });
        if (existing) {
          created = false;
          return existing;
        }
      }
      throw e;
    });
    if (created) await this.audit.record({
      userId: actorId,
      action: 'CREATE_GOODS_RECEIPT',
      entity: 'GoodsReceipt',
      entityId: doc.id,
      newData: { number: doc.number, source: dto.source, warehouseId: dto.warehouseId, lines: doc.lines.length },
    });
    return { document: doc, created };
  }

  async setReceiptLines(id: string, dto: SetGoodsLinesDto, actorId: string) {
    const doc = await this.prisma.goodsReceipt.findUnique({ where: { id } });
    if (!doc) throw new NotFoundException('Goods receipt not found');
    await this.prisma.$transaction(async (tx) => {
      const guard = await tx.goodsReceipt.updateMany({ where: { id, status: 'DRAFT' }, data: { note: doc.note } });
      if (guard.count === 0) throw new ConflictException('Only a draft goods receipt can be edited');
      const lines = await this.resolveLines(tx, dto.lines, 'RECEIPT', doc.source);
      await this.assertBins(tx, doc.warehouseId, lines);
      await tx.goodsReceiptLine.deleteMany({ where: { receiptId: id } });
      await tx.goodsReceiptLine.createMany({ data: lines.map((l) => ({ receiptId: id, ...this.receiptLineData(l) })) });
    });
    await this.audit.record({
      userId: actorId,
      action: 'SET_GOODS_RECEIPT_LINES',
      entity: 'GoodsReceipt',
      entityId: id,
      newData: { lines: dto.lines.length },
    });
    return this.getReceipt(id);
  }

  async getReceipt(id: string) {
    const doc = await this.prisma.goodsReceipt.findUnique({
      where: { id },
      include: {
        warehouse: { select: { code: true, nameAr: true, nameEn: true } },
        lines: { include: { product: { select: { code: true, nameAr: true, nameEn: true } } } },
      },
    });
    if (!doc) throw new NotFoundException('Goods receipt not found');
    return doc;
  }

  async listReceipts(p: PageParams, f: { warehouseId?: string; status?: string }) {
    const where: Prisma.GoodsReceiptWhereInput = {
      ...(f.warehouseId ? { warehouseId: f.warehouseId } : {}),
      ...(f.status ? { status: this.parseStatus(f.status) } : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.goodsReceipt.findMany({
        where,
        include: { warehouse: { select: { code: true, nameAr: true, nameEn: true } }, _count: { select: { lines: true } } },
        orderBy: { number: 'desc' },
        skip: p.skip,
        take: p.pageSize,
      }),
      this.prisma.goodsReceipt.count({ where }),
    ]);
    return { items, total, page: p.page, pageSize: p.pageSize };
  }

  async approveReceipt(id: string, actorId: string) {
    const claimed = await this.prisma.goodsReceipt.updateMany({
      where: { id, status: 'DRAFT' },
      data: { status: 'APPROVED', approvedById: actorId, approvedAt: new Date() },
    });
    if (claimed.count === 0) await this.receiptConflict(this.prisma, id, 'DRAFT');
    await this.audit.record({ userId: actorId, action: 'APPROVE_GOODS_RECEIPT', entity: 'GoodsReceipt', entityId: id });
    return this.getReceipt(id);
  }

  async cancelReceipt(id: string, dto: CancelGoodsDocumentDto, actorId: string) {
    const claimed = await this.prisma.goodsReceipt.updateMany({
      where: { id, status: { in: ['DRAFT', 'APPROVED'] } },
      data: { status: 'CANCELLED', cancelReason: dto.reason },
    });
    if (claimed.count === 0) await this.receiptConflict(this.prisma, id, 'DRAFT or APPROVED');
    await this.audit.record({ userId: actorId, action: 'CANCEL_GOODS_RECEIPT', entity: 'GoodsReceipt', entityId: id, reason: dto.reason });
    return this.getReceipt(id);
  }

  /** Posting is the only step that moves stock: Dr Inventory / Cr Opening Equity (or Inventory Adjustment). */
  async postReceipt(id: string, actorId: string) {
    const result = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.goodsReceipt.updateMany({
        where: { id, status: 'APPROVED' },
        data: { status: 'POSTED', postedById: actorId, postedAt: new Date() },
      });
      if (claimed.count === 0) await this.receiptConflict(tx, id, 'APPROVED');
      const doc = await tx.goodsReceipt.findUniqueOrThrow({ where: { id }, include: { lines: { orderBy: { id: 'asc' } } } });

      await this.stock.lockBalances(tx, doc.lines.map((l) => ({ warehouseId: doc.warehouseId, productId: l.productId })));
      let total = new Decimal(0);
      for (const l of doc.lines) {
        const qty = dec(l.baseQty.toString());
        const given = dec(l.unitCost.toString());
        const r = await this.stock.apply(tx, {
          type: doc.source === 'OPENING' ? 'OPENING' : 'ADJUSTMENT_IN',
          direction: 'IN',
          warehouseId: doc.warehouseId,
          productId: l.productId,
          quantity: qty,
          // A zero cost on an adjustment means "not entered": the product's current average cost applies.
          unitCost: given.gt(0) || doc.source === 'OPENING' ? given : undefined,
          movementDate: doc.receiptDate,
          batchNo: l.batchNo ?? undefined,
          expiryDate: l.expiryDate ?? undefined,
          source: 'GOODS_RECEIPT',
          sourceId: doc.id,
          idempotencyKey: `goods-receipt:${doc.id}:${l.id}`,
          note: doc.note ?? undefined,
          createdById: actorId,
        });
        const cost = dec(r.movement.unitCost.toString());
        await tx.goodsReceiptLine.update({ where: { id: l.id }, data: { unitCost: cost.toFixed(4) } });
        total = total.plus(qty.times(cost));
      }

      const value = roundMoney(total);
      let journalEntryId: string | null = null;
      if (value.gt(0)) {
        const description = `Goods receipt #${doc.number} (${doc.source})`;
        const idempotencyKey = `journal:goods-receipt:${doc.id}`;
        if (doc.source === 'OPENING') {
          const acc = await this.accounts.resolve(['INVENTORY', 'OPENING_EQUITY'], tx);
          const j = await this.posting.post(
            {
              entryDate: doc.receiptDate,
              description,
              source: 'GOODS_RECEIPT',
              idempotencyKey,
              createdById: actorId,
              lines: [
                { accountId: acc.INVENTORY, debit: value, credit: 0 },
                { accountId: acc.OPENING_EQUITY, debit: 0, credit: value },
              ],
            },
            tx,
          );
          journalEntryId = j.entry.id;
        } else {
          const acc = await this.accounts.resolve(['INVENTORY', 'INVENTORY_ADJUSTMENT'], tx);
          const j = await this.posting.post(
            {
              entryDate: doc.receiptDate,
              description,
              source: 'GOODS_RECEIPT',
              idempotencyKey,
              createdById: actorId,
              lines: [
                { accountId: acc.INVENTORY, debit: value, credit: 0 },
                { accountId: acc.INVENTORY_ADJUSTMENT, debit: 0, credit: value },
              ],
            },
            tx,
          );
          journalEntryId = j.entry.id;
        }
        await tx.goodsReceipt.update({ where: { id }, data: { journalEntryId } });
      }
      return { number: doc.number, value: value.toFixed(2), journalEntryId };
    }, POST_TX);
    await this.audit.record({ userId: actorId, action: 'POST_GOODS_RECEIPT', entity: 'GoodsReceipt', entityId: id, newData: result });
    return { ...(await this.getReceipt(id)), posting: result };
  }

  /* ============================== Issues ============================== */

  async createIssue(dto: CreateGoodsIssueDto, actorId: string) {
    const key = dto.idempotencyKey ? `goods-issue:${dto.idempotencyKey}` : undefined;
    if (key) {
      const existing = await this.prisma.goodsIssue.findUnique({ where: { idempotencyKey: key }, include: { lines: true } });
      if (existing) return { document: existing, created: false };
    }
    const date = toDate(dto.date);
    let created = true;
    const doc = await this.prisma.$transaction(async (tx) => {
      await this.assertWarehouse(tx, dto.warehouseId);
      const lines = await this.resolveLines(tx, dto.lines, 'ISSUE', dto.source);
      await this.assertBins(tx, dto.warehouseId, lines);
      return tx.goodsIssue.create({
        data: {
          source: dto.source,
          warehouseId: dto.warehouseId,
          issueDate: date,
          note: dto.note,
          idempotencyKey: key,
          createdById: actorId,
          lines: { create: lines.map((l) => this.issueLineData(l)) },
        },
        include: { lines: true },
      });
    }).catch(async (e) => {
      if (key && e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        const existing = await this.prisma.goodsIssue.findUnique({ where: { idempotencyKey: key }, include: { lines: true } });
        if (existing) {
          created = false;
          return existing;
        }
      }
      throw e;
    });
    if (created) await this.audit.record({
      userId: actorId,
      action: 'CREATE_GOODS_ISSUE',
      entity: 'GoodsIssue',
      entityId: doc.id,
      newData: { number: doc.number, source: dto.source, warehouseId: dto.warehouseId, lines: doc.lines.length },
    });
    return { document: doc, created };
  }

  async setIssueLines(id: string, dto: SetGoodsLinesDto, actorId: string) {
    const doc = await this.prisma.goodsIssue.findUnique({ where: { id } });
    if (!doc) throw new NotFoundException('Goods issue not found');
    await this.prisma.$transaction(async (tx) => {
      const guard = await tx.goodsIssue.updateMany({ where: { id, status: 'DRAFT' }, data: { note: doc.note } });
      if (guard.count === 0) throw new ConflictException('Only a draft goods issue can be edited');
      const lines = await this.resolveLines(tx, dto.lines, 'ISSUE', doc.source);
      await this.assertBins(tx, doc.warehouseId, lines);
      await tx.goodsIssueLine.deleteMany({ where: { issueId: id } });
      await tx.goodsIssueLine.createMany({ data: lines.map((l) => ({ issueId: id, ...this.issueLineData(l) })) });
    });
    await this.audit.record({
      userId: actorId,
      action: 'SET_GOODS_ISSUE_LINES',
      entity: 'GoodsIssue',
      entityId: id,
      newData: { lines: dto.lines.length },
    });
    return this.getIssue(id);
  }

  async getIssue(id: string) {
    const doc = await this.prisma.goodsIssue.findUnique({
      where: { id },
      include: {
        warehouse: { select: { code: true, nameAr: true, nameEn: true } },
        lines: { include: { product: { select: { code: true, nameAr: true, nameEn: true } } } },
      },
    });
    if (!doc) throw new NotFoundException('Goods issue not found');
    return doc;
  }

  async listIssues(p: PageParams, f: { warehouseId?: string; status?: string }) {
    const where: Prisma.GoodsIssueWhereInput = {
      ...(f.warehouseId ? { warehouseId: f.warehouseId } : {}),
      ...(f.status ? { status: this.parseStatus(f.status) } : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.goodsIssue.findMany({
        where,
        include: { warehouse: { select: { code: true, nameAr: true, nameEn: true } }, _count: { select: { lines: true } } },
        orderBy: { number: 'desc' },
        skip: p.skip,
        take: p.pageSize,
      }),
      this.prisma.goodsIssue.count({ where }),
    ]);
    return { items, total, page: p.page, pageSize: p.pageSize };
  }

  async approveIssue(id: string, actorId: string) {
    const claimed = await this.prisma.goodsIssue.updateMany({
      where: { id, status: 'DRAFT' },
      data: { status: 'APPROVED', approvedById: actorId, approvedAt: new Date() },
    });
    if (claimed.count === 0) await this.issueConflict(this.prisma, id, 'DRAFT');
    await this.audit.record({ userId: actorId, action: 'APPROVE_GOODS_ISSUE', entity: 'GoodsIssue', entityId: id });
    return this.getIssue(id);
  }

  async cancelIssue(id: string, dto: CancelGoodsDocumentDto, actorId: string) {
    const claimed = await this.prisma.goodsIssue.updateMany({
      where: { id, status: { in: ['DRAFT', 'APPROVED'] } },
      data: { status: 'CANCELLED', cancelReason: dto.reason },
    });
    if (claimed.count === 0) await this.issueConflict(this.prisma, id, 'DRAFT or APPROVED');
    await this.audit.record({ userId: actorId, action: 'CANCEL_GOODS_ISSUE', entity: 'GoodsIssue', entityId: id, reason: dto.reason });
    return this.getIssue(id);
  }

  /** Stock leaves at the current average cost; the loss posts Dr Inventory Adjustment / Cr Inventory. */
  async postIssue(id: string, actorId: string) {
    const result = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.goodsIssue.updateMany({
        where: { id, status: 'APPROVED' },
        data: { status: 'POSTED', postedById: actorId, postedAt: new Date() },
      });
      if (claimed.count === 0) await this.issueConflict(tx, id, 'APPROVED');
      const doc = await tx.goodsIssue.findUniqueOrThrow({ where: { id }, include: { lines: { orderBy: { id: 'asc' } } } });

      await this.stock.lockBalances(tx, doc.lines.map((l) => ({ warehouseId: doc.warehouseId, productId: l.productId })));
      let total = new Decimal(0);
      for (const l of doc.lines) {
        const qty = dec(l.baseQty.toString());
        const r = await this.stock.apply(tx, {
          type: 'ADJUSTMENT_OUT',
          direction: 'OUT',
          warehouseId: doc.warehouseId,
          productId: l.productId,
          quantity: qty,
          movementDate: doc.issueDate,
          source: 'GOODS_ISSUE',
          sourceId: doc.id,
          idempotencyKey: `goods-issue:${doc.id}:${l.id}`,
          note: doc.note ?? doc.source,
          createdById: actorId,
        });
        const cost = dec(r.movement.unitCost.toString());
        await tx.goodsIssueLine.update({ where: { id: l.id }, data: { unitCost: cost.toFixed(4) } });
        total = total.plus(qty.times(cost));
      }

      const value = roundMoney(total);
      let journalEntryId: string | null = null;
      if (value.gt(0)) {
        const acc = await this.accounts.resolve(['INVENTORY', 'INVENTORY_ADJUSTMENT'], tx);
        const j = await this.posting.post(
          {
            entryDate: doc.issueDate,
            description: `Goods issue #${doc.number} (${doc.source})`,
            source: 'GOODS_ISSUE',
            idempotencyKey: `journal:goods-issue:${doc.id}`,
            createdById: actorId,
            lines: [
              { accountId: acc.INVENTORY_ADJUSTMENT, debit: value, credit: 0 },
              { accountId: acc.INVENTORY, debit: 0, credit: value },
            ],
          },
          tx,
        );
        journalEntryId = j.entry.id;
        await tx.goodsIssue.update({ where: { id }, data: { journalEntryId } });
      }
      return { number: doc.number, value: value.toFixed(2), journalEntryId };
    }, POST_TX);
    await this.audit.record({ userId: actorId, action: 'POST_GOODS_ISSUE', entity: 'GoodsIssue', entityId: id, newData: result });
    return { ...(await this.getIssue(id)), posting: result };
  }

  /* ============================== Helpers ============================== */

  private async assertWarehouse(tx: Prisma.TransactionClient, warehouseId: string) {
    const w = await tx.warehouse.findUnique({ where: { id: warehouseId }, select: { isActive: true } });
    if (!w || !w.isActive) throw new BadRequestException('Warehouse not found or inactive');
  }

  /** Bins are informational placement, but they must exist, be active and belong to the document's warehouse. */
  private async assertBins(tx: Prisma.TransactionClient, warehouseId: string, lines: ResolvedLine[]) {
    const ids = [...new Set(lines.map((l) => l.binId).filter((x): x is string => !!x))];
    if (ids.length === 0) return;
    const bins = await tx.storageBin.findMany({
      where: { id: { in: ids }, isActive: true },
      select: { id: true, shelf: { select: { zone: { select: { warehouseId: true } } } } },
    });
    if (bins.length !== ids.length) throw new BadRequestException('Storage bin not found or inactive');
    if (bins.some((b) => b.shelf.zone.warehouseId !== warehouseId)) {
      throw new BadRequestException('Storage bin belongs to another warehouse');
    }
  }

  private async resolveLines(tx: Prisma.TransactionClient, lines: GoodsLineDto[], kind: Kind, source: string): Promise<ResolvedLine[]> {
    const out: ResolvedLine[] = [];
    for (const l of lines) {
      if (kind === 'ISSUE' && (l.unitCost !== undefined || l.batchNo !== undefined || l.expiryDate !== undefined)) {
        throw new BadRequestException('unitCost, batchNo and expiryDate are not accepted on issues: stock leaves at average cost, oldest/expiring first');
      }
      const baseQty = await this.conversion.toBaseQty(l.productId, l.unitId, l.quantity, tx);
      let unitCost = new Decimal(0);
      if (l.unitCost !== undefined) {
        // Cost is entered per `unitId`; it is stored per base unit.
        unitCost = dec(l.unitCost).times(dec(l.quantity)).div(baseQty);
      } else if (kind === 'RECEIPT' && source === 'OPENING') {
        throw new BadRequestException('unitCost is required for opening stock');
      }
      out.push({
        productId: l.productId,
        enteredQty: dec(l.quantity),
        baseQty,
        unitId: l.unitId,
        unitCost,
        batchNo: l.batchNo,
        expiryDate: l.expiryDate ? toDate(l.expiryDate) : undefined,
        binId: l.binId,
      });
    }
    return out;
  }

  private receiptLineData(l: ResolvedLine) {
    return {
      productId: l.productId,
      unitId: l.unitId,
      enteredQty: l.enteredQty.toFixed(4),
      baseQty: l.baseQty.toFixed(4),
      unitCost: l.unitCost.toFixed(4),
      batchNo: l.batchNo,
      expiryDate: l.expiryDate,
      binId: l.binId,
    };
  }

  private issueLineData(l: ResolvedLine) {
    return {
      productId: l.productId,
      unitId: l.unitId,
      enteredQty: l.enteredQty.toFixed(4),
      baseQty: l.baseQty.toFixed(4),
      unitCost: '0',
      fromBinId: l.binId,
    };
  }

  private parseStatus(status: string): GoodsDocStatus {
    const found = (Object.values(GoodsDocStatus) as string[]).includes(status);
    if (!found) throw new BadRequestException(`Unknown status: ${status}`);
    return status as GoodsDocStatus;
  }

  private async receiptConflict(client: Prisma.TransactionClient | PrismaService, id: string, expected: string): Promise<never> {
    const d = await client.goodsReceipt.findUnique({ where: { id }, select: { status: true } });
    if (!d) throw new NotFoundException('Goods receipt not found');
    throw new ConflictException(`Goods receipt is ${d.status}; expected ${expected}`);
  }

  private async issueConflict(client: Prisma.TransactionClient | PrismaService, id: string, expected: string): Promise<never> {
    const d = await client.goodsIssue.findUnique({ where: { id }, select: { status: true } });
    if (!d) throw new NotFoundException('Goods issue not found');
    throw new ConflictException(`Goods issue is ${d.status}; expected ${expected}`);
  }
}
