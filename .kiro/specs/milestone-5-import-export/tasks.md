# Implementation Plan: milestone-5-import-export

## Overview

Milestone 5 adds interchange and portability: a pure Rust fountain module (parser, AST↔node-JSON conversion, exporter) with typed warnings, a `title_page` migration and load/save, Tauri import/export/backup/restore/archive commands, a backup module over SQLite `VACUUM INTO` with rotation, a deterministic zip archive module, and the frontend Import/Review/Export/Backup dialogs. All conversion logic is pure and `cargo test`-able; Tauri commands only orchestrate I/O and database writes.

## Tasks

- [ ] 1. Scaffold fountain module and add dependencies
  - [~] 1.1 Create `apps/desktop/src-tauri/src/infrastructure/fountain/` with `mod.rs`, `model.rs`, `parser.rs`, `export.rs`, `tests.rs`; wire `pub mod fountain;` in `infrastructure/mod.rs`
    - _Requirements: 6.1_
  - [~] 1.2 Add `zip = "2"` and dev `proptest = "1"` to workspace `Cargo.toml`; confirm `cargo check` passes with empty stubs
    - _Requirements: 6.4_

- [ ] 2. Define fountain AST and warning types
  - [~] 2.1 Implement `model.rs`: `AstBlock` (incl. `AsAction`, `Dropped`), `TitlePageAst`, `FountainAst`, `PositionedBlock`, `ImportWarning`, `WarningKind`, `ParseMode` exactly per design §Data models
    - `WarningKind`/`ImportWarning` derive `Serialize`; line numbers are 1-based, 0 = file-level
    - _Requirements: 1.3_
  - [~] 2.2 Add `ImportWarning`, `WarningKind`, `ElementCounts`, `ExportWarning` TS types to `packages/shared-contracts` with kind → icon mapping helper for the review dialog
    - _Requirements: 1.3, 5.1_
  - [ ]* 2.3 Unit tests: warning shape serialization, `AsAction`/`Dropped` carry reason + excerpt
    - _Requirements: 1.3_

- [ ] 3. Implement the Fountain block classifier (parser.rs)
  - [~] 3.1 Implement `parse_fountain(source, ParseMode)` line loop per the design pseudocode: blank-line block splitting, title-page section detection (`Title:`/`Credit:`/`Author:`/… keys, multi-line values, unknown keys → `notes` + warning), dropped constructs (`[[ ]]`, `/* */`, `===`/`***` with warnings), section levels 1–6, centered `>text<` → `AsAction`, forced `. @ > !` sigils, scene-prefix match (case-insensitive, `#N#` suffix warn+strip), ALL-CAPS transition (`TO:`), shot keyword list, character detection with non-blank-next-line rule and dual `^` warning, `dialogue-consume` splitting parentheticals and joining consecutive lines with `\n`
    - CRLF/CR → LF normalization, UTF-8 BOM strip
    - Every source line consumed exactly once (debug assertion) — Property 3
    - _Requirements: 1.1, 1.3_
  - [~] 3.2 Implement `ParseMode::PlainText` differences: no sigils (`. @ > ! # ~ [[ ]]` are literal), no title page, merged `INT/EXT.` prefixes, transition only when *not* followed by a non-blank line (else action + `HeuristicGuess`), and a `HeuristicGuess` warning on every heuristically classified element
    - _Requirements: 2.1_
  - [ ]* 3.3 Unit tests: one per mapping-table row, one per unsupported construct (warning emitted, text preserved/dropped per table), CRLF/BOM, unbalanced sigils, multi-line title values, consecutive-caps-lines-are-action, `CUT TO:` false-positive case
    - _Requirements: 1.1, 1.2, 1.3, 2.1_

- [ ] 4. Implement AST → ScreenplayDocument conversion (fountain/mod.rs, import)
  - [~] 4.1 Implement `import_fountain` / `import_plain_text` returning `ImportResult { content_json, title_page, warnings, element_counts }`; emit node JSON in the exact `packages/screenplay-model` shape (`doc`/`schemaVersion`/`content`, `attrs.level` for section headings), inline-mark run parsing with merged adjacent runs and no zero-length runs, `AsAction` → `action`, `Dropped` → node skipped (warning already emitted by parser), empty input → one empty action node + `file was empty` warning
    - _Requirements: 1.1, 1.2, 1.3_
  - [~] 4.2 Implement the node-JSON → AST walker (reverse direction) used by export: mirrors `pdf/parse.rs::walk_node`, preserves `section_heading` and bold/italic/underline marks, defensive `UnknownNode` warning for unrecognized node types
    - _Requirements: 1.4_

