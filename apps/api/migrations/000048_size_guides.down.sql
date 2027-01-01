DROP TABLE IF EXISTS garments;

ALTER TABLE store_settings
    DROP COLUMN IF EXISTS size_guide_url;
