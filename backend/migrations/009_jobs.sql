ALTER TABLE orders ADD COLUMN attempt BIGINT NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN payment TEXT;
ALTER TABLE orders ADD COLUMN execution TEXT;
UPDATE orders SET payment=CASE WHEN status IN ('Awaiting funding','Released','Refunded') THEN status ELSE 'Funded' END,
    execution=CASE WHEN answer!='' THEN 'Ready' WHEN status IN ('Running','Failed') THEN 'Failed' ELSE 'Idle' END;
UPDATE orders SET status='Failed', error='Previous execution interrupted. Retry.' WHERE status='Running';
CREATE TABLE worker_jobs (
    order_id TEXT NOT NULL REFERENCES orders(id), attempt BIGINT NOT NULL,
    state TEXT NOT NULL, created BIGINT NOT NULL,
    lease_until BIGINT DEFAULT 0, lease_token TEXT, claims INTEGER DEFAULT 0,
    PRIMARY KEY(order_id, attempt)
);
CREATE INDEX jobs_available ON worker_jobs(state, lease_until, created);
