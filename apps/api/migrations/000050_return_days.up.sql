-- How many days after delivery a plain tee can be returned. The returns
-- page, product copy and banner fill {days} with this number.
ALTER TABLE store_settings
    ADD COLUMN return_days INTEGER NOT NULL DEFAULT 30
        CHECK (return_days BETWEEN 1 AND 365);

-- Keep the current promises, but write the window as {days} so changing
-- the setting updates them. Customised copy stays as the admin wrote it.
UPDATE store_settings
SET product_shipping_note = replace(
        product_shipping_note,
        'within 30 days of delivery',
        'within {days} days of delivery'
    )
WHERE product_shipping_note = 'Orders ship in two to four working days. Plain tees can be returned within 30 days of delivery (return postage is yours); custom prints are made for you and can''t be returned unless faulty.';

UPDATE store_settings
SET product_returns_perk = 'Free {days}-day returns'
WHERE product_returns_perk = 'Free 30-day returns';

UPDATE store_settings
SET announcements = array_replace(
    announcements,
    '30-day returns on plain tees',
    '{days}-day returns on plain tees'
);

ALTER TABLE store_settings
    ALTER COLUMN product_shipping_note SET DEFAULT 'Orders ship in two to four working days. Plain tees can be returned within {days} days of delivery (return postage is yours); custom prints are made for you and can''t be returned unless faulty.',
    ALTER COLUMN product_returns_perk SET DEFAULT 'Free {days}-day returns',
    ALTER COLUMN announcements SET DEFAULT ARRAY[
        'Free shipping on orders over €60',
        '{days}-day returns on plain tees',
        'Custom prints: send your art or a line of type'
    ]::TEXT[];
