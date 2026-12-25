-- name: LockVariants :many
-- Locks the variants an order takes stock from, in id order so two
-- checkouts sharing variants can't deadlock. available is whether each is
-- still on sale.
SELECT
    pv.id,
    pv.stock,
    pv.blank_id,
    EXISTS (SELECT 1 FROM storefront_variants sv WHERE sv.id = pv.id) AS available
FROM product_variants pv
WHERE pv.id = ANY(@ids::uuid[])
ORDER BY pv.id
FOR UPDATE OF pv;

-- name: TakeStock :exec
-- Reserves stock for an order; the caller checked it under LockVariants.
UPDATE product_variants pv
SET stock = pv.stock - x.quantity
-- two unnests in one select list pair up element by element
FROM (SELECT unnest(@ids::uuid[]) AS id, unnest(@quantities::int[]) AS quantity) AS x
WHERE pv.id = x.id;

-- name: RetakeStock :many
-- Takes stock again for an order paid after it was released (stock can't
-- go below 0, so a shortfall means oversold units; returns the variants
-- that came up short, and by how much).
WITH want AS (
    SELECT oi.variant_id, oi.quantity
    FROM order_items oi
    WHERE oi.order_id = @order_id AND oi.variant_id IS NOT NULL
),
taken AS (
    -- the self-join reads the stock as it was before this update
    UPDATE product_variants pv
    SET stock = GREATEST(pv.stock - w.quantity, 0)
    FROM want w, product_variants before
    WHERE pv.id = w.variant_id AND before.id = pv.id
    RETURNING pv.id, GREATEST(w.quantity - before.stock, 0)::int AS shortfall
)
SELECT id, shortfall FROM taken WHERE shortfall > 0;

-- name: SetItemShortfall :exec
UPDATE order_items SET stock_shortfall = @shortfall
WHERE order_id = @order_id AND variant_id = @variant_id;

-- name: RestoreStock :exec
-- Returns an order's stock: the units it took, so not those it was short
-- of (variants deleted since are skipped).
UPDATE product_variants pv
SET stock = pv.stock + oi.quantity - oi.stock_shortfall
FROM order_items oi
WHERE oi.order_id = $1 AND pv.id = oi.variant_id;

-- name: CreateOrder :one
INSERT INTO orders (
    user_id, subtotal, discount, coupon_code, shipping, total, currency,
    email, shipping_address, expires_at, credit
)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
RETURNING *;

-- name: CreateOrderItem :exec
INSERT INTO order_items (
    order_id, variant_id, product_id, product_name, product_slug, sku,
    options, image, unit_price, quantity, line_total, blank_unit_cost
)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12);

-- name: VariantBlankCosts :many
-- The purchase cost of the blank each variant is printed on, if it has one.
SELECT pv.id, b.unit_cost
FROM product_variants pv
LEFT JOIN blanks b ON b.id = pv.blank_id
WHERE pv.id = ANY(@ids::uuid[]);

-- name: SetOrderSession :exec
UPDATE orders SET stripe_session_id = $2 WHERE id = $1;

-- name: GetOrderForUpdate :one
SELECT * FROM orders WHERE id = $1 FOR UPDATE;

-- name: CancelPendingOrder :execrows
-- Only a pending order is cancelled (and then has its stock returned).
UPDATE orders
SET status = 'cancelled', cancelled_at = now()
WHERE id = $1 AND status = 'pending';

-- name: MarkOrderPaid :exec
UPDATE orders
SET status = 'paid', paid_at = now(), cancelled_at = NULL
WHERE id = $1;

-- name: ListPendingOrdersForUser :many
SELECT id, stripe_session_id FROM orders
WHERE user_id = $1 AND status = 'pending';

-- name: ListExpiredPendingOrders :many
-- Pending orders whose reservation ran out, skipping rows another
-- transaction is working on.
SELECT id, stripe_session_id FROM orders
WHERE status = 'pending' AND expires_at < @before
ORDER BY expires_at
LIMIT 100
FOR UPDATE SKIP LOCKED;

