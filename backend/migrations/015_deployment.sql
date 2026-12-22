CREATE TABLE deployment (
 singleton INTEGER PRIMARY KEY CHECK(singleton=1),
 network TEXT NOT NULL CHECK(network='testnet'),
 stage TEXT NOT NULL, registry TEXT NOT NULL, publisher TEXT NOT NULL,
 escrow TEXT NOT NULL
);
