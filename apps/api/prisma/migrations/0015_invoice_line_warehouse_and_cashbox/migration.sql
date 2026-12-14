-- AlterTable
ALTER TABLE "SalesInvoice" ADD COLUMN "financialAccountId" TEXT;

-- AlterTable
ALTER TABLE "SalesInvoiceLine" ADD COLUMN "warehouseId" TEXT;

-- AlterTable
ALTER TABLE "PurchaseInvoice" ADD COLUMN "financialAccountId" TEXT;

-- AlterTable
ALTER TABLE "PurchaseInvoiceLine" ADD COLUMN "warehouseId" TEXT;

-- CreateIndex
CREATE INDEX "SalesInvoiceLine_warehouseId_idx" ON "SalesInvoiceLine"("warehouseId");

-- CreateIndex
CREATE INDEX "PurchaseInvoiceLine_warehouseId_idx" ON "PurchaseInvoiceLine"("warehouseId");

-- AddForeignKey
ALTER TABLE "SalesInvoice" ADD CONSTRAINT "SalesInvoice_financialAccountId_fkey" FOREIGN KEY ("financialAccountId") REFERENCES "FinancialAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesInvoiceLine" ADD CONSTRAINT "SalesInvoiceLine_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseInvoice" ADD CONSTRAINT "PurchaseInvoice_financialAccountId_fkey" FOREIGN KEY ("financialAccountId") REFERENCES "FinancialAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseInvoiceLine" ADD CONSTRAINT "PurchaseInvoiceLine_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE SET NULL ON UPDATE CASCADE;
