-- Product-page shipping and returns copy. The first sentence of the
-- Shipping & returns accordion still comes from the delivery price.

ALTER TABLE store_settings
    ADD COLUMN product_shipping_note TEXT NOT NULL DEFAULT 'Orders ship in two to four working days. Plain tees can be returned within 30 days of delivery (return postage is yours); custom prints are made for you and can''t be returned unless faulty.'
        CHECK (char_length(product_shipping_note) BETWEEN 1 AND 1000),
    ADD COLUMN product_returns_perk TEXT NOT NULL DEFAULT 'Free 30-day returns'
        CHECK (char_length(product_returns_perk) BETWEEN 1 AND 80),
    ADD COLUMN product_checkout_perk TEXT NOT NULL DEFAULT 'Secure checkout with Stripe'
        CHECK (char_length(product_checkout_perk) BETWEEN 1 AND 80);
