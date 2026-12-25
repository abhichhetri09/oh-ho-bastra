-- The blank cost of a sold line, frozen when the order is placed, so a
-- later purchase-price change does not rewrite profit.
ALTER TABLE order_items
    ADD COLUMN blank_unit_cost INTEGER CHECK (blank_unit_cost > 0);

UPDATE order_items oi
SET blank_unit_cost = b.unit_cost
FROM product_variants pv
JOIN blanks b ON b.id = pv.blank_id
WHERE oi.variant_id = pv.id
  AND b.unit_cost IS NOT NULL;
