-- Settings and fiscal periods become per-organization.
--
-- They used to be global rows: one tenant changing the VAT rate, the discount
-- approval threshold or closing a fiscal period silently changed it for every
-- other tenant. Existing rows belong to the seeded default organization (the
-- only organization that existed when they were written).
--
-- Safe to retry: every step is idempotent, and the migration aborts instead of
-- inventing an owner if a row cannot be attributed to the default organization.

ALTER TABLE "Setting" ADD COLUMN IF NOT EXISTS "organizationId" TEXT;
ALTER TABLE "Setting" ALTER COLUMN "organizationId" SET DEFAULT default_org_id();
UPDATE "Setting" SET "organizationId" = default_org_id() WHERE "organizationId" IS NULL;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "Setting" WHERE "organizationId" IS NULL) THEN
    RAISE EXCEPTION 'Cannot scope Setting: no default organization exists to own the existing rows';
  END IF;
END $$;
ALTER TABLE "Setting" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "Setting" DROP CONSTRAINT IF EXISTS "Setting_pkey";
ALTER TABLE "Setting" ADD CONSTRAINT "Setting_pkey" PRIMARY KEY ("organizationId", "key");

ALTER TABLE "FiscalPeriod" ADD COLUMN IF NOT EXISTS "organizationId" TEXT;
ALTER TABLE "FiscalPeriod" ALTER COLUMN "organizationId" SET DEFAULT default_org_id();
UPDATE "FiscalPeriod" SET "organizationId" = default_org_id() WHERE "organizationId" IS NULL;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "FiscalPeriod" WHERE "organizationId" IS NULL) THEN
    RAISE EXCEPTION 'Cannot scope FiscalPeriod: no default organization exists to own the existing rows';
  END IF;
END $$;
ALTER TABLE "FiscalPeriod" ALTER COLUMN "organizationId" SET NOT NULL;
DROP INDEX IF EXISTS "FiscalPeriod_startDate_endDate_key";
CREATE UNIQUE INDEX IF NOT EXISTS "FiscalPeriod_organizationId_startDate_endDate_key"
  ON "FiscalPeriod"("organizationId", "startDate", "endDate");

-- Stock balances created by the raw-SQL fast path were stamped with the default
-- organization even when they belonged to another tenant. Re-attribute them from
-- the warehouse that actually owns the stock.
UPDATE "StockBalance" b
   SET "organizationId" = w."organizationId"
  FROM "Warehouse" w
 WHERE b."warehouseId" = w."id"
   AND w."organizationId" IS NOT NULL
   AND b."organizationId" IS DISTINCT FROM w."organizationId";
