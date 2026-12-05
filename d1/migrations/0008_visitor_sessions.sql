-- One visit's short-term memory (issue #191).
-- New tables only. artwork_guides and the other D1 tables are untouched.
-- A session expires 24 hours after it is issued. The application writes
-- expires_at and ignores rows past that instant; this migration does not
-- schedule a job. Writes also delete expired rows so they do not accumulate.

CREATE TABLE IF NOT EXISTS visitor_sessions (
  id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL,
  scope TEXT NOT NULL CHECK (scope IN ('anonymous', 'account')),
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS visitor_sessions_profile_idx
  ON visitor_sessions (profile_id, expires_at);

CREATE TABLE IF NOT EXISTS session_views (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  title TEXT NOT NULL,
  artist TEXT NOT NULL DEFAULT '',
  viewed_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS session_views_session_idx
  ON session_views (session_id, viewed_at);

CREATE TABLE IF NOT EXISTS session_questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  title TEXT NOT NULL,
  artist TEXT NOT NULL DEFAULT '',
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  asked_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS session_questions_session_idx
  ON session_questions (session_id, asked_at);
