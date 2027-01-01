-- Size guides: a store-wide chart, and an optional chart on each garment.
-- NULL on the store means the built-in oversized T-shirt chart. A garment
-- with no chart of its own uses the store chart.

ALTER TABLE store_settings
    ADD COLUMN size_guide_url TEXT CHECK (size_guide_url IS NULL OR length(size_guide_url) <= 500);

CREATE TABLE garments (
    name TEXT PRIMARY KEY CHECK (char_length(name) BETWEEN 1 AND 60),
    size_guide_url TEXT CHECK (size_guide_url IS NULL OR length(size_guide_url) <= 500),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX garments_name_key ON garments (lower(name));

INSERT INTO garments (name)
SELECT min(garment)
FROM blanks
WHERE garment IS NOT NULL
GROUP BY lower(garment);
