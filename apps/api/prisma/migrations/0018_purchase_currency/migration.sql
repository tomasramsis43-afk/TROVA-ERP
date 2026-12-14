-- AlterTable
ALTER TABLE "PurchaseInvoice" ADD COLUMN "currency" TEXT NOT NULL DEFAULT 'EGP';
ALTER TABLE "PurchaseInvoice" ADD COLUMN "exchangeRate" DECIMAL(18,6) NOT NULL DEFAULT 1;