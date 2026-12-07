-- App-level FRAMEWRIGHT database
-- Tracks recent projects across all sessions.

PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS recent_projects (
    id              TEXT NOT NULL PRIMARY KEY,
    name            TEXT NOT NULL,
    path            TEXT NOT NULL UNIQUE,
    last_opened_at  TEXT NOT NULL,
    schema_version  INTEGER NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS idx_recent_projects_last_opened
    ON recent_projects (last_opened_at DESC);
