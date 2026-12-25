-- What a blank costs to buy, kept apart from the product's selling price.
-- Each time pieces are added, that quantity and the unit cost at that
-- moment are stored, so a later cost change does not rewrite spend.
ALTER TABLE blanks
    ADD COLUMN unit_cost INTEGER CHECK (unit_cost > 0);

CREATE TABLE blank_purchases (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    blank_id   UUID NOT NULL REFERENCES blanks (id) ON DELETE CASCADE,
    quantity   INTEGER NOT NULL CHECK (quantity > 0),
    unit_cost  INTEGER NOT NULL CHECK (unit_cost > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_blank_purchases_blank ON blank_purchases (blank_id);
