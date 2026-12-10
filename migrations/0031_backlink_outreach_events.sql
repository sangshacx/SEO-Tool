CREATE TABLE IF NOT EXISTS backlink_outreach_events (
 id INTEGER PRIMARY KEY,
 prospect_id INTEGER NOT NULL REFERENCES backlink_opportunities(id) ON DELETE CASCADE,
 client_event_id TEXT NOT NULL,
 event_type TEXT NOT NULL CHECK(event_type IN ('contacted','follow_up','replied','declined','accepted','stop_contact')),
 channel TEXT NOT NULL CHECK(channel IN ('email','contact_form','platform','other')),
 event_date TEXT NOT NULL,
 evidence_note TEXT NOT NULL,
 created_at TEXT NOT NULL,
 UNIQUE(prospect_id,client_event_id)
);
CREATE INDEX IF NOT EXISTS idx_backlink_outreach_events_prospect ON backlink_outreach_events(prospect_id,event_date DESC,id DESC);
