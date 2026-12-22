CREATE TABLE agents (
    network TEXT NOT NULL, registry TEXT NOT NULL, publisher TEXT NOT NULL,
    listing_id BIGINT NOT NULL, draft TEXT NOT NULL,
    live_version BIGINT DEFAULT 0, discoverable INTEGER DEFAULT 0,
    PRIMARY KEY(network,registry,publisher,listing_id)
);
CREATE TABLE agent_versions (
    network TEXT NOT NULL, registry TEXT NOT NULL, publisher TEXT NOT NULL,
    listing_id BIGINT NOT NULL, revision BIGINT NOT NULL,
    metadata TEXT NOT NULL, moderation TEXT NOT NULL,
    PRIMARY KEY(network,registry,publisher,listing_id,revision)
);
ALTER TABLE orders ADD COLUMN template TEXT;
ALTER TABLE orders ADD COLUMN execution_version BIGINT DEFAULT 1;
ALTER TABLE orders ADD COLUMN listing_version BIGINT DEFAULT 0;
ALTER TABLE orders ADD COLUMN parameters TEXT DEFAULT '{}';
-- Only the original service pair existed before this migration.
UPDATE orders SET template=CASE agent WHEN 2 THEN 'csv' WHEN 3 THEN 'pdf' END;
