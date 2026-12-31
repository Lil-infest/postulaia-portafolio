CREATE TABLE admin_access (
  slot INTEGER PRIMARY KEY CHECK (slot = 1),
  token_hash TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('code', 'session')),
  expires_at INTEGER NOT NULL
) STRICT;

CREATE TABLE analysis_block_counts (
  period_utc TEXT PRIMARY KEY NOT NULL,
  blocked INTEGER NOT NULL CHECK (blocked > 0)
) STRICT;
