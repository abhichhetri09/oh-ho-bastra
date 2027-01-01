-- Blanks: plain garments printed to order, whose stock their variants share
-- (see migrations/000038_blanks.up.sql).
-- units_received is the pieces ever added; the API calls it received.
-- spent is pieces received times the blank's purchased price when that
-- price is set; otherwise the sum of saved purchases, in cents.

-- name: ListBlanks :many
-- Every blank by name, with how many variants draw on it and how many pieces sold.
SELECT
    b.id, b.name, b.stock, b.units_received AS received,
    b.created_at, b.updated_at, b.garment, b.options, b.price, b.unit_cost,
    CASE
        WHEN b.unit_cost IS NOT NULL THEN (b.units_received::bigint * b.unit_cost)
        ELSE COALESCE((
            SELECT SUM(p.quantity::bigint * p.unit_cost)
            FROM blank_purchases p
            WHERE p.blank_id = b.id
        ), 0)
    END::bigint AS spent,
    (SELECT COUNT(*) FROM product_variants pv WHERE pv.blank_id = b.id)::int AS variant_count,
    -- Pieces still counted as sold: paid orders, minus shortfalls and restocked refunds.
    COALESCE((
        SELECT SUM(
            GREATEST(
                oi.quantity - oi.stock_shortfall - COALESCE(r.restocked, 0),
                0
            )
        )
        FROM order_items oi
        JOIN orders o ON o.id = oi.order_id
        JOIN product_variants pv ON pv.id = oi.variant_id
        LEFT JOIN (
            SELECT ori.order_item_id, SUM(ori.restocked)::int AS restocked
            FROM order_refund_items ori
            JOIN order_refunds rf ON rf.id = ori.refund_id
            WHERE rf.status = 'succeeded'
            GROUP BY ori.order_item_id
        ) r ON r.order_item_id = oi.id
        WHERE pv.blank_id = b.id
          AND o.status IN ('paid', 'shipped', 'delivered', 'partially_refunded')
    ), 0)::int AS sold
FROM blanks b
ORDER BY lower(b.name);

-- name: GetBlank :one
SELECT
    blanks.id, blanks.name, blanks.stock, blanks.units_received AS received,
    blanks.created_at, blanks.updated_at, blanks.garment, blanks.options,
    blanks.price, blanks.unit_cost,
    CASE
        WHEN blanks.unit_cost IS NOT NULL THEN (blanks.units_received::bigint * blanks.unit_cost)
        ELSE COALESCE((
            SELECT SUM(p.quantity::bigint * p.unit_cost)
            FROM blank_purchases p
            WHERE p.blank_id = blanks.id
        ), 0)
    END::bigint AS spent
FROM blanks WHERE blanks.id = $1;

-- name: CreateBlank :one
-- A blank on its own, or one colour and size of a garment (its options set).
INSERT INTO blanks (name, stock, price, unit_cost, garment, options)
VALUES (
    @name, @stock, sqlc.narg(price), sqlc.narg(unit_cost), sqlc.narg(garment),
    COALESCE(sqlc.narg(options)::jsonb, '[]'::jsonb)
)
RETURNING
    id, name, stock, units_received AS received,
    created_at, updated_at, garment, options, price, unit_cost,
    CASE
        WHEN unit_cost IS NOT NULL THEN (units_received::bigint * unit_cost)
        ELSE 0
    END::bigint AS spent;

-- name: UpdateBlank :one
-- The name, the counted stock (an absolute value; the variants on it take
-- the count), the purchase cost, and the garment it belongs to (with its
-- options) or none. A price left out stays as it was.
UPDATE blanks SET
    name = @name,
    -- A higher count is stock added. Sales never write this row's count
    -- through here, so the total stays when an order takes units.
    -- Parentheses: sqlc misreads a bare column after a minus.
    units_received = units_received + GREATEST((@stock) - (stock), 0),
    stock = @stock,
    price = COALESCE(sqlc.narg(price), price),
    unit_cost = COALESCE(sqlc.narg(unit_cost), unit_cost),
    garment = sqlc.narg(garment),
    options = COALESCE(sqlc.narg(options)::jsonb, '[]'::jsonb),
    updated_at = now()
WHERE blanks.id = @id
RETURNING
    blanks.id, blanks.name, blanks.stock, blanks.units_received AS received,
    blanks.created_at, blanks.updated_at, blanks.garment, blanks.options,
    blanks.price, blanks.unit_cost,
    CASE
        WHEN blanks.unit_cost IS NOT NULL THEN (blanks.units_received::bigint * blanks.unit_cost)
        ELSE COALESCE((
            SELECT SUM(p.quantity::bigint * p.unit_cost)
            FROM blank_purchases p
            WHERE p.blank_id = blanks.id
        ), 0)
    END::bigint AS spent;

