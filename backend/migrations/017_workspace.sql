CREATE TABLE user_preferences (
  wallet TEXT PRIMARY KEY, theme TEXT NOT NULL, reduce_motion INTEGER NOT NULL
);
CREATE TABLE workflows (
  id TEXT PRIMARY KEY, owner TEXT NOT NULL, name TEXT NOT NULL, steps TEXT NOT NULL,
  revision INTEGER NOT NULL, changed BIGINT NOT NULL
);
CREATE INDEX workflows_owner ON workflows(owner,changed);
CREATE TABLE lab_runs (
  id TEXT PRIMARY KEY, owner TEXT NOT NULL, workflow_id TEXT, revision INTEGER,
  steps TEXT NOT NULL, state TEXT NOT NULL, completed INTEGER NOT NULL,
  started BIGINT NOT NULL, duration_ms BIGINT NOT NULL, input_bytes INTEGER NOT NULL,
  output_chars INTEGER NOT NULL, model_calls INTEGER NOT NULL
);
CREATE INDEX lab_owner ON lab_runs(owner,started);
CREATE INDEX lab_started ON lab_runs(started);
