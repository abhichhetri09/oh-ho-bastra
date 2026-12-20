-- Landing-page slides (migrations/000042_home_slides.up.sql).

-- name: ListHomeSlides :many
-- Active slides, in the admin's order, for the storefront.
SELECT id, image, title, body, href
FROM home_slides
WHERE is_active
ORDER BY position, id;

-- name: AdminListHomeSlides :many
SELECT * FROM home_slides
ORDER BY position, id;

-- name: GetHomeSlide :one
SELECT * FROM home_slides WHERE id = $1;

-- name: CountHomeSlides :one
SELECT COUNT(*)::int AS count FROM home_slides;

-- name: CreateHomeSlide :one
INSERT INTO home_slides (image, image_public_id, title, body, href, position, is_active)
VALUES (
    @image,
    @image_public_id,
    @title,
    sqlc.narg(body),
    sqlc.narg(href),
    (SELECT COALESCE(MAX(position) + 1, 0) FROM home_slides),
    @is_active
)
RETURNING *;

-- name: UpdateHomeSlide :one
UPDATE home_slides
SET
    image = @image,
    image_public_id = @image_public_id,
    title = @title,
    body = sqlc.narg(body),
    href = sqlc.narg(href),
    is_active = @is_active
WHERE id = @id
RETURNING *;

-- name: SetHomeSlidePosition :exec
UPDATE home_slides SET position = @position WHERE id = @id;

-- name: DeleteHomeSlide :one
DELETE FROM home_slides WHERE id = $1
RETURNING image, image_public_id;
