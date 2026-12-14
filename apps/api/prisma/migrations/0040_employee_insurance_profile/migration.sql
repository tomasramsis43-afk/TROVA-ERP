ALTER TABLE "Employee"
  ADD COLUMN "isSociallyInsured" BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN "insurableWage" DECIMAL(18,2),
  ADD COLUMN "socialInsuranceExemptionReason" TEXT;

ALTER TABLE "PayrollLine"
  ADD COLUMN "insurableWage" DECIMAL(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN "isSociallyInsured" BOOLEAN NOT NULL DEFAULT TRUE;
