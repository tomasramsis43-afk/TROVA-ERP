-- Employee termination date (end-of-service base)
ALTER TABLE "Employee" ADD COLUMN "terminationDate" DATE;

-- Employer social insurance on payroll runs and lines
ALTER TABLE "PayrollRun" ADD COLUMN "totalEmployerSocialInsurance" DECIMAL(18,2) NOT NULL DEFAULT 0;
ALTER TABLE "PayrollLine" ADD COLUMN "employerSocialInsurance" DECIMAL(18,2) NOT NULL DEFAULT 0;
