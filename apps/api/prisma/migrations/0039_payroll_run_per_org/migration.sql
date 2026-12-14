-- Payroll runs are company-wide and unique per organization/month, not globally unique.
-- Backfill any legacy NULL tenant IDs before enforcing the composite key.
UPDATE "PayrollRun"
SET "organizationId" = default_org_id()
WHERE "organizationId" IS NULL;

ALTER TABLE "PayrollRun"
  ALTER COLUMN "organizationId" SET DEFAULT default_org_id(),
  ALTER COLUMN "organizationId" SET NOT NULL;

DROP INDEX IF EXISTS "PayrollRun_period_key";

CREATE UNIQUE INDEX "PayrollRun_organizationId_period_key"
  ON "PayrollRun" ("organizationId", "period");
