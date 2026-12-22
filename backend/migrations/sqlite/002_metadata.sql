ALTER TABLE orders ADD COLUMN created_at TEXT;
ALTER TABLE orders ADD COLUMN updated_at TEXT;
ALTER TABLE orders ADD COLUMN network TEXT;
ALTER TABLE orders ADD COLUMN version INTEGER;

UPDATE orders SET
    network = CASE WHEN COALESCE(registry, '') = '' THEN 'simulated' ELSE 'testnet' END,
    created_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP, version = 1;

CREATE TRIGGER order_insert AFTER INSERT ON orders
BEGIN
    UPDATE orders SET
        network = CASE WHEN COALESCE(NEW.registry, '') = '' THEN 'simulated' ELSE 'testnet' END,
        created_at = COALESCE(NEW.created_at, CURRENT_TIMESTAMP),
        updated_at = CURRENT_TIMESTAMP, version = 1
    WHERE id = NEW.id;
END;

CREATE TRIGGER order_update AFTER UPDATE ON orders
WHEN NEW.version = OLD.version
BEGIN
    UPDATE orders SET updated_at = CURRENT_TIMESTAMP, version = OLD.version + 1
    WHERE id = NEW.id;
END;
