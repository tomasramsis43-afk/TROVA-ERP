-- Users are never hard-deleted: invoices, journals and audit rows still reference them.
-- A soft-deleted account is deactivated and hidden from the standard list, but its history remains.
ALTER TABLE "User" ADD COLUMN "deletedAt" TIMESTAMP(3);

CREATE INDEX "User_deletedAt_idx" ON "User"("deletedAt");
