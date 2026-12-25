-- Cumulative pieces ever added to a blank. Sales and checkout holds lower
-- stock; they do not lower this count. An admin count that raises stock
-- adds the difference. Refunds that put units back raise stock only.
-- The column is units_received: sqlc cannot read a column named received.
ALTER TABLE blanks
    ADD COLUMN units_received INTEGER NOT NULL DEFAULT 0
        CHECK (units_received >= 0);

-- What is on the shelf now, plus units orders still hold or have sold
-- (quantity taken, less units a succeeded refund put back).
UPDATE blanks b
SET units_received = b.stock + COALESCE((
    SELECT SUM(GREATEST(
        oi.quantity - oi.stock_shortfall - COALESCE(r.restocked, 0),
        0
    ))
    FROM order_items oi
    JOIN product_variants pv ON pv.id = oi.variant_id
    JOIN orders o ON o.id = oi.order_id
    LEFT JOIN (
        SELECT ori.order_item_id, SUM(ori.restocked)::int AS restocked
        FROM order_refund_items ori
        JOIN order_refunds rf ON rf.id = ori.refund_id
        WHERE rf.status = 'succeeded'
        GROUP BY ori.order_item_id
    ) r ON r.order_item_id = oi.id
    WHERE pv.blank_id = b.id
      AND o.status <> 'cancelled'
), 0);

-- A new blank starts with the count it was given already received.
CREATE FUNCTION blank_received_on_insert() RETURNS trigger AS $$
BEGIN
    IF NEW.units_received = 0 THEN
        NEW.units_received := NEW.stock;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_blank_received_on_insert
    BEFORE INSERT ON blanks
    FOR EACH ROW EXECUTE FUNCTION blank_received_on_insert();
