import { BadRequestException, Injectable } from '@nestjs/common';
import { MovementType, Prisma } from '@prisma/client';
import { Decimal, averageCostAfterRemoval, dec, roundQty } from '@erp/accounting-engine';
import { Tx } from '../accounting/journal/journal-posting.service';

export interface ApplyMovementInput {
  type: MovementType;
  direction: 'IN' | 'OUT';
  warehouseId: string;
  productId: string;
  /** Positive quantity in BASE units. */
  quantity: Decimal;
  /** Cost per base unit for IN movements. OUT movements always use the current average cost. */
  unitCost?: Decimal;
  movementDate: Date;
  source: string;
  sourceId?: string;
  idempotencyKey?: string;
  note?: string;
  createdById?: string;
  /** Batch/lot identifier carried on inbound transactions. */
  batchNo?: string;
  /** Expiry date for FEFO consumption. */
  expiryDate?: Date;
  /**
   * OUT only: this movement cancels an earlier receipt that came in at this cost per base unit. The goods then leave at
   * that cost and the product's weighted average is recomputed without them, so stock valuation keeps matching the
   * reversing journal entry (which credits inventory at the original cost).
   */
  removalCost?: Decimal;
  /** Only callers whose actor holds inventory:override_negative may set this. */
  allowNegative?: boolean;
  /** Mandatory recorded justification when an oversell drives stock below zero. */
  negativeStockReason?: string;
}

export interface ConsumedLayer {
  layerId: string;
  quantity: Decimal;
  batchNo: string | null;
  expiryDate: Date | null;
}

/**
 * The only writer of StockBalance / StockMovement. Guarantees:
 *  - stock never goes negative unless the actor holds inventory:override_negative
 *    and supplies a recorded reason (guarded UPDATE + application-level approval),
 *  - weighted-average cost is updated under a row lock,
 *  - the same idempotency key never moves stock twice.
 * Always call inside a transaction together with the matching journal posting.
 */
@Injectable()
export class StockService {
  /** Locks balance rows in a global order so concurrent multi-line operations cannot deadlock. */
  async lockBalances(tx: Tx, pairs: { warehouseId: string; productId: string }[]): Promise<void> {
    const unique = [...new Map(pairs.map((p) => [`${p.warehouseId}:${p.productId}`, p])).values()].sort((a, b) =>
      `${a.warehouseId}:${a.productId}`.localeCompare(`${b.warehouseId}:${b.productId}`),
    );
    // Raw SQL bypasses tenant middleware. Resolve warehouse ownership first and only lock
    // products belonging to one of the requested warehouse organizations.
    const warehouseIds = [...new Set(unique.map((p) => p.warehouseId))];
    const orgByWarehouse = await this.organizationByWarehouse(tx, warehouseIds);
    // Product rows are locked in a fixed order to avoid deadlocks between multi-line documents.
    const productIds = [...new Set(unique.map((p) => p.productId))].sort();
    if (productIds.length > 0 && warehouseIds.length > 0) {
      await tx.$queryRaw`SELECT p."id" FROM "Product" p
        WHERE p."id" IN (${Prisma.join(productIds)})
          AND EXISTS (
            SELECT 1 FROM "Warehouse" w
            WHERE w."id" IN (${Prisma.join(warehouseIds)})
              AND COALESCE(w."organizationId", default_org_id()) =
                  COALESCE(p."organizationId", default_org_id())
          )
        ORDER BY p."id" FOR UPDATE OF p`;
    }
    for (const p of unique) {
      await tx.$executeRaw`INSERT INTO "StockBalance" ("organizationId", "warehouseId", "productId", "quantity")
        VALUES (${orgByWarehouse.get(p.warehouseId) ?? null}::text, ${p.warehouseId}, ${p.productId}, 0)
        ON CONFLICT ("warehouseId", "productId") DO NOTHING`;
    }
    for (const p of unique) {
      await tx.$queryRaw`SELECT 1 FROM "StockBalance"
        WHERE "warehouseId" = ${p.warehouseId} AND "productId" = ${p.productId} FOR UPDATE`;
    }
  }

  /** Organization that owns each warehouse (used by the raw-SQL balance writes). */
  private async organizationByWarehouse(tx: Tx, warehouseIds: string[]): Promise<Map<string, string | null>> {
    const ids = [...new Set(warehouseIds)];
    if (ids.length === 0) return new Map();
    const rows = await tx.$queryRaw<{ id: string; organizationId: string | null }[]>`
      SELECT "id", "organizationId" FROM "Warehouse" WHERE "id" IN (${Prisma.join(ids)})`;
    return new Map(rows.map((r) => [r.id, r.organizationId]));
  }

