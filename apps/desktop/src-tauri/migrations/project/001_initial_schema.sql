-- Per-project FRAMEWRIGHT database
-- Owns document metadata and project settings.

PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

-- Key-value store for project-level metadata and settings
CREATE TABLE IF NOT EXISTS project_meta (
    key     TEXT NOT NULL PRIMARY KEY,
    value   TEXT NOT NULL
);

-- Screenplay documents within this project
CREATE TABLE IF NOT EXISTS documents (
    id          TEXT NOT NULL PRIMARY KEY,
    project_id  TEXT NOT NULL,
    name        TEXT NOT NULL,
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL,
    word_count  INTEGER NOT NULL DEFAULT 0,
    page_count  INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_documents_project_id
    ON documents (project_id);

CREATE INDEX IF NOT EXISTS idx_documents_updated_at
    ON documents (project_id, updated_at DESC);
