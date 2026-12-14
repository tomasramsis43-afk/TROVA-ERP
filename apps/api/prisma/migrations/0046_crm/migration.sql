-- Customer service & CRM: tickets, sales leads and follow-up activities.

CREATE TYPE "CrmTicketType" AS ENUM ('COMPLAINT', 'INQUIRY', 'SERVICE_REQUEST', 'DELIVERY', 'PRODUCT_QUALITY', 'BILLING');
CREATE TYPE "CrmPriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'URGENT');
CREATE TYPE "CrmTicketStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'WAITING', 'RESOLVED', 'CLOSED');
CREATE TYPE "CrmLeadSource" AS ENUM ('REPRESENTATIVE', 'PHONE', 'WHATSAPP', 'WEBSITE', 'REFERRAL', 'OTHER');
CREATE TYPE "CrmLeadStage" AS ENUM ('NEW', 'CONTACTED', 'QUALIFIED', 'PROPOSAL', 'WON', 'LOST');
CREATE TYPE "CrmActivityType" AS ENUM ('CALL', 'WHATSAPP', 'VISIT', 'MEETING', 'TASK', 'NOTE');

CREATE TABLE "CrmTicket" (
  "id" TEXT NOT NULL,
  "number" SERIAL NOT NULL,
  "customerId" TEXT NOT NULL,
  "subject" TEXT NOT NULL,
  "description" TEXT,
  "type" "CrmTicketType" NOT NULL,
  "priority" "CrmPriority" NOT NULL DEFAULT 'MEDIUM',
  "status" "CrmTicketStatus" NOT NULL DEFAULT 'OPEN',
  "assignedToId" TEXT,
  "dueAt" TIMESTAMP(3) NOT NULL,
  "resolvedAt" TIMESTAMP(3),
  "resolution" TEXT,
  "rating" INTEGER,
  "createdById" TEXT NOT NULL,
  "branchId" TEXT,
  "organizationId" TEXT DEFAULT default_org_id(),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CrmTicket_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CrmLead" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "contactName" TEXT,
  "phone" TEXT,
  "source" "CrmLeadSource" NOT NULL DEFAULT 'OTHER',
  "stage" "CrmLeadStage" NOT NULL DEFAULT 'NEW',
  "expectedValue" DECIMAL(18,2) NOT NULL DEFAULT 0,
  "notes" TEXT,
  "lostReason" TEXT,
  "customerId" TEXT,
  "assignedToId" TEXT,
  "createdById" TEXT NOT NULL,
  "branchId" TEXT,
  "organizationId" TEXT DEFAULT default_org_id(),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CrmLead_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CrmActivity" (
  "id" TEXT NOT NULL,
  "type" "CrmActivityType" NOT NULL,
  "subject" TEXT NOT NULL,
  "notes" TEXT,
  "dueAt" TIMESTAMP(3) NOT NULL,
  "doneAt" TIMESTAMP(3),
  "outcome" TEXT,
  "customerId" TEXT,
  "leadId" TEXT,
  "ticketId" TEXT,
  "assignedToId" TEXT,
  "createdById" TEXT NOT NULL,
  "branchId" TEXT,
  "organizationId" TEXT DEFAULT default_org_id(),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CrmActivity_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CrmTicket_number_key" ON "CrmTicket"("number");
CREATE INDEX "CrmTicket_customerId_idx" ON "CrmTicket"("customerId");
CREATE INDEX "CrmTicket_status_dueAt_idx" ON "CrmTicket"("status", "dueAt");
CREATE INDEX "CrmTicket_branchId_idx" ON "CrmTicket"("branchId");
CREATE INDEX "CrmTicket_organizationId_idx" ON "CrmTicket"("organizationId");
CREATE INDEX "CrmLead_stage_idx" ON "CrmLead"("stage");
CREATE INDEX "CrmLead_customerId_idx" ON "CrmLead"("customerId");
CREATE INDEX "CrmLead_branchId_idx" ON "CrmLead"("branchId");
CREATE INDEX "CrmLead_organizationId_idx" ON "CrmLead"("organizationId");
CREATE INDEX "CrmActivity_doneAt_dueAt_idx" ON "CrmActivity"("doneAt", "dueAt");
CREATE INDEX "CrmActivity_customerId_idx" ON "CrmActivity"("customerId");
CREATE INDEX "CrmActivity_leadId_idx" ON "CrmActivity"("leadId");
CREATE INDEX "CrmActivity_ticketId_idx" ON "CrmActivity"("ticketId");
CREATE INDEX "CrmActivity_branchId_idx" ON "CrmActivity"("branchId");
CREATE INDEX "CrmActivity_organizationId_idx" ON "CrmActivity"("organizationId");

ALTER TABLE "CrmTicket" ADD CONSTRAINT "CrmTicket_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CrmLead" ADD CONSTRAINT "CrmLead_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CrmActivity" ADD CONSTRAINT "CrmActivity_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CrmActivity" ADD CONSTRAINT "CrmActivity_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "CrmLead"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CrmActivity" ADD CONSTRAINT "CrmActivity_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "CrmTicket"("id") ON DELETE CASCADE ON UPDATE CASCADE;
