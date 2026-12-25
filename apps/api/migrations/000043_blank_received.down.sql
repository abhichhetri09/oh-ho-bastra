DROP TRIGGER IF EXISTS trg_blank_received_on_insert ON blanks;
DROP FUNCTION IF EXISTS blank_received_on_insert();
ALTER TABLE blanks DROP COLUMN IF EXISTS units_received;
ALTER TABLE blanks DROP COLUMN IF EXISTS received;
