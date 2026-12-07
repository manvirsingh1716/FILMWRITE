-- Add screenplay content storage to documents table.
-- content: ProseMirror JSON serialized as TEXT (NULL means document was never saved)
-- schema_version: document schema version for migration support

ALTER TABLE documents ADD COLUMN content TEXT;
ALTER TABLE documents ADD COLUMN schema_version INTEGER NOT NULL DEFAULT 1;
