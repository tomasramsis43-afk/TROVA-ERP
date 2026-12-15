-- Filter models with per-stage change intervals, filters installed at customers, and stage change history.

-- CreateTable
CREATE TABLE "FilterModel" (
    "id" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "nameEn" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "organizationId" TEXT DEFAULT default_org_id(),

    CONSTRAINT "FilterModel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FilterStage" (
    "id" TEXT NOT NULL,
    "filterModelId" TEXT NOT NULL,
    "stageNo" INTEGER NOT NULL,
    "nameAr" TEXT NOT NULL,
    "nameEn" TEXT,
    "intervalMonths" INTEGER NOT NULL,
    "productId" TEXT,
    "organizationId" TEXT DEFAULT default_org_id(),

    CONSTRAINT "FilterStage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CustomerFilter" (
    "id" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "filterModelId" TEXT NOT NULL,
    "installedAt" DATE NOT NULL,
    "serialNo" TEXT,
    "note" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "removedAt" DATE,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "organizationId" TEXT DEFAULT default_org_id(),

    CONSTRAINT "CustomerFilter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FilterStageChange" (
    "id" TEXT NOT NULL,
    "customerFilterId" TEXT NOT NULL,
    "stageNo" INTEGER NOT NULL,
    "changedAt" DATE NOT NULL,
    "representativeId" TEXT,
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "organizationId" TEXT DEFAULT default_org_id(),

    CONSTRAINT "FilterStageChange_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FilterModel_organizationId_idx" ON "FilterModel"("organizationId");

-- CreateIndex
CREATE INDEX "FilterStage_organizationId_idx" ON "FilterStage"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "FilterStage_filterModelId_stageNo_key" ON "FilterStage"("filterModelId", "stageNo");

-- CreateIndex
CREATE INDEX "CustomerFilter_customerId_idx" ON "CustomerFilter"("customerId");

-- CreateIndex
CREATE INDEX "CustomerFilter_organizationId_idx" ON "CustomerFilter"("organizationId");

-- CreateIndex
CREATE INDEX "FilterStageChange_customerFilterId_stageNo_changedAt_idx" ON "FilterStageChange"("customerFilterId", "stageNo", "changedAt");

-- CreateIndex
CREATE INDEX "FilterStageChange_organizationId_idx" ON "FilterStageChange"("organizationId");

-- AddForeignKey
ALTER TABLE "FilterStage" ADD CONSTRAINT "FilterStage_filterModelId_fkey" FOREIGN KEY ("filterModelId") REFERENCES "FilterModel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FilterStage" ADD CONSTRAINT "FilterStage_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerFilter" ADD CONSTRAINT "CustomerFilter_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerFilter" ADD CONSTRAINT "CustomerFilter_filterModelId_fkey" FOREIGN KEY ("filterModelId") REFERENCES "FilterModel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FilterStageChange" ADD CONSTRAINT "FilterStageChange_customerFilterId_fkey" FOREIGN KEY ("customerFilterId") REFERENCES "CustomerFilter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FilterStageChange" ADD CONSTRAINT "FilterStageChange_representativeId_fkey" FOREIGN KEY ("representativeId") REFERENCES "Representative"("id") ON DELETE SET NULL ON UPDATE CASCADE;

