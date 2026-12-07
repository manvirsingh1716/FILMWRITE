# Implementation Plan: Milestone 2 — Canonical Screenplay Model and Basic Editor

## Overview

Implement the core editing capability of FRAMEWRIGHT: a semantic screenplay editor built on Tiptap 3 / ProseMirror, backed by a versioned document model persisted in SQLite. The work is ordered so each task builds directly on the previous one — domain types first, then the Rust backend, then the TypeScript editor packages, and finally the React integration.

## Tasks

- [x] 1. Add SQLite migration for screenplay content storage
  - Create `apps/desktop/src-tauri/migrations/project/002_add_document_content.sql`
  - Add `ALTER TABLE documents ADD COLUMN content TEXT;`
  - Add `ALTER TABLE documents ADD COLUMN schema_version INTEGER NOT NULL DEFAULT 1;`
  - Migration is additive only: existing rows get `content = NULL`, `schema_version = 1`
  - _Requirements: Rust backend — SQLite Migration_

- [x] 2. Add `DocumentContent` domain type and `DocumentRow` to Rust domain layer
  - Edit `apps/desktop/src-tauri/src/domain/document.rs`
  - Add `DocumentContent { content: Option<String>, schema_version: u32 }` with `Serialize`/`Deserialize`
  - Add internal `DocumentRow` struct (includes `content` and `schema_version` fields) for DB queries — not serialized over IPC
  - _Requirements: Rust backend — Domain Type Update_

- [ ] 3. Implement `save_document_content` and `get_document_content` in `project_db`
  - Edit `apps/desktop/src-tauri/src/infrastructure/project_db.rs`
  - Add `save_document_content(pool, doc_id, content_json, word_count, page_count, updated_at)` — UPDATE query binding all five values
  - Add `get_document_content(pool, doc_id) -> Result<Option<(Option<String>, u32)>, AppError>` — SELECT content + schema_version
  - Add `#[tokio::test]` tests in the same file:
    - [ ]* 3.1 Test `save_document_content` persists content and updates `updated_at`
    - [ ]* 3.2 Test `get_document_content` returns `None` content for a new (NULL) document
    - [ ]* 3.3 Test round-trip: save then load returns identical `content_json`
    - [ ]* 3.4 Test `word_count` and `page_count` are updated correctly after save
  - _Requirements: Rust backend — `project_db` additions_

- [x] 4. Implement `DocumentService::save_document` and `load_document`
  - Edit `apps/desktop/src-tauri/src/application/document_service.rs`
  - Add `save_document(project_id, doc_id, content_json, word_count, page_count)` — validates inputs, calls `project_db::save_document_content`, returns updated `Document`
  - Add `load_document(project_id, doc_id)` — calls `project_db::get_document_content`, verifies `doc_id` belongs to `project_id` via existing `get_document`, returns `DocumentContent`; returns `AppError::NotFound` if doc not in project
  - Validation: `content_json` non-empty, length ≤ 50 MB
  - _Requirements: Rust backend — `DocumentService` additions_

- [x] 5. Add `save_document` and `load_document` Tauri commands
  - Edit `apps/desktop/src-tauri/src/commands/document.rs`
  - Add `SaveDocumentRequest` and `LoadDocumentRequest` structs with `Deserialize`
  - Implement `#[tauri::command] async fn save_document(...)` and `load_document(...)` following existing command patterns (UUID parse → service call → return)
  - Register both commands in `apps/desktop/src-tauri/src/lib.rs` `invoke_handler` list
  - _Requirements: Rust backend — New Tauri Commands_

- [x] 6. Add document IPC schemas to `shared-contracts`
  - Create `packages/shared-contracts/src/ipc/documents.ts`
  - Add `SaveDocumentRequestSchema` / `SaveDocumentRequest` using Zod (matches `SaveDocumentRequest` Rust struct field names)
  - Add `DocumentContentSchema` / `DocumentContent` with nullable `content` string and integer `schema_version`
  - Add `LoadDocumentRequestSchema` / `LoadDocumentRequest`
  - Export all new types from `packages/shared-contracts/src/ipc/index.ts`
  - _Requirements: IPC Contracts_

