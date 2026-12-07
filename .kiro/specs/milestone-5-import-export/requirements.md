# Requirements Document

## Introduction

Milestone 5 makes FRAMEWRIGHT projects portable: Fountain and plain-text import/export with typed conversion warnings, persistent title-page metadata, and whole-project backup, restore, and zip archive. This document was derived from the technical design in `design.md` (design-first workflow). The user story: as a screenwriter, I want to import and export Fountain and plain-text screenplays, keep title-page metadata persisted, and back up, restore, and archive whole projects, so that my work is portable and safe.

## Requirements

### 1. Fountain interchange (design §Element ↔ Fountain mapping, §Components 1–3)

- 1.1 Import a `.fountain` file into the open project as a new document: parse via a pure, I/O-free Rust classifier supporting `scene_heading`, `action`, `character`, `dialogue`, `parenthetical`, `transition`, `shot` (keyword list), and `section_heading` (levels 1–6), producing canonical `ScreenplayDocument` JSON.
- 1.2 Import inline marks `bold`, `italic`, `underline`, and bold+italic with merged adjacent runs; unbalanced `*`/`_` sigils stay literal text.
- 1.3 Report a typed warning (kind, 1-based line, message, ≤80-char excerpt) for every unsupported construct (centered text, dual dialogue, lyrics, notes, page breaks, scene numbers, boneyard); nothing is silently dropped or lost without a warning.
- 1.4 Export the open document to Fountain: two blank lines before scene headings, forced sigils (`. ` `@` `>` `!`) whenever text would re-parse as another element, and `\\*`/`\\_` escaping of literal sigils.
- 1.5 Round-trip fidelity: for documents over the supported subset, `import(export(doc)) ≡ doc` with zero import warnings (design P1, P2, P3).

### 2. Plain-text interchange (design §Import heuristics — PlainText mode)

- 2.1 Import a plain-text file using conservative heuristics (scene-prefix, all-caps character followed by non-blank line, transition disambiguation); every heuristically classified element carries a `HeuristicGuess` warning.
- 2.2 Export plain text without sigils; `section_heading` emitted as `== text ==`; all non-whitespace text survives a plain-text export→import cycle (design P4).

### 3. Title-page persistence (design §Data models — title_page table)

- 3.1 Persist the seven Fountain title keys (title, credit, author, source, draft_date, contact, notes) in a new `title_page` SQLite table, one row per document, cascade-deleted with the document.
- 3.2 Import fills the row from `TitlePageAst` (unknown Fountain keys folded into `notes` with warning); export and the `ExportDialog` read it; the dialog saves it on export.

### 4. Project backup, restore, archive (design §Components 4–5)

- 4.1 Manual backup via `backup_project`: `VACUUM INTO` snapshot of `project.sqlite`, byte-copy of `project.json`, recursive copy of `assets/` and `exports/`, backup never recurses into `backups/`; result manifest reports path, file count, size, integrity check.
- 4.2 Automatic rotating backup on project open into `<project>/backups/`, keeping the 5 newest; failure never blocks opening the project (non-fatal warning).
- 4.3 Restore a backup into a new, non-existent directory; refuse if the target exists; no path escapes the restore dir; validate `project.json` before reporting success (design P6).
- 4.4 Export the whole project as a deterministic zip archive (sorted entries, normalized timestamps, symlinks and `backups/` skipped, temp-file + rename atomic write) (design P8, P9).

### 5. Frontend integration (design §Component 7)

- 5.1 File > Import menu with Fountain / Plain-text choices, native open dialog, document-name field, and an Import Review dialog showing element counts, warning list (kind icons, excerpts, line numbers), heuristic badges for plain text, and Keep/Discard actions (discard deletes the imported document after confirmation).
- 5.2 Export dialog format selector (PDF / Fountain / Plain text), title-page fields loaded from and saved to the database, native save dialog with correct file filter, post-export summary.
- 5.3 BackupPanel in Settings: Back Up Now, Restore Backup, Export Project Archive, and a list of internal rotating backups; status toasts follow the existing save-status pattern.

### 6. Non-functional

- 6.1 All conversion logic is pure Rust (`cargo test`-able); Tauri commands only orchestrate I/O, database, and UUIDs; the frontend performs no format parsing.
- 6.2 No network access; all user-supplied paths come from native dialogs; `VACUUM INTO` and file paths never string-spliced into SQL.
- 6.3 Parser is single-pass O(lines); a ~20k-line script parses in single-digit milliseconds.
- 6.4 Add `zip = "2"` (runtime) and `proptest = "1"` (dev) to the workspace.

## Glossary

- **Fountain**: a plain-text screenplay markup format using sigils (`.`, `@`, `>`, `!`, `#`, `~`, `**`, `_`) for element typing.
- **Sigil**: a leading or inline character that forces or marks an element type in Fountain.
- **Boneyard**: Fountain `/* ... */` blocks excluded from output.
- **VACUUM INTO**: SQLite's online backup mechanism producing a standalone consistent snapshot.
- **Forced element**: a Fountain block whose type is forced by a sigil rather than inferred by heuristics.
