ALTER TABLE orders ADD COLUMN verified_buyer TEXT;
ALTER TABLE orders ADD COLUMN registry_version INTEGER DEFAULT 1;
CREATE INDEX verified_history ON orders(network, verified_buyer, created_at DESC, id);
CREATE TABLE order_transactions (
    network TEXT NOT NULL, registry TEXT NOT NULL, order_id TEXT NOT NULL REFERENCES orders(id),
    action TEXT NOT NULL, tx_hash TEXT NOT NULL, ledger BIGINT, confirmation TEXT NOT NULL,
    submitted_at BIGINT NOT NULL, PRIMARY KEY(network,registry,tx_hash)
);
CREATE INDEX order_activity ON order_transactions(order_id,confirmation);
