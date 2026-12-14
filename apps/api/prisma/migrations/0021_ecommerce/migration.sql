-- CreateTable
CREATE TABLE "EcommerceConnection" (
    "id" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "storeName" TEXT NOT NULL,
    "storeUrl" TEXT,
    "apiKey" TEXT,
    "apiSecret" TEXT,
    "webhookSecret" TEXT,
    "warehouseId" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EcommerceConnection_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "EcommerceOrder" (
    "id" TEXT NOT NULL,
    "connectionId" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "remoteOrderId" TEXT NOT NULL,
    "remoteNumber" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "localInvoiceId" TEXT,
    "customerName" TEXT,
    "customerPhone" TEXT,
    "customerEmail" TEXT,
    "total" DECIMAL(18,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'EGP',
    "payload" JSONB,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EcommerceOrder_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EcommerceOrder_connectionId_remoteOrderId_key" ON "EcommerceOrder"("connectionId", "remoteOrderId");
CREATE INDEX "EcommerceOrder_status_createdAt_idx" ON "EcommerceOrder"("status", "createdAt");
CREATE INDEX "EcommerceConnection_platform_isActive_idx" ON "EcommerceConnection"("platform", "isActive");

-- AddForeignKey
ALTER TABLE "EcommerceConnection" ADD CONSTRAINT "EcommerceConnection_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "EcommerceOrder" ADD CONSTRAINT "EcommerceOrder_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "EcommerceConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;