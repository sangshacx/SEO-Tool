CREATE TABLE IF NOT EXISTS seo_site_relevance_profiles (
 site_profile_id INTEGER PRIMARY KEY REFERENCES site_profiles(id) ON DELETE CASCADE,
 profile_json TEXT NOT NULL CHECK(json_valid(profile_json)),
 revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>=1),
 updated_at TEXT NOT NULL
);
