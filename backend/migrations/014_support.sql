ALTER TABLE agents ADD COLUMN restriction TEXT NOT NULL DEFAULT 'open';
CREATE TABLE reports (
 id TEXT PRIMARY KEY, registry TEXT NOT NULL, kind TEXT NOT NULL, target TEXT NOT NULL,
 reporter TEXT NOT NULL, reason TEXT NOT NULL, evidence TEXT NOT NULL,
 created BIGINT NOT NULL, state TEXT NOT NULL, response TEXT NOT NULL, appeal TEXT NOT NULL
);
CREATE INDEX support_queue ON reports(registry,kind,state,created);
CREATE TABLE support_audit (
 id TEXT PRIMARY KEY, registry TEXT NOT NULL, actor TEXT NOT NULL, role TEXT NOT NULL,
 action TEXT NOT NULL, target TEXT NOT NULL, note TEXT NOT NULL, created BIGINT NOT NULL
);
