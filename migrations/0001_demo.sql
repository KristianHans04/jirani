CREATE TABLE IF NOT EXISTS demo_sessions (
  id TEXT PRIMARY KEY,
  browser_id TEXT NOT NULL,
  scenario_id TEXT NOT NULL CHECK (scenario_id IN ('brian', 'amina', 'david', 'support')),
  tier TEXT NOT NULL CHECK (tier IN ('guided', 'public', 'presenter')),
  expires_at INTEGER NOT NULL,
  safety_active INTEGER NOT NULL DEFAULT 0 CHECK (safety_active IN (0, 1))
);
CREATE INDEX IF NOT EXISTS demo_sessions_expires ON demo_sessions (expires_at);

CREATE TABLE IF NOT EXISTS usage_buckets (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL CHECK (count > 0),
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS usage_buckets_expires ON usage_buckets (expires_at);

CREATE TABLE IF NOT EXISTS provider_circuits (
  provider TEXT PRIMARY KEY,
  failures INTEGER NOT NULL,
  open_until INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS catalogue (
  id TEXT PRIMARY KEY,
  payload TEXT NOT NULL CHECK (json_valid(payload))
);

CREATE TABLE IF NOT EXISTS support_resources (
  id TEXT PRIMARY KEY,
  payload TEXT NOT NULL CHECK (json_valid(payload))
);