- [ ] 5. Implement the Fountain and plain-text exporters (export.rs)
  - [~] 5.1 Implement `export_fountain(content_json, title_page) -> Result<String, Vec<ExportIssue>>`: title-page block first (non-empty keys only), two blank lines before scene headings, forced sigils when the candidate line would re-parse as another element (reuse the classifier on the candidate before emitting), `\\*`/`\\_` escaping of literals, `***bold italic***`, empty character → `@` + warning, control-character sanitization with warning
    - _Requirements: 1.4, 1.3_
  - [~] 5.2 Implement plain-text emission (no sigils): uppercase scene headings/transitions/shots, blank-line separation, `== text ==` for `section_heading`, empty document → title page only / empty file + warning
    - _Requirements: 2.2_

- [ ] 6. Round-trip and no-loss property tests (exit gate for the fountain module)
  - [~] 6.1 Implement proptest generator for supported-subset `ScreenplayDocument` (node types, marks, levels, text without control chars); write `PROPERTY fountain_round_trip` asserting `normalize(import(export(doc))) == normalize(doc)` and zero import warnings (Property P1)
    - **Property P1: Fountain round-trip**
    - **Validates: Requirements 1.1, 1.2, 1.4, 1.5**
  - [~] 6.2 Write `PROPERTY plain_text_import_never_loses_text`: every non-blank source line's text appears in the imported document's node texts, differing classifications carry `HeuristicGuess` warnings (Property P4)
    - **Property P4: Plain-text safety**
    - **Validates: Requirements 2.1, 2.2**
  - [ ]* 6.3 Add a line-accounting property test for P3 (consumed + dropped lines == total) over generated line lists
    - **Property P3: Line accounting**
    - **Validates: Requirement 1.1_

- [~] 7. Checkpoint — fountain module complete
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 8. Title-page persistence: migration and load/save
  - [~] 8.1 Add the `title_page` table migration in `migrations/app/<next>/` exactly per design §Data models (PK `doc_id`, cascade delete, defaults, `updated_at`)
    - _Requirements: 3.1_
  - [~] 8.2 Add `load_title_page` / `save_title_page` in the document service or command layer (upsert on save, loaded with document); `import_fountain_file` writes the row from `TitlePageAst`; `export_fountain_file` reads it
    - _Requirements: 3.1, 3.2_
  - [ ]* 8.3 Unit/integration tests: round-trip of all seven keys, cascade delete removes the row, unknown Fountain keys land in `notes` with `Original key: value` line + warning
    - _Requirements: 3.1, 3.2_

- [ ] 9. Tauri import/export commands (commands/import_export.rs)
  - [~] 9.1 Implement `import_fountain_file` and `import_text_file` per the import sequence: UTF-8 read (hard error with byte offset), pure convert, insert document row + content (schema_version 1, word_count) + `title_page` row, return `{document, element_counts, warnings}`; register in `lib.rs`
    - _Requirements: 1.1, 1.3, 6.2_
  - [~] 9.2 Implement `export_fountain_file` and `export_text_file`: load content + title_page, pure convert, atomic temp+fsync+rename write, return `{output_path, warnings}`
    - _Requirements: 1.4, 2.2, 6.1_
  - [ ]* 9.3 Fixture integration tests under `src-tauri/tests/fixtures/`: `short.fountain` (8 element types + marks), `title-page-full`, `centered.lyrics.notes`, `dual-dialogue`, `page-break`, `unicode`, `empty`, `no-title-page`, `crlf`, `plain-mixed.txt`, `plain-false-cuts.txt` — each paired with expected node JSON snapshot
    - _Requirements: 1.1–1.3, 2.1_

- [ ] 10. Backup module and commands (backup.rs)
  - [~] 10.1 Implement `create_backup`: `<dest>/<name>-backup-<UTC YYYYMMDD-HHMMSS>/` with `VACUUM INTO` on the live pool (bound parameter), byte-copy `project.json`, recursive copy `assets/` + `exports/` (skip symlinks + warn), never copy `backups/` itself, `PRAGMA quick_check` → `sqlite_ok` in `BackupManifest`
    - _Requirements: 4.1_
  - [~] 10.2 Implement `rotate_backups(dir, keep=5)` (lexicographic timestamp sort, per-entry delete failure = warning) and `restore_backup` (refuse existing target, per-entry resolved-path containment check → `PathIssue` warning on escape, validate `project.json` parses before success)
    - _Requirements: 4.2, 4.3_
  - [~] 10.3 Implement `backup_project`, `restore_backup`, `list_backups` commands; wire the automatic open-path backup into `project_service::open_project` (after the single-writer guard, non-fatal on failure)
    - _Requirements: 4.1, 4.2, 4.3_
  - [ ]* 10.4 Unit tests: rotation keeps 5 newest / deletes oldest / ignores non-matching entries; restore refuses existing target; VACUUM failure aborts before file copy and removes the partial dir (Properties P5–P7)
    - _Requirements: 4.1, 4.2, 4.3_