  async apply(tx: Tx, input: ApplyMovementInput) {
    if (input.idempotencyKey) {
      const existing = await tx.stockMovement.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
      if (existing) return { movement: existing, created: false, layers: [] as ConsumedLayer[], negativeApproved: false };
    }
    const qty = roundQty(input.quantity);
    if (qty.lte(0)) throw new BadRequestException('Movement quantity must be greater than zero');

    const warehouse = await tx.warehouse.findUnique({ where: { id: input.warehouseId } });
    if (!warehouse || !warehouse.isActive) throw new BadRequestException('Warehouse not found or inactive');

    const rows = await tx.$queryRaw<{ avgCost: Prisma.Decimal }[]>`
      SELECT "avgCost" FROM "Product"
      WHERE "id" = ${input.productId}
        AND COALESCE("organizationId", default_org_id()) =
            COALESCE(${warehouse.organizationId ?? null}::text, default_org_id())
      FOR UPDATE`;
    if (rows.length === 0) throw new BadRequestException('Product not found');
    const avgCost = dec(rows[0].avgCost.toString());

    let unitCost: Decimal;
    let consumed: ConsumedLayer[] = [];
    let negativeApproved = false;
    if (input.direction === 'IN') {
      unitCost = input.unitCost ? dec(input.unitCost) : avgCost;
      if (input.type !== 'TRANSFER_IN') await this.updateAverageCost(tx, input.productId, avgCost, qty, unitCost);
      await tx.$executeRaw`INSERT INTO "StockBalance" ("organizationId", "warehouseId", "productId", "quantity")
        VALUES (${warehouse.organizationId ?? null}::text, ${input.warehouseId}, ${input.productId}, ${qty.toFixed(4)}::numeric)
        ON CONFLICT ("warehouseId", "productId")
        DO UPDATE SET "quantity" = "StockBalance"."quantity" + EXCLUDED."quantity",
          "organizationId" = COALESCE("StockBalance"."organizationId", EXCLUDED."organizationId")`;
      await tx.stockLayer.create({
        data: {
          productId: input.productId,
          warehouseId: input.warehouseId,
          quantity: qty.toFixed(4),
          remaining: qty.toFixed(4),
          unitCost: unitCost.toFixed(4),
          receivedAt: input.movementDate,
          source: input.source,
          sourceId: input.sourceId,
          batchNo: input.batchNo,
          expiryDate: input.expiryDate,
        },
      });
    } else {
      unitCost = input.removalCost ? dec(input.removalCost) : avgCost;
      const onHandBefore = input.removalCost ? await this.totalOnHand(tx, input.productId) : null;
      if (input.allowNegative) {
        // The caller has already been checked for inventory:override_negative. The reason is
        // mandatory only when the movement actually drives the balance below zero.
        await tx.$executeRaw`UPDATE "StockBalance"
          SET "quantity" = "quantity" - ${qty.toFixed(4)}::numeric
          WHERE "warehouseId" = ${input.warehouseId} AND "productId" = ${input.productId}`;
        const [row] = await tx.$queryRaw<{ quantity: Prisma.Decimal }[]>`
          SELECT "quantity" FROM "StockBalance"
          WHERE "warehouseId" = ${input.warehouseId} AND "productId" = ${input.productId}`;
        if (row && dec(row.quantity.toString()).lt(0)) {
          if (!input.negativeStockReason?.trim()) {
            throw new BadRequestException('Negative stock requires a recorded reason (negativeStockReason)');
          }
          negativeApproved = true;
        }
      } else {
        const updated = await tx.$executeRaw`UPDATE "StockBalance"
          SET "quantity" = "quantity" - ${qty.toFixed(4)}::numeric
          WHERE "warehouseId" = ${input.warehouseId} AND "productId" = ${input.productId}
            AND "quantity" >= ${qty.toFixed(4)}::numeric`;
        if (updated === 0) {
          throw new BadRequestException(`Insufficient stock in warehouse ${warehouse.code}`);
        }
      }
      consumed = await this.consumeLayers(tx, input.warehouseId, input.productId, qty);
      if (input.removalCost && onHandBefore) {
        const newAvg = averageCostAfterRemoval(onHandBefore, avgCost, qty, input.removalCost);
        await tx.product.update({ where: { id: input.productId }, data: { avgCost: newAvg.toFixed(4) } });
      }
    }

    const movement = await tx.stockMovement.create({
      data: {
        type: input.type,
        branchId: warehouse.branchId,
        warehouseId: input.warehouseId,
        productId: input.productId,
        quantity: (input.direction === 'IN' ? qty : qty.negated()).toFixed(4),
        unitCost: unitCost.toFixed(4),
        movementDate: input.movementDate,
        source: input.source,
        sourceId: input.sourceId,
        idempotencyKey: input.idempotencyKey,
        note: negativeApproved
          ? `Negative stock approved: ${input.negativeStockReason!.trim()}${input.note ? ` | ${input.note}` : ''}`
          : input.note,
        createdById: input.createdById,
      },
    });
    return { movement, created: true, layers: consumed, negativeApproved };
  }

