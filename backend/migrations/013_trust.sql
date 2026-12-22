CREATE TABLE favorites (
 wallet TEXT NOT NULL, registry TEXT NOT NULL, publisher TEXT NOT NULL, agent BIGINT NOT NULL,
 PRIMARY KEY(wallet,registry,publisher,agent)
);
CREATE TABLE reviews (
 order_id TEXT PRIMARY KEY REFERENCES orders(id), review_id TEXT UNIQUE NOT NULL,
 revision BIGINT NOT NULL, stars INTEGER NOT NULL CHECK(stars BETWEEN 1 AND 5),
 body TEXT NOT NULL, moderation TEXT NOT NULL
);
CREATE TABLE review_history (
 review_id TEXT NOT NULL REFERENCES reviews(review_id), revision BIGINT NOT NULL,
 stars INTEGER NOT NULL, body TEXT NOT NULL, created BIGINT NOT NULL,
 PRIMARY KEY(review_id,revision)
);
CREATE TABLE creator_checks (
 registry TEXT NOT NULL,publisher TEXT NOT NULL,approved INTEGER NOT NULL,actor TEXT NOT NULL,
 changed BIGINT NOT NULL,PRIMARY KEY(registry,publisher)
);
CREATE TABLE alerts (
 wallet TEXT NOT NULL, order_id TEXT NOT NULL REFERENCES orders(id),
 event TEXT NOT NULL, created BIGINT NOT NULL, seen INTEGER DEFAULT 0, mailed INTEGER DEFAULT 0,
 PRIMARY KEY(wallet,order_id,event)
);
CREATE TABLE email_settings (
 wallet TEXT PRIMARY KEY, address TEXT NOT NULL, challenge TEXT, expires BIGINT,
 verified INTEGER DEFAULT 0, enabled INTEGER DEFAULT 0
);
