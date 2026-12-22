CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY, registry TEXT, owner TEXT, buyer TEXT, agent BIGINT,
    name TEXT, amount TEXT, filename TEXT, question TEXT, input BYTEA,
    status TEXT, started BIGINT, answer TEXT, error TEXT
);

CREATE TABLE IF NOT EXISTS order_limits (
    scope TEXT PRIMARY KEY, bucket BIGINT, used BIGINT
);