- [ ] 7. Implement `screenplay-model` domain types and utilities
  - Edit `packages/screenplay-model/src/index.ts` (or add `src/types.ts`, `src/wordCount.ts`, `src/factory.ts` and re-export from `index.ts`)
  - Add `CURRENT_SCHEMA_VERSION = 1`
  - Add `ScreenplayNodeType` union type (all 9 node names)
  - Add `ScreenplayTextMark`, `ScreenplayTextNode`, `ScreenplayElementNode`, `ScreenplayDocument` interfaces exactly as specified in design
  - Add `wordCount(doc: ScreenplayDocument): number` — splits on `/\s+/`, filters empty strings, sums across all text nodes
  - Add `createEmptyScreenplay(): ScreenplayDocument` — returns a document with one `scene_heading` using `crypto.randomUUID()` for `id` and `sceneId`
  - [ ]* 7.1 Write unit tests (Vitest) for `wordCount`:
    - `wordCount` of empty doc equals 0
    - `wordCount` of doc with known text matches expected integer
    - **Property 4: Word count non-negativity** — arbitrary docs always return `>= 0`
    - **Validates: Property 4**
  - [ ]* 7.2 Write unit tests for `createEmptyScreenplay`:
    - **Property 5: Empty document well-formedness** — `schemaVersion`, `content.length`, `content[0].type`, valid UUIDs
    - **Validates: Property 5**
    - Two calls produce different UUIDs
  - _Requirements: `ScreenplayDocument` domain type, `wordCount`, `createEmptyScreenplay`_

- [x] 8. Install Tiptap 3 dependencies in `screenplay-editor` and `desktop`
  - In `packages/screenplay-editor/package.json`: add `@tiptap/core`, `@tiptap/extension-text`, `@tiptap/extension-bold`, `@tiptap/extension-italic`, `@tiptap/extension-underline`, `@tiptap/extension-hard-break` as dependencies; add `@framewright/screenplay-model` as a workspace dependency
  - In `apps/desktop/package.json`: add `@tiptap/react`, `@framewright/screenplay-editor` as a workspace dependency
  - Do **not** install `@tiptap/starter-kit`
  - Run `pnpm install` from workspace root; verify `pnpm-lock.yaml` is updated
  - _Requirements: Dependencies_

- [x] 9. Implement the `ScreenplayDocument` root node extension
  - Create `packages/screenplay-editor/src/extensions/ScreenplayDocument.ts`
  - `Node.create({ name: 'screenplay', topNode: true, content: 'block+' })` — replaces Tiptap's built-in `Document` extension
  - Export from `packages/screenplay-editor/src/index.ts`
  - _Requirements: ProseMirror Schema — `ScreenplayDocument` extension_

- [ ] 10. Implement `SceneHeadingExtension`
  - Create `packages/screenplay-editor/src/extensions/SceneHeadingExtension.ts`
  - `name: 'scene_heading'`, `group: 'block'`, `content: 'inline*'`, `defining: true`
  - Attrs: `id` (default `() => crypto.randomUUID()`), `sceneId` (default `() => crypto.randomUUID()`)
  - `parseHTML` / `renderHTML` using `data-type="scene_heading"`
  - `addKeyboardShortcuts`: Enter → insert `action` after; Shift+Enter → `setHardBreak`; Tab → no-op (`return false`); Backspace at start → no-op if first node, else convert to `action`; apply empty-block-to-action rule on Enter
  - Export from `packages/screenplay-editor/src/index.ts`
  - [ ]* 10.1 Write Vitest unit tests (headless Tiptap editor):
    - Enter produces `action` node after
    - Enter in empty block converts to `action` (not insert)
    - New `scene_heading` created by Enter has fresh non-empty UUIDs for `id` and `sceneId`
    - Attrs are preserved after programmatic `setContent`
  - _Requirements: `SceneHeadingExtension` keyboard behavior_

