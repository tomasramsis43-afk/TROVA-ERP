-- Fiscal period close/reopen accountability.
-- Closing and reopening a period become dedicated, permission-checked actions; the columns record who did it, when,
-- and (for a reopen) the mandatory reason. Idempotent: safe to retry.

ALTER TABLE "FiscalPeriod" ADD COLUMN IF NOT EXISTS "closedAt" TIMESTAMP(3);
ALTER TABLE "FiscalPeriod" ADD COLUMN IF NOT EXISTS "closedById" TEXT;
ALTER TABLE "FiscalPeriod" ADD COLUMN IF NOT EXISTS "reopenedAt" TIMESTAMP(3);
ALTER TABLE "FiscalPeriod" ADD COLUMN IF NOT EXISTS "reopenedById" TEXT;
ALTER TABLE "FiscalPeriod" ADD COLUMN IF NOT EXISTS "reopenReason" TEXT;
