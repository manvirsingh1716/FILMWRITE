# 10 — Phase 1 Implementation Plan

## Guiding rule

Build a usable writer incrementally. Do not build all screens as empty mockups. Each milestone must produce working, testable behavior.

## Milestone 0 — Repository and engineering foundation

Deliver:
- Monorepo initialized with pnpm.
- Tauri 2 + React + TypeScript desktop app.
- Rust toolchain and reproducible setup instructions.
- Strict TypeScript, ESLint, Prettier, rustfmt and Clippy.
- Basic CI.
- Logging and typed error strategy.
- ADR template.
- App launches on the target Linux environment.

Exit gate: clean clone can install dependencies, run tests, and launch the app using documented commands.

## Milestone 1 — Project lifecycle and persistence skeleton

Deliver:
- Project library screen.
- Create/open/close project.
- Project manifest and SQLite database.
- Migrations.
- Document metadata CRUD.
- Local project path selection.
- Error handling for missing/read-only paths.

Exit gate: create a project, close the app, reopen the project, and see it in the library.

## Milestone 2 — Canonical screenplay model and basic editor

Deliver:
- Versioned semantic document schema.
- Tiptap/ProseMirror editor.
- Required screenplay nodes.
- Basic text entry, selection, copy/paste, undo/redo.
- Serialize and deserialize.
- Save/load through Rust persistence boundary.

Exit gate: a screenplay can be written, saved, closed and reopened without changing its semantic structure.

## Milestone 3 — Professional screenplay editing behavior

Deliver:
- Element transitions and keyboard navigation.
- Character autocomplete.
- Scene heading assistance.
- Element conversion menu/shortcuts.
- Find/replace.
- Scene navigator.
- Word count and estimated runtime.
- Focus mode.
- Robust editing tests.

Exit gate: representative writing workflow can be completed keyboard-first without manual formatting of every line.

## Milestone 4 — Page layout and PDF

Deliver:
- Bundled licensed screenplay font.
- Physical page geometry.
- Page renderer and pagination algorithm.
- Dialogue continuation behavior.
- Title page.
- Page numbering.
- Print preview.
- PDF export.

Exit gate: PDF fixture suite passes visual and structural review. Editor page view and PDF output agree.

## Milestone 5 — Import/export interoperability

Deliver:
- Fountain import/export.
- Plain-text import/export.
- FDX import/export for the documented subset, if validated.
- Project backup/export.
- Conversion warnings and error reporting.

Exit gate: round-trip tests pass for supported constructs; unsupported constructs are reported without silent data loss.

## Milestone 6 — Writing workspace polish

Deliver:
- Final project/document navigation.
- Light/dark themes.
- Settings.
- Save status and recovery UX.
- Manual/automatic backups.
- Accessibility audit.
- Performance tuning.
- Packaging and release documentation.

Exit gate: all P0 acceptance criteria in `02_PHASE1_REQUIREMENTS.md` pass.

## Work management

Break each milestone into small issues. Each issue should:
- Have one clear responsibility.
- State exact acceptance criteria.
- Identify affected modules.
- Identify required tests.
- Avoid unrelated refactoring.

Do not start a later milestone while a data-loss, schema, or core editor correctness defect remains in an earlier milestone.

## Recommended first vertical slice

The first end-to-end slice should be:
1. Launch desktop app.
2. Create local project.
3. Create screenplay.
4. Type scene heading, action, character and dialogue.
5. Save.
6. Close application.
7. Reopen project.
8. Confirm content and element types survived.

Only after this works should the team invest heavily in visual polish.
