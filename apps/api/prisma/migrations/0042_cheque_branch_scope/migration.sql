-- Add branch ownership to cheques. Historical cheques remain NULL and are visible only to system-wide users.
ALTER TABLE "Cheque" ADD COLUMN "branchId" TEXT;
CREATE INDEX "Cheque_branchId_idx" ON "Cheque"("branchId");
ALTER TABLE "Cheque" ADD CONSTRAINT "Cheque_branchId_fkey"
  FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
