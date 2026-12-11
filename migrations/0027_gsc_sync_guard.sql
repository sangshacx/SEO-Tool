CREATE TABLE IF NOT EXISTS gsc_sync_leases (
 scope TEXT PRIMARY KEY,
 owner TEXT NOT NULL,
 expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS gsc_sync_request_attempts (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 utc_day TEXT NOT NULL,
 property TEXT NOT NULL,
 owner TEXT NOT NULL,
 created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_gsc_sync_attempt_day_property ON gsc_sync_request_attempts(utc_day,property);
