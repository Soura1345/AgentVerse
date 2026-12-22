ALTER TABLE orders ADD COLUMN upload_id TEXT;
ALTER TABLE orders ADD COLUMN upload_expires BIGINT;
ALTER TABLE orders ADD COLUMN result_expires BIGINT;
ALTER TABLE orders ADD COLUMN filename_expires BIGINT;
CREATE UNIQUE INDEX upload_key ON orders(upload_id);
CREATE INDEX upload_expiry ON orders(upload_expires);
CREATE TABLE download_grants (
    token_hash TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id),
    expires_at BIGINT NOT NULL
);
