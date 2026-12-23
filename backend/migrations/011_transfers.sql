CREATE TABLE escrow_transfers (
 order_id TEXT NOT NULL REFERENCES orders(id), kind TEXT NOT NULL,
 tx_hash TEXT UNIQUE NOT NULL, ledger BIGINT NOT NULL, closed BIGINT NOT NULL,
 stroops TEXT NOT NULL, PRIMARY KEY(order_id,kind)
);
