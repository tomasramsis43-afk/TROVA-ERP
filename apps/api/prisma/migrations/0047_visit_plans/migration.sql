-- Visit plans: the office prepares a dated list of customers for one representative and sends it to their phone.

-- CreateEnum
CREATE TYPE "VisitPlanStatus" AS ENUM ('DRAFT', 'SENT', 'CANCELLED');

-- CreateEnum
CREATE TYPE "VisitPurpose" AS ENUM ('MAINTENANCE', 'INSTALLATION', 'COLLECTION', 'SALE', 'COMPLAINT', 'FOLLOW_UP');

-- CreateTable
CREATE TABLE "VisitPlan" (
    "id" TEXT NOT NULL,
    "planDate" DATE NOT NULL,
    "representativeId" TEXT NOT NULL,
    "status" "VisitPlanStatus" NOT NULL DEFAULT 'DRAFT',
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3),
    "sentById" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "organizationId" TEXT DEFAULT default_org_id(),

    CONSTRAINT "VisitPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VisitPlanItem" (
    "id" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "purpose" "VisitPurpose" NOT NULL DEFAULT 'MAINTENANCE',
    "timeWindow" TEXT,
    "note" TEXT,
    "organizationId" TEXT DEFAULT default_org_id(),

    CONSTRAINT "VisitPlanItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "VisitPlan_planDate_status_idx" ON "VisitPlan"("planDate", "status");

-- CreateIndex
CREATE INDEX "VisitPlan_organizationId_idx" ON "VisitPlan"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "VisitPlan_representativeId_planDate_key" ON "VisitPlan"("representativeId", "planDate");

-- CreateIndex
CREATE INDEX "VisitPlanItem_customerId_idx" ON "VisitPlanItem"("customerId");

-- CreateIndex
CREATE INDEX "VisitPlanItem_organizationId_idx" ON "VisitPlanItem"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "VisitPlanItem_planId_customerId_key" ON "VisitPlanItem"("planId", "customerId");

-- AddForeignKey
ALTER TABLE "VisitPlan" ADD CONSTRAINT "VisitPlan_representativeId_fkey" FOREIGN KEY ("representativeId") REFERENCES "Representative"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VisitPlanItem" ADD CONSTRAINT "VisitPlanItem_planId_fkey" FOREIGN KEY ("planId") REFERENCES "VisitPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VisitPlanItem" ADD CONSTRAINT "VisitPlanItem_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

