-- Persist the accounting result of a fixed-asset disposal. Existing disposed assets
-- remain historical records; no journal entries are fabricated for old disposals.
ALTER TABLE "FixedAsset"
  ADD COLUMN "disposalType" TEXT,
  ADD COLUMN "disposalProceeds" DECIMAL(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN "disposalEntryId" TEXT;

CREATE UNIQUE INDEX "FixedAsset_disposalEntryId_key"
  ON "FixedAsset"("disposalEntryId");
