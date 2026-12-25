-- Categories stay in the shop unless the admin hides them from the menu.
-- A hidden category's page still opens from a direct link.
ALTER TABLE categories
    ADD COLUMN show_in_nav BOOLEAN NOT NULL DEFAULT true;
