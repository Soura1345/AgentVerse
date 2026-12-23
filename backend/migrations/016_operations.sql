CREATE TABLE operations (
    singleton INTEGER PRIMARY KEY CHECK(singleton=1),
    paused INTEGER NOT NULL DEFAULT 0 CHECK(paused IN (0,1))
);
INSERT INTO operations(singleton) VALUES (1);
CREATE TABLE incident_counts (
    minute BIGINT NOT NULL, category TEXT NOT NULL, incidents INTEGER NOT NULL,
    PRIMARY KEY(minute,category)
);
CREATE TABLE service_alerts (
    category TEXT PRIMARY KEY, opened BIGINT NOT NULL,
    checked BIGINT NOT NULL, occurrences BIGINT NOT NULL
);
