CREATE TABLE IF NOT EXISTS translation_daily_usage (
 utc_day TEXT PRIMARY KEY,
 attempted_requests INTEGER NOT NULL DEFAULT 0 CHECK(attempted_requests>=0),
 attempted_characters INTEGER NOT NULL DEFAULT 0 CHECK(attempted_characters>=0),
 successful_requests INTEGER NOT NULL DEFAULT 0 CHECK(successful_requests>=0)
);