-- name: CreatePayment :exec
INSERT INTO payments (order_id, stripe_session_id, stripe_payment_intent_id, amount, currency)
VALUES ($1, $2, $3, $4, $5)
ON CONFLICT DO NOTHING;

-- name: RemoveOrderedCartLines :exec
-- After payment, the bought variants leave the buyer's cart (anything
-- added since stays).
DELETE FROM cart_items ci
USING carts c, order_items oi
WHERE ci.cart_id = c.id
AND c.user_id = @user_id
AND oi.order_id = @order_id
AND ci.variant_id = oi.variant_id;

-- name: RecordStripeEvent :execrows
INSERT INTO stripe_events (id, type) VALUES ($1, $2)
ON CONFLICT (id) DO NOTHING;

-- name: GetOrderBySession :one
SELECT * FROM orders WHERE stripe_session_id = $1 AND user_id = $2;

-- name: GetOrderByNumber :one
SELECT * FROM orders WHERE number = $1 AND user_id = $2;

-- name: LookupOrder :one
-- A placed order by its number and the email it was placed with (any
-- case), for shoppers without an account.
SELECT * FROM orders
WHERE number = $1 AND lower(email) = lower(@email::text)
  AND status <> 'pending' AND NOT (status = 'cancelled' AND paid_at IS NULL);

-- name: ReassignGuestOrders :execrows
-- Moves a guest's orders placed with the account's email to the account.
UPDATE orders SET user_id = @account_id
WHERE user_id = @guest_id AND lower(email) = lower(@email::text);

-- name: GetOrderItems :many
-- The customer-facing line. The blank cost stays on the row for profit, and
-- is not part of this shape.
SELECT
    id, order_id, variant_id, product_id, product_name, product_slug, sku,
    options, image, unit_price, quantity, line_total, stock_shortfall
FROM order_items
WHERE order_id = $1
ORDER BY product_name, id;

-- name: CountOrders :one
-- Orders the customer placed, not abandoned checkouts.
SELECT COUNT(*) FROM orders
WHERE user_id = $1 AND status <> 'pending' AND NOT (status = 'cancelled' AND paid_at IS NULL);

-- name: ListOrders :many
SELECT
    o.id, o.number, o.status, o.total, o.currency, o.created_at, o.paid_at,
    (SELECT COALESCE(SUM(oi.quantity), 0) FROM order_items oi WHERE oi.order_id = o.id)::int AS item_count,
    ARRAY(
        SELECT oi.image FROM order_items oi
        WHERE oi.order_id = o.id AND oi.image <> ''
        ORDER BY oi.line_total DESC, oi.id
        LIMIT 3
    )::text[] AS preview_images
FROM orders o
WHERE o.user_id = $1 AND o.status <> 'pending' AND NOT (o.status = 'cancelled' AND o.paid_at IS NULL)
ORDER BY o.created_at DESC, o.id DESC
LIMIT $2 OFFSET $3;

-- Admin: every order, filtered by status, either an order number or a
-- piece of the email, a customer, and placed dates (UTC days, both ends
-- included); all optional. Sorted by sort (created or total) and dir.

-- name: CountAdminOrders :one
SELECT COUNT(*) FROM orders o
WHERE (sqlc.narg(status)::text IS NULL OR o.status = sqlc.narg(status)::text)
  AND (sqlc.narg(number)::bigint IS NULL OR o.number = sqlc.narg(number)::bigint)
  AND (sqlc.narg(email_pattern)::text IS NULL OR o.email ILIKE sqlc.narg(email_pattern)::text)
  AND (sqlc.narg(user_id)::uuid IS NULL OR o.user_id = sqlc.narg(user_id)::uuid)
  AND (sqlc.narg(from_date)::date IS NULL OR o.created_at >= sqlc.narg(from_date)::date)
  AND (sqlc.narg(to_date)::date IS NULL OR o.created_at < sqlc.narg(to_date)::date + 1);

-- name: AdminListOrders :many
SELECT
    o.id, o.number, o.status, o.total, o.currency, o.email, u.name AS customer_name,
    (u.role = 'guest')::bool AS guest,
    (SELECT COALESCE(SUM(oi.quantity), 0) FROM order_items oi WHERE oi.order_id = o.id)::int AS item_count,
    o.created_at, o.paid_at