- [ ] 11. Implement `ActionExtension`
  - Create `packages/screenplay-editor/src/extensions/ActionExtension.ts`
  - `name: 'action'`, `group: 'block'`, `content: 'inline*'`, no attrs
  - `addKeyboardShortcuts`: Enter → standard split (two `action` nodes); Shift+Enter → `setHardBreak`; Tab → convert to `character` (assign new `id` UUID); Shift+Tab → no-op; Backspace at start → `joinBackward` if previous is `action`, else convert to `action`; apply empty-block-to-action rule on Enter
  - Export from `packages/screenplay-editor/src/index.ts`
  - [ ]* 11.1 Write Vitest unit tests:
    - Enter splits into two `action` nodes
    - Tab converts to `character` with a valid UUID `id`
    - Backspace at start merges with previous `action`
  - _Requirements: `ActionExtension` keyboard behavior_

- [ ] 12. Implement `CharacterExtension`
  - Create `packages/screenplay-editor/src/extensions/CharacterExtension.ts`
  - `name: 'character'`, `group: 'block'`, `content: 'inline*'`
  - Attrs: `id` (default `() => crypto.randomUUID()`), `characterId` (default `null`)
  - `addKeyboardShortcuts`: Enter → insert `dialogue` after; Shift+Enter → `setHardBreak`; Tab → convert to `parenthetical`; Shift+Tab → convert to `action`; Backspace at start → merge with previous `dialogue` or convert to `action`; apply empty-block-to-action rule on Enter
  - Export from `packages/screenplay-editor/src/index.ts`
  - [ ]* 12.1 Write Vitest unit tests:
    - Enter inserts `dialogue` after
    - Tab converts to `parenthetical`
    - Shift+Tab converts to `action`
  - _Requirements: `CharacterExtension` keyboard behavior_

- [ ] 13. Implement `DialogueExtension`
  - Create `packages/screenplay-editor/src/extensions/DialogueExtension.ts`
  - `name: 'dialogue'`, `group: 'block'`, `content: 'inline*'`, no attrs
  - `addKeyboardShortcuts`: Enter at end → insert `character` after; Enter in middle → standard split (both nodes stay `dialogue`); Shift+Enter → `setHardBreak`; Tab → convert to `action`; Backspace at start → merge into previous `character` node; apply empty-block-to-action rule on Enter
  - Export from `packages/screenplay-editor/src/index.ts`
  - [ ]* 13.1 Write Vitest unit tests:
    - Enter at end inserts `character` after
    - Enter in middle splits into two `dialogue` nodes
    - Tab converts to `action`
    - Backspace at start merges into previous `character`
  - _Requirements: `DialogueExtension` keyboard behavior_

- [ ] 14. Implement `ParentheticalExtension`, `TransitionExtension`, `ShotExtension`, `SectionHeadingExtension`
  - Create one file per extension in `packages/screenplay-editor/src/extensions/`
  - `ParentheticalExtension`: Enter → insert `dialogue` after; Tab → convert to `dialogue`; Shift+Tab → convert to `character`; Backspace at start → merge into previous `dialogue`; apply empty-block-to-action rule on Enter
  - `TransitionExtension`: Enter → insert `scene_heading` after; Tab → no-op; apply empty-block-to-action rule on Enter
  - `ShotExtension`: Enter → insert `action` after; Tab → no-op; apply empty-block-to-action rule on Enter
  - `SectionHeadingExtension`: attrs `level: 1 | 2 | 3` (default 1); Enter → insert `action` after; Tab → no-op; apply empty-block-to-action rule on Enter
  - Export all four from `packages/screenplay-editor/src/index.ts`
  - [ ]* 14.1 Write Vitest unit tests for each extension's Enter and Tab behavior (one test per rule)
  - _Requirements: Remaining extension keyboard behaviors_

