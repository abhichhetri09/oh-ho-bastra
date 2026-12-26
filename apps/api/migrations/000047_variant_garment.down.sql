-- Drop the garment option added for blank-linked variants, then rebuild
-- each combination key from the options that remain. This fails if two
-- variants on one product would then share a colour and size.

DELETE FROM variant_option_values vov
USING product_option_values pov, product_options po
WHERE vov.option_value_id = pov.id
  AND pov.option_id = po.id
  AND po.name = 'Garment';

DELETE FROM product_option_values pov
USING product_options po
WHERE pov.option_id = po.id
  AND po.name = 'Garment';

DELETE FROM product_options
WHERE name = 'Garment';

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
