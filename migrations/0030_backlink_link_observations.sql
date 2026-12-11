CREATE TABLE IF NOT EXISTS backlink_link_observations (
 id INTEGER PRIMARY KEY,
 prospect_id INTEGER NOT NULL REFERENCES backlink_opportunities(id) ON DELETE CASCADE,
 source_url TEXT NOT NULL,
 target_url TEXT NOT NULL,
 checked_at TEXT NOT NULL,
 outcome TEXT NOT NULL CHECK(outcome IN ('observed','not_observed','page_missing','unavailable')),
 http_status INTEGER,
 reason TEXT,
 attributes_json TEXT NOT NULL CHECK(json_valid(attributes_json)),
 UNIQUE(prospect_id,source_url,target_url,checked_at)
);
CREATE INDEX IF NOT EXISTS idx_backlink_link_observations_pair ON backlink_link_observations(prospect_id,source_url,target_url,checked_at DESC);
