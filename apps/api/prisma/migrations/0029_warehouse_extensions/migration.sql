-- CreateEnum
CREATE TYPE "GoodsDocStatus" AS ENUM ('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'POSTED', 'CANCELLED', 'REJECTED');

-- CreateEnum
CREATE TYPE "GoodsDocKind" AS ENUM ('RECEIPT', 'ISSUE');

-- CreateEnum
CREATE TYPE "GoodsDocSource" AS ENUM ('PURCHASE', 'PURCHASE_RETURN', 'TRANSFER_IN', 'TRANSFER_OUT', 'SALE', 'SALE_RETURN', 'INTERNAL_USE', 'DAMAGED', 'SAMPLE', 'OPENING', 'ADJUSTMENT');

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "valuationMethod" VARCHAR(20) NOT NULL DEFAULT 'WEIGHTED_AVERAGE';

-- AlterTable
ALTER TABLE "Warehouse" ADD COLUMN     "allowedUserIds" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "issuePolicy" VARCHAR(10) NOT NULL DEFAULT 'FEFO',
ADD COLUMN     "managerId" TEXT,
ADD COLUMN     "receiptPolicy" VARCHAR(10) NOT NULL DEFAULT 'FIFO';

-- AlterTable
ALTER TABLE "StockBalance" ADD COLUMN     "binId" TEXT;

-- AlterTable
ALTER TABLE "StockTransfer" ADD COLUMN     "approvedAt" TIMESTAMP(3),
ADD COLUMN     "approvedById" TEXT,
ADD COLUMN     "cancelReason" TEXT,
ADD COLUMN     "receivedAt" TIMESTAMP(3),
ALTER COLUMN "status" SET DEFAULT 'DRAFT';

-- AlterTable
ALTER TABLE "StockTransferLine" ADD COLUMN     "batchNo" TEXT,
ADD COLUMN     "expiryDate" DATE,
ADD COLUMN     "receivedQty" DECIMAL(18,4),
ADD COLUMN     "shippedQty" DECIMAL(18,4),
ADD COLUMN     "toBinId" TEXT;

-- CreateTable
CREATE TABLE "StorageZone" (
    "id" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "organizationId" TEXT DEFAULT default_org_id(),

    CONSTRAINT "StorageZone_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StorageShelf" (
    "id" TEXT NOT NULL,
    "zoneId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "level" INTEGER NOT NULL DEFAULT 1,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "organizationId" TEXT DEFAULT default_org_id(),

    CONSTRAINT "StorageShelf_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StorageBin" (
    "id" TEXT NOT NULL,
    "shelfId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "nameAr" TEXT,
    "nameEn" TEXT,
    "capacityQty" DECIMAL(18,4),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "organizationId" TEXT DEFAULT default_org_id(),

    CONSTRAINT "StorageBin_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GoodsReceipt" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "kind" "GoodsDocKind" NOT NULL DEFAULT 'RECEIPT',
    "source" "GoodsDocSource" NOT NULL,
    "sourceId" TEXT,
    "warehouseId" TEXT NOT NULL,
    "receiptDate" DATE NOT NULL,
    "status" "GoodsDocStatus" NOT NULL DEFAULT 'DRAFT',
    "cancelReason" TEXT,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "postedById" TEXT,
    "postedAt" TIMESTAMP(3),
    "journalEntryId" TEXT,
    "idempotencyKey" TEXT,
    "note" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "organizationId" TEXT DEFAULT default_org_id(),

    CONSTRAINT "GoodsReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GoodsReceiptLine" (
    "id" TEXT NOT NULL,
    "receiptId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "batchNo" TEXT,
    "expiryDate" DATE,
    "unitId" TEXT,
    "enteredQty" DECIMAL(18,4) NOT NULL,
    "baseQty" DECIMAL(18,4) NOT NULL,
    "unitCost" DECIMAL(18,4) NOT NULL,
    "binId" TEXT,
    "organizationId" TEXT DEFAULT default_org_id(),

    CONSTRAINT "GoodsReceiptLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GoodsIssue" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "kind" "GoodsDocKind" NOT NULL DEFAULT 'ISSUE',
    "source" "GoodsDocSource" NOT NULL,
    "sourceId" TEXT,
    "warehouseId" TEXT NOT NULL,
    "issueDate" DATE NOT NULL,
    "status" "GoodsDocStatus" NOT NULL DEFAULT 'DRAFT',
    "cancelReason" TEXT,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "postedById" TEXT,
    "postedAt" TIMESTAMP(3),
    "journalEntryId" TEXT,
    "idempotencyKey" TEXT,
    "note" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "organizationId" TEXT DEFAULT default_org_id(),

    CONSTRAINT "GoodsIssue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GoodsIssueLine" (
    "id" TEXT NOT NULL,
    "issueId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "batchNo" TEXT,
    "expiryDate" DATE,
    "unitId" TEXT,
    "enteredQty" DECIMAL(18,4) NOT NULL,
    "baseQty" DECIMAL(18,4) NOT NULL,
    "unitCost" DECIMAL(18,4) NOT NULL,
    "fromBinId" TEXT,
    "organizationId" TEXT DEFAULT default_org_id(),

    CONSTRAINT "GoodsIssueLine_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StorageZone_code_key" ON "StorageZone"("code");

-- CreateIndex
CREATE INDEX "StorageZone_warehouseId_idx" ON "StorageZone"("warehouseId");

-- CreateIndex
CREATE INDEX "StorageZone_organizationId_idx" ON "StorageZone"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "StorageShelf_code_key" ON "StorageShelf"("code");

-- CreateIndex
CREATE INDEX "StorageShelf_zoneId_idx" ON "StorageShelf"("zoneId");

-- CreateIndex
CREATE INDEX "StorageShelf_organizationId_idx" ON "StorageShelf"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "StorageBin_code_key" ON "StorageBin"("code");

-- CreateIndex
CREATE INDEX "StorageBin_shelfId_idx" ON "StorageBin"("shelfId");

-- CreateIndex
CREATE INDEX "StorageBin_organizationId_idx" ON "StorageBin"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "GoodsReceipt_number_key" ON "GoodsReceipt"("number");

-- CreateIndex
CREATE UNIQUE INDEX "GoodsReceipt_idempotencyKey_key" ON "GoodsReceipt"("idempotencyKey");

-- CreateIndex
CREATE INDEX "GoodsReceipt_warehouseId_idx" ON "GoodsReceipt"("warehouseId");

-- CreateIndex
CREATE INDEX "GoodsReceipt_status_idx" ON "GoodsReceipt"("status");

-- CreateIndex
CREATE INDEX "GoodsReceipt_source_sourceId_idx" ON "GoodsReceipt"("source", "sourceId");

-- CreateIndex
CREATE INDEX "GoodsReceipt_organizationId_idx" ON "GoodsReceipt"("organizationId");

-- CreateIndex
CREATE INDEX "GoodsReceiptLine_receiptId_idx" ON "GoodsReceiptLine"("receiptId");

-- CreateIndex
CREATE INDEX "GoodsReceiptLine_productId_idx" ON "GoodsReceiptLine"("productId");

-- CreateIndex
CREATE INDEX "GoodsReceiptLine_organizationId_idx" ON "GoodsReceiptLine"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "GoodsIssue_number_key" ON "GoodsIssue"("number");

-- CreateIndex
CREATE UNIQUE INDEX "GoodsIssue_idempotencyKey_key" ON "GoodsIssue"("idempotencyKey");

-- CreateIndex
CREATE INDEX "GoodsIssue_warehouseId_idx" ON "GoodsIssue"("warehouseId");

-- CreateIndex
CREATE INDEX "GoodsIssue_status_idx" ON "GoodsIssue"("status");

-- CreateIndex
CREATE INDEX "GoodsIssue_source_sourceId_idx" ON "GoodsIssue"("source", "sourceId");

-- CreateIndex
CREATE INDEX "GoodsIssue_organizationId_idx" ON "GoodsIssue"("organizationId");

-- CreateIndex
CREATE INDEX "GoodsIssueLine_issueId_idx" ON "GoodsIssueLine"("issueId");

-- CreateIndex
CREATE INDEX "GoodsIssueLine_productId_idx" ON "GoodsIssueLine"("productId");

-- CreateIndex
CREATE INDEX "GoodsIssueLine_organizationId_idx" ON "GoodsIssueLine"("organizationId");

-- CreateIndex
CREATE INDEX "Warehouse_managerId_idx" ON "Warehouse"("managerId");

-- CreateIndex
CREATE INDEX "StockBalance_binId_idx" ON "StockBalance"("binId");

-- CreateIndex
CREATE UNIQUE INDEX "StockBalance_warehouseId_productId_binId_key" ON "StockBalance"("warehouseId", "productId", "binId");

-- CreateIndex
CREATE INDEX "StockTransfer_status_idx" ON "StockTransfer"("status");

-- AddForeignKey
ALTER TABLE "Warehouse" ADD CONSTRAINT "Warehouse_managerId_fkey" FOREIGN KEY ("managerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StorageZone" ADD CONSTRAINT "StorageZone_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StorageShelf" ADD CONSTRAINT "StorageShelf_zoneId_fkey" FOREIGN KEY ("zoneId") REFERENCES "StorageZone"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StorageBin" ADD CONSTRAINT "StorageBin_shelfId_fkey" FOREIGN KEY ("shelfId") REFERENCES "StorageShelf"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockBalance" ADD CONSTRAINT "StockBalance_binId_fkey" FOREIGN KEY ("binId") REFERENCES "StorageBin"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockTransfer" ADD CONSTRAINT "StockTransfer_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockTransferLine" ADD CONSTRAINT "StockTransferLine_toBinId_fkey" FOREIGN KEY ("toBinId") REFERENCES "StorageBin"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoodsReceipt" ADD CONSTRAINT "GoodsReceipt_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoodsReceipt" ADD CONSTRAINT "GoodsReceipt_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoodsReceipt" ADD CONSTRAINT "GoodsReceipt_postedById_fkey" FOREIGN KEY ("postedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoodsReceiptLine" ADD CONSTRAINT "GoodsReceiptLine_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "GoodsReceipt"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoodsReceiptLine" ADD CONSTRAINT "GoodsReceiptLine_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoodsReceiptLine" ADD CONSTRAINT "GoodsReceiptLine_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoodsReceiptLine" ADD CONSTRAINT "GoodsReceiptLine_binId_fkey" FOREIGN KEY ("binId") REFERENCES "StorageBin"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoodsIssue" ADD CONSTRAINT "GoodsIssue_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoodsIssue" ADD CONSTRAINT "GoodsIssue_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoodsIssue" ADD CONSTRAINT "GoodsIssue_postedById_fkey" FOREIGN KEY ("postedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoodsIssueLine" ADD CONSTRAINT "GoodsIssueLine_issueId_fkey" FOREIGN KEY ("issueId") REFERENCES "GoodsIssue"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoodsIssueLine" ADD CONSTRAINT "GoodsIssueLine_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoodsIssueLine" ADD CONSTRAINT "GoodsIssueLine_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoodsIssueLine" ADD CONSTRAINT "GoodsIssueLine_fromBinId_fkey" FOREIGN KEY ("fromBinId") REFERENCES "StorageBin"("id") ON DELETE SET NULL ON UPDATE CASCADE;
