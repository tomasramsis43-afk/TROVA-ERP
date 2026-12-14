-- Full tenant isolation: scope every business table to an organization.
-- Existing rows are attached to the seeded default organization.
-- The migration is idempotent so it can be retried after a failed deploy.

CREATE OR REPLACE FUNCTION "default_org_id"() RETURNS TEXT AS $$
  SELECT "id" FROM "Organization" WHERE "slug" = 'default' LIMIT 1
$$ LANGUAGE sql STABLE;

DO $$
DECLARE
  table_name TEXT;
  org_id TEXT;
  tenant_tables TEXT[] := ARRAY[
    'AuditLog', 'Account', 'JournalEntry', 'JournalLine', 'RecurringJournal', 'RecurringJournalLine',
    'Unit', 'ProductCategory', 'Product', 'ProductUnit', 'CustomerPrice', 'Customer', 'Supplier',
    'Warehouse', 'StockBalance', 'StockLayer', 'StockMovement', 'StockTransfer', 'StockTransferLine',
    'SalesInvoice', 'SalesInvoiceLine', 'PurchaseInvoice', 'PurchaseInvoiceLine', 'CreditOverride',
    'FinancialAccount', 'CashboxClosing', 'Voucher', 'Cheque', 'BankReconciliation', 'ReconciledLine',
    'GeoArea', 'Route', 'RouteVisit', 'Vehicle', 'Representative', 'CommissionRule', 'CommissionEntry',
    'RepClosing', 'RepClosingLine', 'Employee', 'Attendance', 'LeaveRequest', 'EmployeeAdvance',
    'PayrollRun', 'PayrollLine', 'SyncOperation', 'StockCount', 'StockCountLine', 'PurchaseOrder',
    'PurchaseOrderLine', 'SalesOrder', 'SalesOrderLine', 'EcommerceConnection', 'EcommerceOrder',
    'FixedAsset', 'AssetDepreciation', 'Budget'
  ];
BEGIN
  -- Columns and indexes first: safe even if an earlier attempt partially applied DDL.
  FOREACH table_name IN ARRAY tenant_tables LOOP
    EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS "organizationId" TEXT', table_name);
    EXECUTE format('ALTER TABLE %I ALTER COLUMN "organizationId" SET DEFAULT default_org_id()', table_name);
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I("organizationId")', table_name || '_organizationId_idx', table_name);
  END LOOP;

  SELECT "default_org_id"() INTO org_id;
  IF org_id IS NOT NULL THEN
    -- Four ledgers are append-only/immutable. Temporarily suspend their guards
    -- so legacy rows can be tagged; everything runs inside Prisma's migration
    -- transaction, so the triggers are restored even if the backfill fails.
    ALTER TABLE "AuditLog" DISABLE TRIGGER USER;
    ALTER TABLE "JournalEntry" DISABLE TRIGGER USER;
    ALTER TABLE "JournalLine" DISABLE TRIGGER USER;
    ALTER TABLE "StockMovement" DISABLE TRIGGER USER;

    FOREACH table_name IN ARRAY tenant_tables LOOP
      EXECUTE format('UPDATE %I SET "organizationId" = $1 WHERE "organizationId" IS NULL', table_name) USING org_id;
    END LOOP;

    ALTER TABLE "AuditLog" ENABLE TRIGGER USER;
    ALTER TABLE "JournalEntry" ENABLE TRIGGER USER;
    ALTER TABLE "JournalLine" ENABLE TRIGGER USER;
    ALTER TABLE "StockMovement" ENABLE TRIGGER USER;
  END IF;
END $$;
