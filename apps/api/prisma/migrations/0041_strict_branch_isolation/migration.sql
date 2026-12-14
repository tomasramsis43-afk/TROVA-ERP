-- Strict branch isolation: add branchId to key operational entities.
-- Existing rows keep branchId NULL (visible to system-wide users only).
-- No existing record is assigned to an arbitrary branch.
-- This migration is additive and does not modify any existing data.

-- Sales invoices and returns
ALTER TABLE "SalesInvoice" ADD COLUMN "branchId" TEXT;
CREATE INDEX "SalesInvoice_branchId_idx" ON "SalesInvoice"("branchId");
ALTER TABLE "SalesInvoice" ADD CONSTRAINT "SalesInvoice_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Purchase invoices and returns
ALTER TABLE "PurchaseInvoice" ADD COLUMN "branchId" TEXT;
CREATE INDEX "PurchaseInvoice_branchId_idx" ON "PurchaseInvoice"("branchId");
ALTER TABLE "PurchaseInvoice" ADD CONSTRAINT "PurchaseInvoice_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Vouchers (receipts, payments, transfers)
ALTER TABLE "Voucher" ADD COLUMN "branchId" TEXT;
CREATE INDEX "Voucher_branchId_idx" ON "Voucher"("branchId");
ALTER TABLE "Voucher" ADD CONSTRAINT "Voucher_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Stock movements (append-only inventory ledger)
ALTER TABLE "StockMovement" ADD COLUMN "branchId" TEXT;
CREATE INDEX "StockMovement_branchId_idx" ON "StockMovement"("branchId");
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Stock transfers between warehouses/branches
ALTER TABLE "StockTransfer" ADD COLUMN "branchId" TEXT;
CREATE INDEX "StockTransfer_branchId_idx" ON "StockTransfer"("branchId");
ALTER TABLE "StockTransfer" ADD CONSTRAINT "StockTransfer_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Approval requests (maker-checker workflows)
ALTER TABLE "ApprovalRequest" ADD COLUMN "branchId" TEXT;
CREATE INDEX "ApprovalRequest_branchId_idx" ON "ApprovalRequest"("branchId");
ALTER TABLE "ApprovalRequest" ADD CONSTRAINT "ApprovalRequest_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Audit logs (branch-level filtering of the audit trail)
ALTER TABLE "AuditLog" ADD COLUMN "branchId" TEXT;
CREATE INDEX "AuditLog_branchId_idx" ON "AuditLog"("branchId");
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
