-- A posted journal entry must balance (sum of debits = sum of credits), enforced by the database itself.
-- The application already validates this (validateJournal); this guard covers any code path that writes the tables
-- directly (scripts, future modules, manual SQL). Deferred to commit so lines may be inserted one by one inside a
-- transaction. It only fires on new writes to lines and on status changes, never on unrelated updates, so existing
-- historical data and column backfills (for example branchId) are unaffected.
CREATE OR REPLACE FUNCTION erp_check_entry_balanced() RETURNS trigger AS $$
DECLARE
  eid text;
  est text;
  d numeric;
  c numeric;
BEGIN
  IF TG_TABLE_NAME = 'JournalEntry' THEN
    eid := NEW."id";
  ELSIF TG_OP = 'DELETE' THEN
    eid := OLD."entryId";
  ELSE
    eid := NEW."entryId";
  END IF;
  SELECT "status"::text INTO est FROM "JournalEntry" WHERE "id" = eid;
  IF est IS DISTINCT FROM 'POSTED' THEN
    RETURN NULL;
  END IF;
  SELECT COALESCE(SUM("debit"), 0), COALESCE(SUM("credit"), 0) INTO d, c FROM "JournalLine" WHERE "entryId" = eid;
  IF d <> c THEN
    RAISE EXCEPTION 'Journal entry % is unbalanced: debit % <> credit %', eid, d, c USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_line_balanced ON "JournalLine";
CREATE CONSTRAINT TRIGGER trg_line_balanced
  AFTER INSERT OR UPDATE OR DELETE ON "JournalLine"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION erp_check_entry_balanced();

DROP TRIGGER IF EXISTS trg_entry_balanced ON "JournalEntry";
CREATE CONSTRAINT TRIGGER trg_entry_balanced
  AFTER INSERT OR UPDATE OF "status" ON "JournalEntry"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION erp_check_entry_balanced();
