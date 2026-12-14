-- Split from the warehouse migration: PostgreSQL cannot use a newly added enum value
-- (e.g. as a column DEFAULT) in the same transaction that adds it, so the values
-- are committed here first and used in 0029_warehouse_extensions.

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "TransferStatus" ADD VALUE 'DRAFT';
ALTER TYPE "TransferStatus" ADD VALUE 'PENDING_APPROVAL';
ALTER TYPE "TransferStatus" ADD VALUE 'APPROVED';
ALTER TYPE "TransferStatus" ADD VALUE 'PREPARING';
ALTER TYPE "TransferStatus" ADD VALUE 'IN_TRANSIT';
ALTER TYPE "TransferStatus" ADD VALUE 'PARTIALLY_RECEIVED';
ALTER TYPE "TransferStatus" ADD VALUE 'REJECTED';
ALTER TYPE "TransferStatus" ADD VALUE 'CANCELLED';
