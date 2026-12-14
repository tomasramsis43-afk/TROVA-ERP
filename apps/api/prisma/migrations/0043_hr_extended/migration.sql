-- Extended HR: departments, shifts, fingerprint punches, recruitment, performance, promotions, documents.

CREATE TABLE "Department" (
  "id" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "nameAr" TEXT NOT NULL,
  "nameEn" TEXT,
  "parentId" TEXT,
  "managerId" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "organizationId" TEXT DEFAULT default_org_id(),
  CONSTRAINT "Department_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Department_organizationId_code_key" ON "Department"("organizationId", "code");
CREATE INDEX "Department_organizationId_idx" ON "Department"("organizationId");
ALTER TABLE "Department" ADD CONSTRAINT "Department_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "Shift" (
  "id" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "nameAr" TEXT NOT NULL,
  "nameEn" TEXT,
  "startTime" TEXT NOT NULL,
  "endTime" TEXT NOT NULL,
  "graceMinutes" INTEGER NOT NULL DEFAULT 15,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "organizationId" TEXT DEFAULT default_org_id(),
  CONSTRAINT "Shift_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Shift_organizationId_code_key" ON "Shift"("organizationId", "code");
CREATE INDEX "Shift_organizationId_idx" ON "Shift"("organizationId");

ALTER TABLE "Employee" ADD COLUMN "departmentId" TEXT;
ALTER TABLE "Employee" ADD COLUMN "shiftId" TEXT;
CREATE INDEX "Employee_departmentId_idx" ON "Employee"("departmentId");
CREATE INDEX "Employee_shiftId_idx" ON "Employee"("shiftId");
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "Shift"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "PunchLog" (
  "id" TEXT NOT NULL,
  "employeeCode" TEXT NOT NULL,
  "employeeId" TEXT,
  "punchedAt" TIMESTAMP(3) NOT NULL,
  "source" TEXT NOT NULL DEFAULT 'IMPORT',
  "deviceName" TEXT,
  "batchId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "organizationId" TEXT DEFAULT default_org_id(),
  CONSTRAINT "PunchLog_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PunchLog_organizationId_employeeCode_punchedAt_key" ON "PunchLog"("organizationId", "employeeCode", "punchedAt");
CREATE INDEX "PunchLog_punchedAt_idx" ON "PunchLog"("punchedAt");
CREATE INDEX "PunchLog_employeeId_punchedAt_idx" ON "PunchLog"("employeeId", "punchedAt");
CREATE INDEX "PunchLog_organizationId_idx" ON "PunchLog"("organizationId");
ALTER TABLE "PunchLog" ADD CONSTRAINT "PunchLog_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "JobVacancy" (
  "id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "departmentId" TEXT,
  "openings" INTEGER NOT NULL DEFAULT 1,
  "status" TEXT NOT NULL DEFAULT 'OPEN',
  "description" TEXT,
  "openedAt" DATE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "closedAt" DATE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "organizationId" TEXT DEFAULT default_org_id(),
  CONSTRAINT "JobVacancy_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "JobVacancy_departmentId_idx" ON "JobVacancy"("departmentId");
CREATE INDEX "JobVacancy_organizationId_idx" ON "JobVacancy"("organizationId");
ALTER TABLE "JobVacancy" ADD CONSTRAINT "JobVacancy_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "Applicant" (
  "id" TEXT NOT NULL,
  "vacancyId" TEXT NOT NULL,
  "nameAr" TEXT NOT NULL,
  "phone" TEXT,
  "email" TEXT,
  "status" TEXT NOT NULL DEFAULT 'NEW',
  "notes" TEXT,
  "appliedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "organizationId" TEXT DEFAULT default_org_id(),
  CONSTRAINT "Applicant_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Applicant_vacancyId_status_idx" ON "Applicant"("vacancyId", "status");
CREATE INDEX "Applicant_organizationId_idx" ON "Applicant"("organizationId");
ALTER TABLE "Applicant" ADD CONSTRAINT "Applicant_vacancyId_fkey" FOREIGN KEY ("vacancyId") REFERENCES "JobVacancy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "PerformanceReview" (
  "id" TEXT NOT NULL,
  "employeeId" TEXT NOT NULL,
  "period" TEXT NOT NULL,
  "score" INTEGER NOT NULL,
  "strengths" TEXT,
  "improvements" TEXT,
  "reviewerId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "organizationId" TEXT DEFAULT default_org_id(),
  CONSTRAINT "PerformanceReview_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PerformanceReview_score_check" CHECK ("score" BETWEEN 0 AND 100)
);
CREATE UNIQUE INDEX "PerformanceReview_organizationId_employeeId_period_key" ON "PerformanceReview"("organizationId", "employeeId", "period");
CREATE INDEX "PerformanceReview_employeeId_idx" ON "PerformanceReview"("employeeId");
CREATE INDEX "PerformanceReview_organizationId_idx" ON "PerformanceReview"("organizationId");
ALTER TABLE "PerformanceReview" ADD CONSTRAINT "PerformanceReview_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "Promotion" (
  "id" TEXT NOT NULL,
  "employeeId" TEXT NOT NULL,
  "fromTitle" TEXT,
  "toTitle" TEXT NOT NULL,
  "oldSalary" DECIMAL(18,2) NOT NULL,
  "newSalary" DECIMAL(18,2) NOT NULL,
  "effectiveDate" DATE NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "reason" TEXT,
  "decidedById" TEXT,
  "decidedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "organizationId" TEXT DEFAULT default_org_id(),
  CONSTRAINT "Promotion_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Promotion_employeeId_idx" ON "Promotion"("employeeId");
CREATE INDEX "Promotion_organizationId_idx" ON "Promotion"("organizationId");
ALTER TABLE "Promotion" ADD CONSTRAINT "Promotion_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "EmployeeDocument" (
  "id" TEXT NOT NULL,
  "employeeId" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "number" TEXT,
  "issueDate" DATE,
  "expiryDate" DATE,
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "organizationId" TEXT DEFAULT default_org_id(),
  CONSTRAINT "EmployeeDocument_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "EmployeeDocument_employeeId_idx" ON "EmployeeDocument"("employeeId");
CREATE INDEX "EmployeeDocument_expiryDate_idx" ON "EmployeeDocument"("expiryDate");
CREATE INDEX "EmployeeDocument_organizationId_idx" ON "EmployeeDocument"("organizationId");
ALTER TABLE "EmployeeDocument" ADD CONSTRAINT "EmployeeDocument_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
