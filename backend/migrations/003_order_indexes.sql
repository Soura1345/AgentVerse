CREATE INDEX orders_network_buyer_created ON orders (network, buyer, created_at DESC);
CREATE INDEX orders_network_owner_created ON orders (network, owner, created_at DESC);
