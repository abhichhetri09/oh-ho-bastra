UPDATE store_settings
SET product_shipping_note = replace(
        product_shipping_note,
        'within {days} days of delivery',
        'within 30 days of delivery'
    )
WHERE product_shipping_note LIKE '%within {days} days of delivery%';

UPDATE store_settings
SET product_returns_perk = 'Free 30-day returns'
WHERE product_returns_perk = 'Free {days}-day returns';

UPDATE store_settings
SET announcements = array_replace(
    announcements,
    '{days}-day returns on plain tees',
    '30-day returns on plain tees'
);

ALTER TABLE store_settings
    ALTER COLUMN product_shipping_note SET DEFAULT 'Orders ship in two to four working days. Plain tees can be returned within 30 days of delivery (return postage is yours); custom prints are made for you and can''t be returned unless faulty.',
    ALTER COLUMN product_returns_perk SET DEFAULT 'Free 30-day returns',
    ALTER COLUMN announcements SET DEFAULT ARRAY[
        'Free shipping on orders over €60',
        '30-day returns on plain tees',
        'Custom prints: send your art or a line of type'
    ]::TEXT[],
    DROP COLUMN IF EXISTS return_days;