FROM orders o
JOIN users u ON u.id = o.user_id
WHERE (sqlc.narg(status)::text IS NULL OR o.status = sqlc.narg(status)::text)
  AND (sqlc.narg(number)::bigint IS NULL OR o.number = sqlc.narg(number)::bigint)
  AND (sqlc.narg(email_pattern)::text IS NULL OR o.email ILIKE sqlc.narg(email_pattern)::text)
  AND (sqlc.narg(user_id)::uuid IS NULL OR o.user_id = sqlc.narg(user_id)::uuid)
  AND (sqlc.narg(from_date)::date IS NULL OR o.created_at >= sqlc.narg(from_date)::date)
  AND (sqlc.narg(to_date)::date IS NULL OR o.created_at < sqlc.narg(to_date)::date + 1)
ORDER BY
    CASE WHEN @sort::text = 'total' AND @dir::text = 'asc' THEN o.total END ASC,
    CASE WHEN @sort::text = 'total' AND @dir::text = 'desc' THEN o.total END DESC,
    CASE WHEN @sort::text = 'created' AND @dir::text = 'asc' THEN o.created_at END ASC,
    o.created_at DESC, o.id DESC
LIMIT @page_limit OFFSET @page_offset;

-- name: AdminExportOrders :many
-- The CSV export: the list's filters and order, up to @max_rows.
SELECT
    o.number, o.status, o.created_at, o.paid_at, o.shipped_at,
    u.name AS customer_name, o.email,
    (SELECT COALESCE(SUM(oi.quantity), 0) FROM order_items oi WHERE oi.order_id = o.id)::int AS item_count,
    o.subtotal, o.discount, o.shipping, o.total, o.currency, o.coupon_code, o.tracking_number,
    COALESCE(o.shipping_address->>'city', '')::text AS ship_city,
    COALESCE(o.shipping_address->>'country', '')::text AS ship_country
FROM orders o
JOIN users u ON u.id = o.user_id
WHERE (sqlc.narg(status)::text IS NULL OR o.status = sqlc.narg(status)::text)
  AND (sqlc.narg(number)::bigint IS NULL OR o.number = sqlc.narg(number)::bigint)
  AND (sqlc.narg(email_pattern)::text IS NULL OR o.email ILIKE sqlc.narg(email_pattern)::text)
  AND (sqlc.narg(user_id)::uuid IS NULL OR o.user_id = sqlc.narg(user_id)::uuid)
  AND (sqlc.narg(from_date)::date IS NULL OR o.created_at >= sqlc.narg(from_date)::date)
  AND (sqlc.narg(to_date)::date IS NULL OR o.created_at < sqlc.narg(to_date)::date + 1)
ORDER BY
    CASE WHEN @sort::text = 'total' AND @dir::text = 'asc' THEN o.total END ASC,
    CASE WHEN @sort::text = 'total' AND @dir::text = 'desc' THEN o.total END DESC,
    CASE WHEN @sort::text = 'created' AND @dir::text = 'asc' THEN o.created_at END ASC,
    o.created_at DESC, o.id DESC
LIMIT @max_rows;

-- name: AdminGetOrder :one
SELECT * FROM orders WHERE number = $1;

-- name: AdminGetOrderForUpdate :one
-- Fulfilment changes lock the order first, like checkout's settling does.
SELECT * FROM orders WHERE number = $1 FOR UPDATE;

-- name: GetOrderPayment :one
SELECT * FROM payments WHERE order_id = $1 ORDER BY created_at DESC LIMIT 1;

-- name: SetOrderTracking :one
-- Sets or clears (NULL) the tracking number of a shipped or delivered
-- order (or a partly refunded one that shipped); no row when the order
-- isn't one.
UPDATE orders SET tracking_number = sqlc.narg(tracking_number)
WHERE number = sqlc.arg(number)
  AND (status IN ('shipped', 'delivered')
       OR (status = 'partially_refunded' AND shipped_at IS NOT NULL))
RETURNING *;

