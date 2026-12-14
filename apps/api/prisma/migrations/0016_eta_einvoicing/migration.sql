-- AlterTable
ALTER TABLE "SalesInvoice" ADD COLUMN "etaUuid" TEXT;
ALTER TABLE "SalesInvoice" ADD COLUMN "etaStatus" TEXT;
ALTER TABLE "SalesInvoice" ADD COLUMN "etaSubmittedAt" TIMESTAMP(3);
ALTER TABLE "SalesInvoice" ADD COLUMN "etaResponse" JSONB;

-- AlterTable
ALTER TABLE "PurchaseInvoice" ADD COLUMN "etaUuid" TEXT;
ALTER TABLE "PurchaseInvoice" ADD COLUMN "etaStatus" TEXT;
ALTER TABLE "PurchaseInvoice" ADD COLUMN "etaSubmittedAt" TIMESTAMP(3);
ALTER TABLE "PurchaseInvoice" ADD COLUMN "etaResponse" JSONB;

-- CreateIndex
CREATE INDEX "SalesInvoice_etaUuid_idx" ON "SalesInvoice"("etaUuid");
CREATE INDEX "PurchaseInvoice_etaUuid_idx" ON "PurchaseInvoice"("etaUuid");