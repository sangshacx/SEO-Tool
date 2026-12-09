-- Additive: do not rebuild or modify existing GSC tables.
CREATE TABLE IF NOT EXISTS gsc_query_page_market_daily (
 site_profile_id INTEGER NOT NULL,
 property TEXT NOT NULL,
 date TEXT NOT NULL,
 dimension_set TEXT NOT NULL CHECK(dimension_set='query_page_country_device'),
 query_text TEXT NOT NULL,
 page_url TEXT NOT NULL,
 country TEXT NOT NULL,
 device TEXT NOT NULL,
 clicks REAL NOT NULL DEFAULT 0,
 impressions REAL NOT NULL DEFAULT 0,
 ctr REAL NOT NULL DEFAULT 0,
 position REAL NOT NULL DEFAULT 0,
 synced_at TEXT NOT NULL,
 PRIMARY KEY(site_profile_id,date,dimension_set,query_text,page_url,country,device),
 FOREIGN KEY(site_profile_id) REFERENCES site_profiles(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_gsc_market_date ON gsc_query_page_market_daily(site_profile_id,property,date);
CREATE INDEX IF NOT EXISTS idx_gsc_market_scope ON gsc_query_page_market_daily(site_profile_id,property,country,device,date);