-- name: UpdateOrderDetails :one
-- Sets the email and shipping address of an order that is not cancelled
-- or refunded. No row when the order is one of those.
UPDATE orders
SET email = @email,
    shipping_address = @shipping_address,
    updated_at = now()
WHERE number = @number
  AND status NOT IN ('cancelled', 'refunded')
RETURNING *;

-- name: GetOrderVariants :many
-- The catalog snapshot for variants an admin puts on an order. price is
-- what the variant sells at now.
SELECT
    pv.id,
    pv.product_id,
    p.name AS product_name,
    p.slug AS product_slug,
    pv.sku,
    COALESCE(pv.images[1], p.images[1], '')::text AS image,
    vp.price,
    pv.blank_id,
    EXISTS (SELECT 1 FROM storefront_variants sv WHERE sv.id = pv.id) AS available,
    (
        SELECT COALESCE(
            json_agg(
                jsonb_build_object('name', po.name, 'value', pov.value, 'type', po.type)
                ORDER BY po.name
            ),
            '[]'::json
        )
        FROM variant_option_values vov
        JOIN product_option_values pov ON pov.id = vov.option_value_id
        JOIN product_options po ON po.id = pov.option_id
        WHERE vov.variant_id = pv.id
    ) AS options
FROM product_variants pv
JOIN products p ON p.id = pv.product_id
JOIN variant_prices vp ON vp.id = pv.id
WHERE pv.id = ANY(@ids::uuid[]);

-- name: UpdateOrderItem :exec
-- Rewrites a line after an admin changes its variant or quantity.
UPDATE order_items
SET variant_id = @variant_id,
    product_id = @product_id,
    product_name = @product_name,
    product_slug = @product_slug,
    sku = @sku,
    options = @options,
    image = @image,
    unit_price = @unit_price,
    quantity = @quantity,
    line_total = @line_total,
    stock_shortfall = 0
WHERE id = @id AND order_id = @order_id;

-- name: DeleteOrderItemsExcept :exec
-- Drops the lines an admin removed. keep is the ids that stay.
DELETE FROM order_items
WHERE order_id = @order_id
  AND NOT (id = ANY(@keep::uuid[]));

-- name: UpdateOrderAfterEdit :one
-- Saves an admin's contact details and, when items changed, the new totals.
-- Shipping, discount and credit stay as the order was charged.
UPDATE orders
SET email = @email,
    shipping_address = @shipping_address,
    subtotal = @subtotal,
    total = @total,
    updated_at = now()
WHERE id = @id
RETURNING *;

-- name: ShipOrder :one
-- A partly refunded order keeps that status; shipped_at says it shipped.
UPDATE orders SET status = CASE WHEN status = 'partially_refunded' THEN status ELSE 'shipped' END, shipped_at = now(), tracking_number = sqlc.narg(tracking_number)
WHERE id = @id RETURNING *;

-- name: DeliverOrder :one
UPDATE orders SET status = CASE WHEN status = 'partially_refunded' THEN status ELSE 'delivered' END, delivered_at = now()
WHERE id = @id RETURNING *;

-- name: SetOrderRefunds :one
-- An order's refund totals and the status they give it (refunded_at is
-- when it was last refunded).
UPDATE orders
SET refunded_total = @refunded_total, refunded_credit = @refunded_credit,
    status = @status, refunded_at = CASE WHEN @touch::bool THEN now() ELSE refunded_at END
WHERE id = @id RETURNING *;

-- name: RecordRefund :exec
-- The payment's latest card refund.
UPDATE payments SET stripe_refund_id = @stripe_refund_id, refunded_at = now()
WHERE id = @id;

-- name: GetPaymentByIntent :one
SELECT * FROM payments WHERE stripe_payment_intent_id = $1;

-- name: AddVariantStock :exec
-- Returns refunded units to stock (a deleted variant is skipped).
UPDATE product_variants SET stock = stock + @quantity WHERE id = @id;

-- name: SetOrderDispute :exec
UPDATE orders
SET dispute_status = @dispute_status, disputed_at = COALESCE(disputed_at, now())
WHERE id = @id;
