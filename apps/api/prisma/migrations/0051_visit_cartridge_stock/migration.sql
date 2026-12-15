-- Maintenance visits take their cartridges out of stock: where they came from and the cost entry (ADR 0002).
ALTER TABLE "ContractVisit" ADD COLUMN "costEntryId" TEXT,
ADD COLUMN "stockWarehouseId" TEXT;

CREATE UNIQUE INDEX "ContractVisit_costEntryId_key" ON "ContractVisit"("costEntryId");
