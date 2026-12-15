-- Installment contracts (device sale and maintenance), their installments, payments, maintenance visits and early terminations (ADR 0002).

-- CreateEnum
CREATE TYPE "ContractKind" AS ENUM ('DEVICE_SALE', 'MAINTENANCE');

-- CreateEnum
CREATE TYPE "ContractStatus" AS ENUM ('ACTIVE', 'COMPLETED', 'CANCELLED', 'DEFAULTED');

-- CreateEnum
CREATE TYPE "ContractOrigin" AS ENUM ('COMPANY', 'TECHNICIAN');

-- CreateEnum
CREATE TYPE "InstallmentStatus" AS ENUM ('PENDING', 'PARTIAL', 'PAID', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ContractVisitStatus" AS ENUM ('PLANNED', 'DONE', 'CANCELLED');

-- CreateTable
CREATE TABLE "Contract" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "kind" "ContractKind" NOT NULL,
    "status" "ContractStatus" NOT NULL DEFAULT 'ACTIVE',
    "customerId" TEXT NOT NULL,
    "origin" "ContractOrigin" NOT NULL,
    "originRepresentativeId" TEXT,
    "contractDate" DATE NOT NULL,
    "totalValue" DECIMAL(18,2) NOT NULL,
    "downPayment" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "financedAmount" DECIMAL(18,2) NOT NULL,
    "months" INTEGER NOT NULL,
    "firstDueDate" DATE NOT NULL,
    "customerFilterId" TEXT,
    "commissionRate" DECIMAL(5,2),
    "commissionAmount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "salesInvoiceId" TEXT,
    "deferralEntryId" TEXT,
    "downPaymentVoucherId" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "organizationId" TEXT DEFAULT default_org_id(),

    CONSTRAINT "Contract_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContractInstallment" (
    "id" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "dueDate" DATE NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "paidAmount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "status" "InstallmentStatus" NOT NULL DEFAULT 'PENDING',
    "isAdjusted" BOOLEAN NOT NULL DEFAULT false,
    "organizationId" TEXT DEFAULT default_org_id(),

    CONSTRAINT "ContractInstallment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContractInstallmentPayment" (
    "id" TEXT NOT NULL,
    "installmentId" TEXT NOT NULL,
    "voucherId" TEXT NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "organizationId" TEXT DEFAULT default_org_id(),

    CONSTRAINT "ContractInstallmentPayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContractVisit" (
    "id" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "plannedDate" DATE NOT NULL,
    "customerFilterId" TEXT,
    "stageNos" INTEGER[],
    "allocatedValue" DECIMAL(18,2) NOT NULL,
    "status" "ContractVisitStatus" NOT NULL DEFAULT 'PLANNED',
    "doneAt" DATE,
    "representativeId" TEXT,
    "revenueEntryId" TEXT,
    "organizationId" TEXT DEFAULT default_org_id(),

    CONSTRAINT "ContractVisit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContractTermination" (
    "id" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "terminationDate" DATE NOT NULL,
    "refundPolicy" TEXT NOT NULL,
    "paidAmount" DECIMAL(18,2) NOT NULL,
    "deduction" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "refundAmount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "refundVoucherId" TEXT,
    "deviceReturned" BOOLEAN NOT NULL DEFAULT false,
    "returnInvoiceId" TEXT,
    "unpaidPolicy" TEXT NOT NULL,
    "unpaidAmount" DECIMAL(18,2) NOT NULL,
    "cancelledAmount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "writtenOffAmount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "commissionPolicy" TEXT NOT NULL,
    "commissionReversed" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "journalEntryId" TEXT,
    "reason" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "organizationId" TEXT DEFAULT default_org_id(),

    CONSTRAINT "ContractTermination_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Contract_number_key" ON "Contract"("number");

-- CreateIndex
CREATE UNIQUE INDEX "Contract_salesInvoiceId_key" ON "Contract"("salesInvoiceId");

-- CreateIndex
CREATE UNIQUE INDEX "Contract_deferralEntryId_key" ON "Contract"("deferralEntryId");

-- CreateIndex
CREATE UNIQUE INDEX "Contract_downPaymentVoucherId_key" ON "Contract"("downPaymentVoucherId");

-- CreateIndex
CREATE UNIQUE INDEX "Contract_idempotencyKey_key" ON "Contract"("idempotencyKey");

-- CreateIndex
CREATE INDEX "Contract_customerId_status_idx" ON "Contract"("customerId", "status");

-- CreateIndex
CREATE INDEX "Contract_originRepresentativeId_idx" ON "Contract"("originRepresentativeId");

-- CreateIndex
CREATE INDEX "Contract_status_firstDueDate_idx" ON "Contract"("status", "firstDueDate");

-- CreateIndex
CREATE INDEX "Contract_organizationId_idx" ON "Contract"("organizationId");

-- CreateIndex
CREATE INDEX "ContractInstallment_dueDate_status_idx" ON "ContractInstallment"("dueDate", "status");

-- CreateIndex
CREATE INDEX "ContractInstallment_organizationId_idx" ON "ContractInstallment"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "ContractInstallment_contractId_sequence_key" ON "ContractInstallment"("contractId", "sequence");

-- CreateIndex
CREATE INDEX "ContractInstallmentPayment_voucherId_idx" ON "ContractInstallmentPayment"("voucherId");

-- CreateIndex
CREATE INDEX "ContractInstallmentPayment_organizationId_idx" ON "ContractInstallmentPayment"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "ContractInstallmentPayment_installmentId_voucherId_key" ON "ContractInstallmentPayment"("installmentId", "voucherId");

-- CreateIndex
CREATE UNIQUE INDEX "ContractVisit_revenueEntryId_key" ON "ContractVisit"("revenueEntryId");

-- CreateIndex
CREATE INDEX "ContractVisit_plannedDate_status_idx" ON "ContractVisit"("plannedDate", "status");

-- CreateIndex
CREATE INDEX "ContractVisit_organizationId_idx" ON "ContractVisit"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "ContractVisit_contractId_sequence_key" ON "ContractVisit"("contractId", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "ContractTermination_contractId_key" ON "ContractTermination"("contractId");

-- CreateIndex
CREATE INDEX "ContractTermination_organizationId_idx" ON "ContractTermination"("organizationId");

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_originRepresentativeId_fkey" FOREIGN KEY ("originRepresentativeId") REFERENCES "Representative"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_customerFilterId_fkey" FOREIGN KEY ("customerFilterId") REFERENCES "CustomerFilter"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContractInstallment" ADD CONSTRAINT "ContractInstallment_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContractInstallmentPayment" ADD CONSTRAINT "ContractInstallmentPayment_installmentId_fkey" FOREIGN KEY ("installmentId") REFERENCES "ContractInstallment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContractVisit" ADD CONSTRAINT "ContractVisit_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContractVisit" ADD CONSTRAINT "ContractVisit_customerFilterId_fkey" FOREIGN KEY ("customerFilterId") REFERENCES "CustomerFilter"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContractTermination" ADD CONSTRAINT "ContractTermination_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

