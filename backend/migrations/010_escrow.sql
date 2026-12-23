ALTER TABLE orders ADD COLUMN listing_registry TEXT;
ALTER TABLE orders ADD COLUMN deadline BIGINT DEFAULT 0;
UPDATE orders SET listing_registry=registry;
CREATE TABLE escrow_events (
    network TEXT NOT NULL, registry TEXT NOT NULL, tx_hash TEXT NOT NULL,
    position TEXT NOT NULL, ledger BIGINT NOT NULL, order_id TEXT NOT NULL,
    action TEXT NOT NULL, PRIMARY KEY(network,registry,tx_hash,position)
);
CREATE INDEX event_order ON escrow_events(network,registry,order_id);
CREATE TABLE index_cursors (
    network TEXT NOT NULL, registry TEXT NOT NULL, cursor TEXT NOT NULL,
    ledger BIGINT NOT NULL, PRIMARY KEY(network,registry)
);
