CREATE TABLE IF NOT EXISTS backlink_prospect_research (
 prospect_id INTEGER PRIMARY KEY REFERENCES backlink_opportunities(id) ON DELETE CASCADE,
 research_json TEXT NOT NULL CHECK(json_valid(research_json)),
 revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>=1),
 updated_at TEXT NOT NULL
);