  /**
   * Consumes cost layers FEFO (expiry first, then oldest receipt). Legacy stock that predates
   * layers is still sellable: this is best-effort and never blocks an OUT movement.
   */
  private async consumeLayers(tx: Tx, warehouseId: string, productId: string, qty: Decimal): Promise<ConsumedLayer[]> {
    const layers = await tx.stockLayer.findMany({
      where: { warehouseId, productId, remaining: { gt: 0 } },
      orderBy: [{ expiryDate: 'asc' }, { receivedAt: 'asc' }, { createdAt: 'asc' }],
    });
    let left = qty;
    const out: ConsumedLayer[] = [];
    for (const layer of layers) {
      if (left.lte(0)) break;
      const available = dec(layer.remaining.toString());
      const take = available.gte(left) ? left : available;
      const updated = await tx.stockLayer.updateMany({
        where: { id: layer.id, remaining: { gte: take.toFixed(4) } },
        data: { remaining: { decrement: take.toFixed(4) } },
      });
      if (updated.count === 0) continue;
      out.push({ layerId: layer.id, quantity: take, batchNo: layer.batchNo, expiryDate: layer.expiryDate });
      left = left.minus(take);
    }
    return out;
  }

  /**
   * Cancels a document's stock effect by writing equal and opposite movements (the ledger is never edited).
   * IN movements are reversed with OUT (which fails if the stock was already sold), and vice versa.
   */
  async reverseMovements(
    tx: Tx,
    source: string,
    sourceId: string,
    date: Date,
    actorId: string,
    types: { reverseOfIn: MovementType; reverseOfOut: MovementType },
  ): Promise<void> {
    const original = await tx.stockMovement.findMany({ where: { source, sourceId }, orderBy: { number: 'asc' } });
    await this.lockBalances(tx, original.map((m) => ({ warehouseId: m.warehouseId, productId: m.productId })));
    for (const m of original) {
      const isIn = m.quantity.gt(0);
      await this.apply(tx, {
        type: isIn ? types.reverseOfIn : types.reverseOfOut,
        direction: isIn ? 'OUT' : 'IN',
        warehouseId: m.warehouseId,
        productId: m.productId,
        quantity: dec(m.quantity.toString()).abs(),
        unitCost: dec(m.unitCost.toString()),
        // A cancelled receipt leaves at its own cost and is taken out of the average. Transfers never changed the average.
        ...(isIn && m.type !== 'TRANSFER_IN' ? { removalCost: dec(m.unitCost.toString()) } : {}),
        movementDate: date,
        source: `${source}_CANCEL`,
        sourceId,
        idempotencyKey: `cancel:${m.id}`,
        createdById: actorId,
      });
    }
  }

  private async totalOnHand(tx: Tx, productId: string): Promise<Decimal> {
    const [{ total }] = await tx.$queryRaw<{ total: Prisma.Decimal }[]>`
      SELECT COALESCE(SUM(b."quantity"), 0) AS total
      FROM "StockBalance" b
      JOIN "Product" p ON p."id" = b."productId"
      WHERE b."productId" = ${productId}
        AND COALESCE(b."organizationId", default_org_id()) = COALESCE(p."organizationId", default_org_id())`;
    return dec(total.toString());
  }

  private async updateAverageCost(tx: Tx, productId: string, oldAvg: Decimal, inQty: Decimal, inCost: Decimal) {
    const [{ total }] = await tx.$queryRaw<{ total: Prisma.Decimal }[]>`
      SELECT COALESCE(SUM(b."quantity"), 0) AS total
      FROM "StockBalance" b
      JOIN "Product" p ON p."id" = b."productId"
      WHERE b."productId" = ${productId}
        AND COALESCE(b."organizationId", default_org_id()) = COALESCE(p."organizationId", default_org_id())`;
    const onHand = dec(total.toString());
    const newQty = onHand.plus(inQty);
    // With no positive stock on hand (nothing, or an oversold negative balance) the old average carries no weight:
    // dividing by a zero or negative quantity would corrupt the cost, so the average restarts at the incoming cost.
    const newAvg =
      onHand.lte(0) || newQty.lte(0)
        ? inCost.toDecimalPlaces(4)
        : onHand.times(oldAvg).plus(inQty.times(inCost)).div(newQty).toDecimalPlaces(4);
    await tx.product.update({ where: { id: productId }, data: { avgCost: newAvg.toFixed(4) } });
  }
}
