-- Landing-page slides: offer banners, custom-print notes, and similar
-- pictures the admin adds. The storefront shows the active ones, in order.
CREATE TABLE home_slides (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    image            TEXT NOT NULL,
    image_public_id  TEXT NOT NULL,
    title            TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 80),
    body             TEXT CHECK (body IS NULL OR char_length(body) <= 200),
    href             TEXT CHECK (href IS NULL OR char_length(href) BETWEEN 1 AND 300),
    position         INTEGER NOT NULL,
    is_active        BOOLEAN NOT NULL DEFAULT true,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_home_slides_position ON home_slides (position, id);

CREATE TRIGGER home_slides_updated_at
    BEFORE UPDATE ON home_slides
    FOR EACH ROW
    EXECUTE FUNCTION set_updated_at();
