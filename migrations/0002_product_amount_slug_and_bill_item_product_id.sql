-- Migration number: 0002
-- Add optional amount and slug to products, and optional independent product_id FK to bill_items.

ALTER TABLE products ADD COLUMN amount REAL;

ALTER TABLE products ADD COLUMN slug TEXT;

ALTER TABLE bill_items ADD COLUMN product_id INTEGER REFERENCES products (id) ON DELETE SET NULL;

CREATE INDEX idx_bill_items_product_id ON bill_items (product_id);