-- name: AddBlankReceived :exec
-- Stock added by an admin count on a variant. Call this before the count
-- is written, while blanks.stock is still the old value.
UPDATE blanks
SET units_received = units_received + GREATEST((@stock) - (stock), 0)
WHERE id = @id;

-- name: InsertBlankPurchase :exec
INSERT INTO blank_purchases (blank_id, quantity, unit_cost)
VALUES (@blank_id, @quantity, @unit_cost);

-- name: BlankHasPurchases :one
SELECT EXISTS (
    SELECT 1 FROM blank_purchases WHERE blank_id = @blank_id
) AS has_purchases;

-- name: DeleteBlank :execresult
-- Its variants keep the count they had, as their own.
DELETE FROM blanks WHERE id = $1;

-- name: LockBlanksOfVariants :many
-- Locks the blanks a checkout's variants draw on (before the variants, in
-- id order, as an admin count takes them), so two checkouts on one blank
-- can't both take its last unit.
SELECT b.id, b.stock
FROM blanks b
WHERE b.id IN (
    SELECT pv.blank_id FROM product_variants pv
    WHERE pv.id = ANY(@ids::uuid[]) AND pv.blank_id IS NOT NULL
)
ORDER BY b.id
FOR UPDATE;

-- name: UpsertGarmentBlank :one
-- One colour and size of a garment. A blank of that name already (made by
-- hand) joins the garment and keeps its counted stock. clock_timestamp()
-- keeps the order they were made in within one transaction.
INSERT INTO blanks (name, stock, garment, options, unit_cost, created_at)
VALUES (@name, @stock, @garment, @options, @unit_cost, clock_timestamp())
ON CONFLICT (lower(name)) DO UPDATE SET
    garment = EXCLUDED.garment,
    options = EXCLUDED.options,
    unit_cost = COALESCE(EXCLUDED.unit_cost, blanks.unit_cost),
    updated_at = now()
RETURNING
    blanks.id, blanks.name, blanks.stock, blanks.units_received AS received,
    blanks.created_at, blanks.updated_at, blanks.garment, blanks.options,
    blanks.price, blanks.unit_cost,
    CASE
        WHEN blanks.unit_cost IS NOT NULL THEN (blanks.units_received::bigint * blanks.unit_cost)
        ELSE COALESCE((
            SELECT SUM(p.quantity::bigint * p.unit_cost)
            FROM blank_purchases p
            WHERE p.blank_id = blanks.id
        ), 0)
    END::bigint AS spent;

-- name: ListGarmentBlanks :many
-- A garment's blanks, in the order they were made.
SELECT
    blanks.id, blanks.name, blanks.stock, blanks.units_received AS received,
    blanks.created_at, blanks.updated_at, blanks.garment, blanks.options,
    blanks.price, blanks.unit_cost,
    CASE
        WHEN blanks.unit_cost IS NOT NULL THEN (blanks.units_received::bigint * blanks.unit_cost)
        ELSE COALESCE((
            SELECT SUM(p.quantity::bigint * p.unit_cost)
            FROM blank_purchases p
            WHERE p.blank_id = blanks.id
        ), 0)
    END::bigint AS spent
FROM blanks
WHERE lower(blanks.garment) = lower(@garment)
ORDER BY created_at, lower(name);

-- name: ListGarments :many
-- The garments, with how many blanks each has and its size chart.
SELECT min(b.garment)::text AS garment,
       COUNT(*)::int AS blank_count,
       g.size_guide_url
FROM blanks b
LEFT JOIN garments g ON lower(g.name) = lower(b.garment)
WHERE b.garment IS NOT NULL
GROUP BY lower(b.garment), g.size_guide_url
ORDER BY lower(min(b.garment));

-- name: EnsureGarment :exec
-- A garment row, so a size chart can be saved before or after its blanks.
INSERT INTO garments (name)
SELECT @name
WHERE NOT EXISTS (
    SELECT 1 FROM garments WHERE lower(name) = lower(@name)
);

-- name: SetGarmentSizeGuide :one
UPDATE garments
SET size_guide_url = sqlc.narg(size_guide_url),
    updated_at = now()
WHERE lower(name) = lower(@garment)
RETURNING name, size_guide_url;

-- name: GarmentExists :one
SELECT EXISTS (
    SELECT 1 FROM blanks WHERE lower(garment) = lower(@garment)
)::bool AS present;