- [ ] 11. Archive module and command (archive.rs)
  - [~] 11.1 Implement `export_archive`: zip whole project dir (skip `backups/`, junk files, symlinks), sorted deterministic entry order, normalized entry timestamps, Deflated, temp file `.<name>.tmp-<uuid>` + fsync + rename, `spawn_blocking` in the command; register `export_project_archive` in `lib.rs`
    - _Requirements: 4.4, 6.3_
  - [ ]* 11.2 Unit tests: two runs produce identical entry-name sequences and content (P9); no partial file at `output_path` on injected failure (P8); symlink and `backups/` exclusion
    - _Requirements: 4.4_

- [~] 12. Checkpoint — backend complete
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 13. Frontend: import flow (ImportDialog, ImportReviewDialog, menu wiring)
  - [~] 13.1 Implement `ImportDialog.tsx`: File > Import menu (Fountain `.fountain,.txt` / Plain text `.txt`) in `WorkspaceTopBar.tsx`, native open dialog, name field defaulting to file stem, calls the import command, opens the review dialog on success
    - _Requirements: 5.1_
  - [~] 13.2 Implement `ImportReviewDialog.tsx`: element summary table from `ElementCounts`, warnings list (kind icon, line number, monospace excerpt), `HeuristicGuess` badges on plain-text heuristics, Keep (navigate to imported doc) / Discard (confirm step, then existing `delete_document`, stay in workspace)
    - _Requirements: 5.1, 2.1_
  - [ ]* 13.3 Component tests: warning list rendering per `WarningKind`, discard confirm flow, heuristic badge shown only for plain-text imports
    - _Requirements: 5.1_

- [ ] 14. Frontend: export dialog extension
  - [~] 14.1 Extend `ExportDialog.tsx`: format selector (PDF / Fountain / Plain text), title-page fields initialized via `load_title_page` and saved via `save_title_page` on export, native save dialog with `.fountain`/`.txt` filter, post-export summary (element count, warning count, path) using the existing toast/status pattern
    - _Requirements: 5.2, 3.2_

- [ ] 15. Frontend: backup panel
  - [~] 15.1 Implement `BackupPanel.tsx` (Settings entry): Back Up Now (destination picker → `backup_project`), Restore Backup (backup dir + restore dir pickers → `restore_backup`), Export Project Archive (`.zip` save dialog → `export_project_archive`), internal backups list from `list_backups` (name, timestamp, size)
    - _Requirements: 5.3, 4.1, 4.3, 4.4_

- [~] 16. Final checkpoint — full milestone
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP — except 6.1/6.2, the fountain round-trip and plain-text no-loss property tests, which are mandatory exit-gate tests.
- Each task references specific requirements for traceability; detailed algorithms live in `design.md`.
- All conversion code stays pure (no I/O, no Tauri) so `cargo test` covers it without a running app.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2"] },
    { "id": 1, "tasks": ["2.1", "2.2"] },
    { "id": 2, "tasks": ["2.3", "3.1"] },
    { "id": 3, "tasks": ["3.2"] },
    { "id": 4, "tasks": ["3.3", "4.1"] },
    { "id": 5, "tasks": ["4.2"] },
    { "id": 6, "tasks": ["5.1"] },
    { "id": 7, "tasks": ["5.2"] },
    { "id": 8, "tasks": ["6.1", "6.2"] },
    { "id": 9, "tasks": ["6.3"] },
    { "id": 10, "tasks": ["7"] },
    { "id": 11, "tasks": ["8.1"] },
    { "id": 12, "tasks": ["8.2"] },
    { "id": 13, "tasks": ["8.3", "9.1"] },
    { "id": 14, "tasks": ["9.2"] },
    { "id": 15, "tasks": ["9.3", "10.1"] },
    { "id": 16, "tasks": ["10.2"] },
    { "id": 17, "tasks": ["10.3"] },
    { "id": 18, "tasks": ["10.4", "11.1"] },
    { "id": 19, "tasks": ["11.2"] },
    { "id": 20, "tasks": ["12"] },
    { "id": 21, "tasks": ["13.1", "14.1"] },
    { "id": 22, "tasks": ["13.2", "15.1"] },
    { "id": 23, "tasks": ["13.3"] },
    { "id": 24, "tasks": ["16"] }
  ]
}
```
