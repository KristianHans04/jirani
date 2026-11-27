CREATE TABLE demo_sessions_v3 (
  id TEXT PRIMARY KEY,
  browser_id TEXT NOT NULL,
  scenario_id TEXT NOT NULL CHECK (scenario_id IN ('brian', 'amina', 'david', 'support', 'conversation')),
  tier TEXT NOT NULL CHECK (tier IN ('guided', 'public', 'presenter')),
  expires_at INTEGER NOT NULL,
  safety_active INTEGER NOT NULL DEFAULT 0 CHECK (safety_active IN (0, 1))
);

INSERT INTO demo_sessions_v3 SELECT * FROM demo_sessions;
DROP TABLE demo_sessions;
ALTER TABLE demo_sessions_v3 RENAME TO demo_sessions;
CREATE INDEX demo_sessions_expires ON demo_sessions (expires_at);
