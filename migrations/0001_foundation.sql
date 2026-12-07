CREATE TABLE projects (
  owner TEXT NOT NULL,
  domain TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (owner, domain)
);

CREATE TABLE api_rate_windows (
  owner TEXT NOT NULL,
  minute INTEGER NOT NULL,
  hits INTEGER NOT NULL,
  PRIMARY KEY (owner, minute)
) WITHOUT ROWID;

CREATE TABLE analysis_runs (
  id TEXT PRIMARY KEY,
  owner TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  requested_at INTEGER NOT NULL,
  budget_day INTEGER NOT NULL,
  reserved_micros INTEGER NOT NULL,
  reported_micros INTEGER,
  state TEXT NOT NULL CHECK (state IN ('pending', 'success', 'rejected', 'uncertain')),
  response_json TEXT,
  expires_at INTEGER NOT NULL
);
CREATE INDEX runs_budget ON analysis_runs(budget_day);
CREATE INDEX runs_owner ON analysis_runs(owner, requested_at DESC, id DESC);
CREATE INDEX runs_cache ON analysis_runs(owner, request_hash, requested_at DESC);
