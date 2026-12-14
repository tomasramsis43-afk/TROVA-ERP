-- Ensure the append-only and posted-entry guards exist in every database,
-- not only in databases that were seeded. Statements mirror prisma/sql/*.sql
-- and are idempotent so this migration can be retried safely.

-- Audit log is append-only.
CREATE OR REPLACE FUNCTION erp_block_audit_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'AuditLog is append-only';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_no_update ON "AuditLog";
CREATE TRIGGER trg_audit_no_update
  BEFORE UPDATE OR DELETE ON "AuditLog"
  FOR EACH ROW EXECUTE FUNCTION erp_block_audit_mutation();

-- Posted journal entries cannot be modified or deleted; corrections use reversals.
CREATE OR REPLACE FUNCTION erp_block_posted_entry_mutation() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' AND OLD."status" = 'POSTED' THEN
    RAISE EXCEPTION 'Posted journal entries cannot be deleted; create a reversing entry';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD."status" = 'POSTED' THEN
    RAISE EXCEPTION 'Posted journal entries cannot be modified; create a reversing entry';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_entry_posted_immutable ON "JournalEntry";
CREATE TRIGGER trg_entry_posted_immutable
  BEFORE UPDATE OR DELETE ON "JournalEntry"
  FOR EACH ROW EXECUTE FUNCTION erp_block_posted_entry_mutation();

CREATE OR REPLACE FUNCTION erp_block_posted_line_mutation() RETURNS trigger AS $$
DECLARE
  entry_status text;
BEGIN
  SELECT "status"::text INTO entry_status FROM "JournalEntry"
    WHERE "id" = COALESCE(OLD."entryId", NEW."entryId");
  IF entry_status = 'POSTED' THEN
    RAISE EXCEPTION 'Lines of a posted journal entry are immutable';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_line_posted_immutable ON "JournalLine";
CREATE TRIGGER trg_line_posted_immutable
  BEFORE UPDATE OR DELETE ON "JournalLine"
  FOR EACH ROW EXECUTE FUNCTION erp_block_posted_line_mutation();

-- Unit conversion factors must be positive.
ALTER TABLE "ProductUnit" DROP CONSTRAINT IF EXISTS chk_unit_factor_positive;
ALTER TABLE "ProductUnit" ADD CONSTRAINT chk_unit_factor_positive CHECK ("factor" > 0);

-- Stock movement ledger is append-only.
CREATE OR REPLACE FUNCTION erp_block_movement_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'StockMovement is append-only';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_movement_append_only ON "StockMovement";
CREATE TRIGGER trg_movement_append_only
  BEFORE UPDATE OR DELETE ON "StockMovement"
  FOR EACH ROW EXECUTE FUNCTION erp_block_movement_mutation();
