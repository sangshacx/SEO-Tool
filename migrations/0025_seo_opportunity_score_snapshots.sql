CREATE TABLE IF NOT EXISTS seo_opportunity_score_snapshots (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 site_profile_id INTEGER NOT NULL REFERENCES site_profiles(id) ON DELETE CASCADE,
 capture_day TEXT NOT NULL,
 captured_at TEXT NOT NULL,
 location_code INTEGER NOT NULL,
 language_code TEXT NOT NULL,
 engine_version TEXT NOT NULL,
 page_url TEXT NOT NULL,
 action_code TEXT NOT NULL,
 query_text TEXT NOT NULL DEFAULT '',
 priority_score REAL NOT NULL CHECK(priority_score BETWEEN 0 AND 100),
 evidence_json TEXT NOT NULL,
 UNIQUE(site_profile_id,capture_day,location_code,language_code,engine_version,page_url,action_code,query_text)
);
CREATE INDEX IF NOT EXISTS idx_seo_score_snapshot_site ON seo_opportunity_score_snapshots(site_profile_id,capture_day DESC);
