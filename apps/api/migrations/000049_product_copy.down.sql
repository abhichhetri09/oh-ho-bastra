ALTER TABLE store_settings
    DROP COLUMN IF EXISTS product_shipping_note,
    DROP COLUMN IF EXISTS product_returns_perk,
    DROP COLUMN IF EXISTS product_checkout_perk;
