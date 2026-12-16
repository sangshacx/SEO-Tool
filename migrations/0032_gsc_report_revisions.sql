-- One cache revision per site, updated in the same transaction as its GSC rows.
CREATE TABLE IF NOT EXISTS gsc_report_revisions (
  site_profile_id INTEGER PRIMARY KEY REFERENCES site_profiles(id) ON DELETE CASCADE,
  revision TEXT NOT NULL
);
