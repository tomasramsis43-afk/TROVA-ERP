# inventory-warehouse

**Domain:** Products, warehouses, stock movements, inventory valuation, stocktaking and adjustments.

## When to use

Use this skill when creating or modifying inventory functionality: products, categories, units, multiple warehouses, stock receipts, stock issues, transfers, stock adjustments, stocktaking, stock movement history, reorder levels, inventory valuation, cancellation/correction workflows, or audit trails.

## Actual implementation (from code)

- **Module:** `apps/api/src/modules/inventory/` — `inventory.controller.ts`, `inventory.module.ts`, `inventory.service.ts`, `stock.service.ts`, `goods-documents.controller.ts`, `goods-documents.service.ts`, `stock-counts.service.ts`, `dto/` (goods-documents, inventory, stock-count), `storage/` (storage module, controllers, services, dto).
- **Schema models:** `Unit`, `ProductCategory`, `Product`, `ProductUnit`, `CustomerPrice`, `Warehouse`, `StorageZone`, `StorageShelf`, `StorageBin`, `StockBalance`, `StockLayer`, `StockMovement`, `StockTransfer`, `StockTransferLine`, `GoodsReceipt`, `GoodsReceiptLine`, `GoodsIssue`, `GoodsIssueLine`, `StockCount`, `StockCountLine`.
- **Warehouse types:** `MAIN` | `BRANCH` | `VEHICLE`. Default receipt policy FIFO, issue policy FEFO.
- **Stock balance:** `@@id([warehouseId, productId])`, quantity in base units, `CHECK (quantity >= 0)` constraint in `prisma/sql/constraints.sql`.
- **Stock movement types:** `OPENING`, `PURCHASE_IN`, `PURCHASE_RETURN_OUT`, `SALE_OUT`, `SALE_RETURN_IN`, `TRANSFER_OUT`, `TRANSFER_IN`, `ADJUSTMENT_IN`, `ADJUSTMENT_OUT`. `quantity` is signed (positive = in). Append-only; DB trigger enforces immutability (`prisma/sql/immutability.sql`).
- **Stock layers:** FIFO cost layers (`StockLayer` with `unitCost`, `remaining`, `receivedAt`, `batchNo`, `expiryDate`).
- **Goods documents:** `GoodsReceipt` / `GoodsIssue` with workflow `DRAFT → PENDING_APPROVAL → APPROVED → POSTED → CANCELLED/REJECTED`. Each has `journalEntryId` for accounting integration.
- **Stock transfer:** `TransferStatus` DRAFT → PENDING_APPROVAL → APPROVED → PREPARING → IN_TRANSIT → PARTIALLY_RECEIVED → COMPLETED → REJECTED/CANCELLED.
- **Stock count:** `StockCountStatus` DRAFT → APPROVED → CANCELLED. Approving books differences as adjustments.

## Inventory rules

1. **Stock movements are append-only and immutable.** Never update or delete historical `StockMovement` rows. Corrections use a new compensating movement (ADJUSTMENT_IN / ADJUSTMENT_OUT).
2. **Quantity cannot go negative.** `CHECK (quantity >= 0)` on `StockBalance`; `negative-stock.e2e.spec.ts` verifies this.
3. **Valuation:** weighted average (`Product.avgCost`) maintained by the stock engine; FIFO layers (`StockLayer`) for detailed cost tracking.
4. **Idempotency:** `StockMovement.idempotencyKey @unique`, `StockTransfer.idempotencyKey @unique`, goods document `idempotencyKey @unique`.
5. **Reorder levels:** `Product.reorderLevel`, `minLevel`, `maxLevel` for overstock reporting.
6. **Goods receipts/issues are independent of invoices.** A receipt does not require a purchase invoice; an issue does not require a sales invoice.

## Acceptance criteria

- [ ] Stock movements are append-only; no UPDATE/DELETE on historical `StockMovement`.
- [ ] `StockBalance.quantity` never goes below zero (DB constraint + application guard).
- [ ] Every stock receipt/issue/transfer/adjustment creates `StockMovement` rows and updates `StockBalance`.
- [ ] FIFO/FEFO layer consumption is deterministic and tested.
- [ ] Goods documents follow DRAFT → APPROVED → POSTED workflow; posted documents cannot be modified directly.
- [ ] Stocktaking approval books differences as adjustment movements.
- [ ] Transfer workflow: source decremented only on shipment, destination incremented on receipt.
- [ ] `npm run typecheck` and inventory tests pass.

## Testing requirements

- [ ] Run `apps/api/test/inventory.e2e.spec.ts`, `apps/api/test/goods-documents.e2e.spec.ts`, `apps/api/test/stock-counts.e2e.spec.ts`, `apps/api/test/negative-stock.e2e.spec.ts`, `apps/api/test/valuation-method.e2e.spec.ts`, `apps/api/test/product-levels.e2e.spec.ts`.
- [ ] Run `apps/api/src/modules/inventory/**` service tests if present.
- [ ] Verify stock movement history is never altered (append-only).

## Related skills

- `postgres-prisma` — Decimal quantities, indexes on stock movements, tenant scoping.
- `accounting-finance` — goods receipts/issues post journal entries.
- `treasury-banking` — purchase/sale payments may be linked to inventory docs.
- `rbac-security` — warehouse access restrictions (`allowedUserIds`, `managerId`).