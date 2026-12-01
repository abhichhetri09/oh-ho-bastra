-- Every blank is in a garment: a blank made on its own is the only one in
-- a garment named after it (see routes/admin-blanks.ts).
UPDATE blanks SET garment = left(name, 60) WHERE garment IS NULL;
