-- A product can hold the same colour and size from more than one garment.
-- Each blank-linked variant gets its garment as an option, so the shop can
-- tell a tee and a hoodie of that colour and size apart, and the
-- combination key stays unique per product.

INSERT INTO product_options (product_id, name, type)
SELECT DISTINCT pv.product_id, 'Garment', 'text'
FROM product_variants pv
JOIN blanks b ON b.id = pv.blank_id
WHERE b.garment IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM product_options po
    WHERE po.product_id = pv.product_id
      AND po.name = 'Garment'
  );

INSERT INTO product_option_values (option_id, value)
SELECT DISTINCT po.id, b.garment
FROM product_variants pv
JOIN blanks b ON b.id = pv.blank_id
JOIN product_options po
  ON po.product_id = pv.product_id
 AND po.name = 'Garment'
WHERE b.garment IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM product_option_values pov
    WHERE pov.option_id = po.id
      AND pov.value = b.garment
  );

INSERT INTO variant_option_values (variant_id, option_value_id)
SELECT pv.id, pov.id
FROM product_variants pv
JOIN blanks b ON b.id = pv.blank_id
JOIN product_options po
  ON po.product_id = pv.product_id
 AND po.name = 'Garment'
JOIN product_option_values pov
  ON pov.option_id = po.id
 AND pov.value = b.garment
WHERE b.garment IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM variant_option_values vov
    JOIN product_option_values existing ON existing.id = vov.option_value_id
    WHERE vov.variant_id = pv.id
      AND existing.option_id = po.id
  );

UPDATE product_variants pv
SET option_combination_key = COALESCE((
    SELECT string_agg(
        po.name || '=' || pov.value,
        '|'
        ORDER BY (po.name || '=' || pov.value) COLLATE "C"
    )
    FROM variant_option_values vov
    JOIN product_option_values pov ON pov.id = vov.option_value_id
    JOIN product_options po ON po.id = pov.option_id
    WHERE vov.variant_id = pv.id
), '');
