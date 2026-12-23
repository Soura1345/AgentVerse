ALTER TABLE orders
    ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ,
    ADD COLUMN updated_at TIMESTAMPTZ,
    ADD COLUMN network TEXT,
    ADD COLUMN version BIGINT;

UPDATE orders SET
    network = CASE WHEN COALESCE(registry, '') = '' THEN 'simulated' ELSE 'testnet' END,
    created_at = COALESCE(created_at, CURRENT_TIMESTAMP),
    updated_at = COALESCE(created_at, CURRENT_TIMESTAMP),
    version = 1;

-- Keep inserts from existing application instances working during rollout.
ALTER TABLE orders ALTER COLUMN created_at SET DEFAULT CURRENT_TIMESTAMP;

CREATE FUNCTION set_order_metadata() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        NEW.network := CASE WHEN COALESCE(NEW.registry, '') = '' THEN 'simulated' ELSE 'testnet' END;
        NEW.version := 1;
    ELSE
        NEW.version := COALESCE(OLD.version, 0) + 1;
    END IF;
    NEW.updated_at := statement_timestamp();
    RETURN NEW;
END;
$$;

CREATE TRIGGER order_metadata BEFORE INSERT OR UPDATE ON orders
    FOR EACH ROW EXECUTE FUNCTION set_order_metadata();
