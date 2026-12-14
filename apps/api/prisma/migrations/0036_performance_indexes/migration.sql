-- Composite indexes for the heavy report/ledger/stock queries that filter by organization + status + date.
-- All indexes are additive and online-safe to create on existing data.

CREATE INDEX IF NOT EXISTS "JournalEntry_status_entryDate_idx"
  ON "JournalEntry" ("status", "entryDate");

CREATE INDEX IF NOT EXISTS "JournalEntry_organizationId_status_entryDate_idx"
  ON "JournalEntry" ("organizationId", "status", "entryDate");

CREATE INDEX IF NOT EXISTS "JournalLine_organizationId_partyType_partyId_idx"
  ON "JournalLine" ("organizationId", "partyType", "partyId");

CREATE INDEX IF NOT EXISTS "StockMovement_warehouseId_movementDate_productId_idx"
  ON "StockMovement" ("warehouseId", "movementDate", "productId");

CREATE INDEX IF NOT EXISTS "Voucher_organizationId_voucherDate_idx"
  ON "Voucher" ("organizationId", "voucherDate");

CREATE INDEX IF NOT EXISTS "RouteVisit_organizationId_routeId_visitDate_idx"
  ON "RouteVisit" ("organizationId", "routeId", "visitDate");

CREATE INDEX IF NOT EXISTS "SalesInvoice_organizationId_status_invoiceDate_idx"
  ON "SalesInvoice" ("organizationId", "status", "invoiceDate");

CREATE INDEX IF NOT EXISTS "SalesInvoiceLine_organizationId_productId_idx"
  ON "SalesInvoiceLine" ("organizationId", "productId");