- [x] 15. Checkpoint — Verify extension compilation and keyboard tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 16. Implement the serializer and deserializer in `screenplay-editor`
  - Create `packages/screenplay-editor/src/serializer.ts`
  - `serialize(pmJson: JSONContent): ScreenplayDocument` — adds `schemaVersion`, validates required attrs on `scene_heading` (id, sceneId) and `section_heading` (level), throws `SerializationError` on unknown node types or failed validation
  - `deserialize(doc: ScreenplayDocument): JSONContent` — checks `schemaVersion <= CURRENT_SCHEMA_VERSION`, throws `UnknownSchemaVersionError` if not, maps back to ProseMirror JSON
  - Define `SerializationError` and `UnknownSchemaVersionError` as named error classes
  - Create `packages/screenplay-editor/src/__fixtures__/basic_screenplay.json` — canonical fixture with all 8 element types, known text, and known UUIDs
  - Export `serialize`, `deserialize`, `SerializationError`, `UnknownSchemaVersionError` from `packages/screenplay-editor/src/index.ts`
  - [ ]* 16.1 Write Vitest unit tests:
    - **Property 1: Serialization round-trip identity** — `deserialize(serialize(pmDoc))` deep-equals `pmDoc`; `serialize(deserialize(doc))` deep-equals `doc`
    - **Validates: Property 1**
    - **Property 2: Stable-ID preservation** — scene_heading `id` and `sceneId` unchanged through serialize
    - **Validates: Property 2**
    - `serialize` throws `SerializationError` on unknown node type
    - `deserialize` throws `UnknownSchemaVersionError` when `schemaVersion > CURRENT_SCHEMA_VERSION`
    - Round-trip using `basic_screenplay.json` fixture
  - _Requirements: Serialization algorithm, Properties 1 and 2_

- [x] 17. Add save-status state to `projectStore`
  - Edit `apps/desktop/src/stores/projectStore.ts`
  - Add `SaveStatus` type: `'idle' | 'saving' | 'saved' | 'error'`
  - Add state fields: `saveStatus: SaveStatus`, `retrySave: (() => Promise<void>) | null`
  - Add actions: `setSaveStatus(status: SaveStatus)`, `setRetrySave(fn: (() => Promise<void>) | null)`
  - Initial values: `saveStatus: 'idle'`, `retrySave: null`
  - Export `SaveStatus` type from `apps/desktop/src/stores/index.ts`
  - _Requirements: Save-status state (design — React Component Tree Update)_

- [ ] 18. Update `WorkspaceTopBar` to show save status
  - Edit `apps/desktop/src/features/workspace/WorkspaceTopBar.tsx`
  - Read `saveStatus` and `retrySave` from `useProjectStore`
  - Render `<SaveStatusIndicator>` in the right slot of the header (after the spacer `div`)
  - _Requirements: `WorkspaceTopBar` integration with `SaveStatusIndicator`_

- [x] 19. Implement `SaveStatusIndicator` component
  - Create `apps/desktop/src/features/screenplay/SaveStatusIndicator.tsx`
  - Props: `status: SaveStatus`, `onRetry: () => void`
  - Render rules per design: idle → invisible; saving → "Saving…"; saved → "Saved" (auto-hide after 3 s via `setTimeout`); error → "Save failed — Retry" button
  - Wrap in `<span aria-live="polite">` for screen-reader announcements
  - _Requirements: `SaveStatusIndicator` component_

