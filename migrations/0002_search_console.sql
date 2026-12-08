CREATE TABLE gsc_connections (
  owner TEXT PRIMARY KEY NOT NULL,
  ciphertext TEXT NOT NULL,
  iv TEXT NOT NULL,
  version INTEGER NOT NULL,
  connected_at INTEGER NOT NULL
) WITHOUT ROWID;

CREATE TABLE gsc_oauth_states (
  owner TEXT PRIMARY KEY NOT NULL,
  state TEXT NOT NULL,
  verifier TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
) WITHOUT ROWID;

CREATE INDEX gsc_states_expiry ON gsc_oauth_states(expires_at);
