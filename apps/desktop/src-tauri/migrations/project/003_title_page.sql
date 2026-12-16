-- Title page fields stored per document.
-- Populated on Fountain import and by the export dialog.

CREATE TABLE IF NOT EXISTS title_page (
    doc_id      TEXT NOT NULL PRIMARY KEY REFERENCES documents(id) ON DELETE CASCADE,
    title       TEXT NOT NULL DEFAULT '',
    credit      TEXT NOT NULL DEFAULT '',
    author      TEXT NOT NULL DEFAULT '',
    source      TEXT NOT NULL DEFAULT '',
    draft_date  TEXT NOT NULL DEFAULT '',
    contact     TEXT NOT NULL DEFAULT '',
    notes       TEXT NOT NULL DEFAULT '',
    updated_at  TEXT NOT NULL
);