- [ ] 20. Implement `useAutosave` hook
  - Create `apps/desktop/src/features/screenplay/useAutosave.ts`
  - Accepts `content: JSONContent | null` and `options: UseAutosaveOptions` (`projectId`, `docId`, `debounceMs = 1500`, `maxIntervalMs = 10000`)
  - Returns `{ saveStatus, flushNow, retrySave }`
  - Debounce: cancel+reset timer on each content change; fire after `debounceMs` of inactivity
  - Max interval: track `lastSaveAttempt`; if elapsed > `maxIntervalMs`, fire immediately on next content change
  - In-flight buffering: if save in-flight when new content arrives, buffer as `pendingContent`; re-trigger after in-flight completes
  - `flushNow`: cancel debounce, invoke immediately, await completion
  - `retrySave`: re-send last `pendingContent` immediately
  - Failed saves: set `saveStatus = 'error'`, never discard `pendingContent`
  - Calls `setSaveStatus` on `projectStore` on every status transition
  - `content === null` suppresses all save calls
  - [ ]* 20.1 Write Vitest + `@testing-library/react` tests:
    - Debounce fires after 1 500 ms of inactivity
    - Max interval fires after 10 000 ms with continuous input
    - `flushNow` bypasses debounce
    - **Property 6: Autosave content retention on failure** — failed invoke leaves `pendingContent` intact; `retrySave` re-sends it
    - **Validates: Property 6**
    - `content === null` suppresses save calls
  - _Requirements: `useAutosave` hook, Property 6_

- [x] 21. Implement `ScreenplayEditor` component
  - Create `apps/desktop/src/features/screenplay/ScreenplayEditor.tsx`
  - Props: `projectId: string`, `document: DocumentMetadata`
  - Build `useEditor` with all 11 extensions (`ScreenplayDocument`, 8 element extensions, `Text`, `Bold`, `Italic`, `Underline`) — no `StarterKit`
  - `useEffect([document.id])`: call `invoke('load_document', ...)`, deserialize result (or `createEmptyScreenplay()` when `content` is null), `editor.commands.setContent(pmDoc, false)`; on cleanup call `flushNow()`
  - Load states: `loading` → spinner inside page container; `error` → inline retry; `ready` → `<EditorContent editor={editor} />`
  - Wire `useAutosave` via `onUpdate: ({ editor }) => setContent(editor.getJSON())`
  - Call `setRetrySave` on `projectStore` when `retrySave` function reference changes
  - _Requirements: `ScreenplayEditor` component_

- [x] 22. Mount `ScreenplayEditor` in `WorkspaceShell` and add screenplay CSS
  - Edit `apps/desktop/src/features/workspace/WorkspaceShell.tsx`
  - Replace the placeholder `<p>Editor coming in Milestone 2…</p>` block with `<ScreenplayEditor projectId={activeProject.id} document={activeDocument} />`
  - Add screenplay element CSS to `apps/desktop/src/styles/globals.css` (or a new `screenplay-editor.css` imported from `globals.css`):
    - `.ProseMirror [data-type="scene_heading"]`, `.ProseMirror [data-type="action"]`, etc. per design CSS section
    - Define CSS custom properties: `--screenplay-character-indent`, `--screenplay-dialogue-indent`, `--screenplay-dialogue-right`, `--screenplay-paren-indent`, `--screenplay-paren-right`
  - _Requirements: `WorkspaceShell` wiring, CSS styling_

- [ ] 23. Final checkpoint — Full integration verified
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP
- Each task references specific design sections for traceability
- The Rust tasks (1–5) must be done before the IPC contract and integration tasks
- Tiptap dependencies (task 8) must be installed before any extension implementation
- Property tests use the property numbers defined in the design's "Correctness Properties" section
- The `basic_screenplay.json` fixture (task 16) is shared between TypeScript serializer tests and future Rust round-trip tests

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2"] },
    { "id": 2, "tasks": ["3.1", "3.2", "3.3", "3.4"] },
    { "id": 3, "tasks": ["4"] },
    { "id": 4, "tasks": ["5", "6", "7.1", "7.2"] },
    { "id": 5, "tasks": ["8"] },
    { "id": 6, "tasks": ["9"] },
    { "id": 7, "tasks": ["10.1", "11.1", "12.1", "13.1", "14.1"] },
    { "id": 8, "tasks": ["15"] },
    { "id": 9, "tasks": ["16.1"] },
    { "id": 10, "tasks": ["17"] },
    { "id": 11, "tasks": ["18", "19", "20.1"] },
    { "id": 12, "tasks": ["21"] },
    { "id": 13, "tasks": ["22"] },
    { "id": 14, "tasks": ["23"] }
  ]
}
```
