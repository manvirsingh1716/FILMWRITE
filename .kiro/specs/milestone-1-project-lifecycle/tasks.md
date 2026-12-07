# Implementation Plan: Milestone 1 — Project Lifecycle and Persistence

## Overview

This plan builds the project library screen, create/open/close project flow, SQLite persistence layer, and document CRUD for FRAMEWRIGHT. Work is ordered by dependency: shared types first, then the Rust infrastructure layer, then the application services, then Tauri commands, then the React frontend, and finally wiring everything together.

The language for Rust tasks is Rust + SQLx; the language for frontend tasks is TypeScript + React.

## Tasks

- [x] 1. Add SQLite migration files
  - Create `src-tauri/migrations/app/001_initial_schema.sql` with the `recent_projects` table DDL (WAL mode, foreign keys, index on `last_opened_at DESC`)
  - Create `src-tauri/migrations/project/001_initial_schema.sql` with the `project_meta` and `documents` table DDL plus both indexes
  - Exact DDL is specified in the design document's "SQLite DDL" section
  - _Requirements: design §"SQLite DDL"_

- [x] 2. Implement shared-contracts IPC types
  - [x] 2.1 Create `packages/shared-contracts/src/ipc/projects.ts`
    - Write Zod schemas and inferred TypeScript types for `ProjectMetadataSchema`, `RecentProjectSchema`, and `DocumentMetadataSchema` exactly as specified in the design
    - Export all three schemas and their inferred types
    - _Requirements: design §"IPC Contract Types"_

  - [ ]* 2.2 Write unit tests for IPC schemas
    - Test that each schema accepts a valid object and rejects objects with missing fields, wrong UUID format, bad datetime strings, and out-of-range values
    - Place tests in `packages/shared-contracts/src/ipc/projects.test.ts`
    - _Requirements: design §"TypeScript unit tests"_

  - [x] 2.3 Export new schemas from `packages/shared-contracts/src/ipc/index.ts` and `src/index.ts`
    - Add `export * from './projects.js'` to `ipc/index.ts`
    - Verify `packages/shared-contracts/src/index.ts` already re-exports from `ipc/index.ts`
    - _Requirements: design §"Modified files"_

- [x] 3. Implement Rust domain types
  - Create `src-tauri/src/domain/project.rs` with `Project`, `Document`, and `RecentProject` structs exactly as specified in the design (pure types, no SQLx derives, no Tauri derives)
  - Update `src-tauri/src/domain/mod.rs` to declare and re-export the `project` submodule
  - _Requirements: design §"Rust Domain Types"_

- [x] 4. Implement app-level database infrastructure
  - Create `src-tauri/src/infrastructure/app_db.rs`
    - `open_app_db(path)` — opens an `SqlitePool`, runs `migrations/app/` migrations, returns the pool
    - `upsert_recent_project(pool, id, name, path, last_opened_at)` — INSERT OR REPLACE into `recent_projects`
    - `list_recent_projects(pool)` — SELECT ordered by `last_opened_at DESC` LIMIT 20, returns `Vec<RecentProject>`
    - `prune_recent_projects(pool, limit)` — DELETE rows beyond the limit ordered by `last_opened_at DESC`
    - `remove_from_recent(pool, path)` — DELETE WHERE path = ?
  - Update `src-tauri/src/infrastructure/mod.rs` to declare the `app_db` submodule
  - _Requirements: design §"App-Level Database", §"Testable Invariants" (2, 3, 4)_

- [x] 5. Implement project-level database infrastructure
  - Create `src-tauri/src/infrastructure/project_db.rs`
    - `open_project_db(path)` — opens an `SqlitePool` with WAL mode, runs `migrations/project/` migrations, returns the pool
    - `insert_project_meta(pool, key, value)` and `get_project_meta(pool, key)` — kv read/write on `project_meta`
    - `insert_document(pool, doc)`, `update_document_name(pool, project_id, doc_id, new_name, updated_at)`, `delete_document(pool, project_id, doc_id)`, `list_documents(pool, project_id)` — CRUD on `documents` table ordered by `updated_at DESC`
    - `get_document(pool, project_id, doc_id)` — SELECT by id; returns `Err(AppError::NotFound)` if missing
  - Update `src-tauri/src/infrastructure/mod.rs` to declare the `project_db` submodule
  - _Requirements: design §"Per-Project Database", §"Testable Invariants" (9–14, 17)_

- [x] 6. Implement filesystem infrastructure
  - [x] 6.1 Create `src-tauri/src/infrastructure/fs.rs`
    - Implement `sanitize_project_name(name)` — apply the seven-step sanitization rules from the design; return `Err(AppError::Validation)` for unsafe inputs
    - Implement `create_project_directory(project_path)` — create the full tree: root dir + `assets/references/`, `exports/`, `backups/`
    - Implement `write_project_manifest(project_path, manifest)` — serialize and write `project.json`
    - Implement `read_project_manifest(project_path)` — read and deserialize `project.json`; return `Err(AppError::NotFound)` if absent
    - Update `src-tauri/src/infrastructure/mod.rs` to declare the `fs` submodule
    - Add `tempfile` to `[dev-dependencies]` in `src-tauri/Cargo.toml`
    - _Requirements: design §"Project Filesystem Layout", §"Project Name Sanitization Rules", §"Testable Invariants" (7, 15, 16)_

  - [ ]* 6.2 Write unit tests for `sanitize_project_name`
    - Table-driven tests: empty string, path traversal (`../foo`), null byte, only-dots (`.`, `..`), long name > 100 bytes, Unicode name, name with slashes, valid name round-trip
    - Covers Property 7
    - **Property 7: Sanitization safety**
    - **Validates: Property 7**
    - _Requirements: design §"Rust unit tests", Property 7_

- [x] 7. Implement `AppState` and application state management
  - Create `src-tauri/src/application/app_state.rs` with the `OpenProject` struct and `AppState` struct exactly as specified in the design
  - Implement all four methods: `get_project_pool`, `is_project_open_by_path`, `register_open_project`, `close_project`
  - Update `src-tauri/src/application/mod.rs` to declare and re-export `app_state`
  - _Requirements: design §"AppState: Managed State in Tauri"_

- [x] 8. Implement `ProjectService`
  - [x] 8.1 Create `src-tauri/src/application/project_service.rs`
    - Define the `ProjectService` trait with the five methods from the design
    - Implement `create_project`: name sanitization → directory creation → `project.json` write → project DB open + migrate → seed `project_meta` → upsert in `app_db` → prune → register in `AppState` → return `ProjectMetadata`
    - Implement `open_project`: existence checks → `project.json` read → project DB open + migrate → read authoritative name from SQLite → upsert in `app_db` → prune → register in `AppState` → return `ProjectMetadata`
    - Implement `close_project`: remove from `AppState::open_projects`, close pool
    - Implement `list_recent_projects`: delegate to `app_db::list_recent_projects`
    - Implement `remove_from_recent`: delegate to `app_db::remove_from_recent`
    - Update `src-tauri/src/application/mod.rs` to declare `project_service`
    - _Requirements: design §"Application Service: project_service.rs", §"Testable Invariants" (1–8, 10, 15)_

  - [ ]* 8.2 Write integration tests for `ProjectService::create_project`
    - Use `tempfile::TempDir`; verify: directory structure exists, `project.json` is valid JSON with required fields, `project.sqlite` exists with WAL mode, one entry in `list_recent_projects`
    - Test failed creation leaves no directory (Property 10)
    - **Property 10: Failed creation atomicity**
    - **Validates: Properties 1, 10, 15, 16**
    - _Requirements: design §"Integration tests", Properties 1, 10, 15, 16_

  - [ ]* 8.3 Write property test for recent-list path uniqueness and bound
    - Property 2: opening the same project multiple times must not produce duplicate path entries
    - Property 3: `list_recent_projects` never returns more than 20 entries regardless of how many projects are created
    - **Property 2: Recent list path uniqueness**
    - **Property 3: Recent list bound**
    - **Validates: Properties 2, 3**
    - _Requirements: design §"Correctness Properties"_

  - [ ]* 8.4 Write integration test for project ID immutability
    - Create project, record `id`, close, reopen, assert returned `id` matches
    - **Property 1: Project ID immutability**
    - **Validates: Property 1**
    - _Requirements: design §"Correctness Properties"_

  - [ ]* 8.5 Write integration test for SQLite authority over project.json
    - Manually overwrite `project.json` with a different name, call `open_project`, assert the returned name matches `project_meta` not `project.json`
    - **Property 9: SQLite authority over project.json**
    - **Validates: Property 9**
    - _Requirements: design §"Correctness Properties"_

- [x] 9. Implement `DocumentService`
  - [x] 9.1 Create `src-tauri/src/application/document_service.rs`
    - Define the `DocumentService` trait with the four methods from the design
    - Implement `create_document`: validate name (non-empty, ≤ 200 chars) → get pool from `AppState` → INSERT into `documents` → return `DocumentMetadata`
    - Implement `rename_document`: validate name → get pool → `get_document` (return `NotFound` if absent) → UPDATE with new name and `updated_at = now()` → return updated `DocumentMetadata`
    - Implement `delete_document`: get pool → hard DELETE from `documents`
    - Implement `list_documents`: SELECT ordered by `updated_at DESC`
    - Update `src-tauri/src/application/mod.rs` to declare `document_service`
    - _Requirements: design §"Application Service: document_service.rs", §"Testable Invariants" (9–14)_

  - [ ]* 9.2 Write unit tests for `DocumentService` using in-memory SQLite
    - `create_document("")` returns `AppError::Validation` (Property 5)
    - `create_document("x".repeat(201))` returns `AppError::Validation` (Property 5)
    - `rename_document` with unknown `doc_id` returns `AppError::NotFound` (invariant 14)
    - `rename_document` advances `updated_at` (Property 6)
    - Deleted document ID never reappears in `list_documents` (Property 4)
    - `list_documents` returns results ordered by `updated_at DESC` (invariant 13)
    - **Property 4: Document ID non-reuse**
    - **Property 5: Document name validation completeness**
    - **Property 6: Updated_at monotonicity**
    - **Validates: Properties 4, 5, 6**
    - _Requirements: design §"Rust unit tests", Properties 4, 5, 6_

- [x] 10. Checkpoint — Rust backend compiles and tests pass
  - Ensure `cargo test` passes for all units in `infrastructure/` and `application/`
  - Ensure `cargo clippy` reports no errors
  - Ask the user if any questions arise before proceeding to Tauri commands

- [x] 11. Implement Tauri command handlers
  - [x] 11.1 Create `src-tauri/src/commands/project.rs`
    - Implement the five commands: `create_project`, `open_project`, `close_project`, `list_recent_projects`, `remove_from_recent`
    - Each command validates inputs, delegates to `ProjectService`, and maps errors; no business logic in commands
    - _Requirements: design §"commands/project.rs"_

  - [x] 11.2 Create `src-tauri/src/commands/document.rs`
    - Implement the four commands: `create_document`, `rename_document`, `delete_document`, `list_documents`
    - Each command validates and parses UUIDs, delegates to `DocumentService`
    - _Requirements: design §"commands/document.rs"_

  - [x] 11.3 Update `src-tauri/src/commands/mod.rs` to declare and re-export `project` and `document` submodules
    - Keep the existing `ping` command intact
    - _Requirements: design §"Modified files"_

- [x] 12. Wire `AppState` and new commands into `lib.rs`
  - Update `src-tauri/src/lib.rs` to add `.setup()` block: get `app_data_dir`, create it if missing, call `app_db::open_app_db`, construct `AppState`, call `app.manage(state)`
  - Add all nine new commands to `tauri::generate_handler![]` alongside the existing `ping`
  - Add `tauri_plugin_dialog::init()` and `tauri_plugin_fs::init()` if not already present (they are, per existing M0 `lib.rs`)
  - _Requirements: design §"lib.rs Updates"_

- [x] 13. Update Tauri capabilities
  - Replace the contents of `src-tauri/capabilities/default.json` with the updated capability JSON from the design that adds `fs:allow-read`, `fs:allow-write`, `fs:allow-create`, `fs:allow-mkdir`, `fs:allow-exists`, `dialog:allow-open`, `dialog:allow-save`
  - _Requirements: design §"Capability File Updates"_

- [x] 14. Checkpoint — full Rust build succeeds
  - Run `cargo build` for the `src-tauri` crate; resolve any compilation errors
  - Confirm `tauri::generate_handler![]` lists all 10 commands without errors
  - Ask the user if any questions arise before proceeding to the frontend

- [x] 15. Implement frontend IPC wrapper additions
  - Extend `apps/desktop/src/lib/tauri.ts` with the typed wrappers for all 9 new commands as specified in the design: `createProject`, `openProject`, `closeProject`, `listRecentProjects`, `removeFromRecent`, `createDocument`, `renameDocument`, `deleteDocument`, `listDocuments`
  - Use the `invokeCommand` helper pattern from the design for commands that return validated data; use bare `invoke` for `void` commands
  - Import schemas from `@framewright/shared-contracts`
  - _Requirements: design §"lib/tauri.ts additions"_

- [x] 16. Implement Zustand project store
  - [x] 16.1 Create `apps/desktop/src/stores/projectStore.ts`
    - Implement `useProjectStore` with `ProjectState` interface exactly as specified in the design
    - Implement all four actions: `openProject`, `closeProject`, `setDocuments`, `setActiveDocument`
    - _Requirements: design §"Zustand Store"_

  - [ ]* 16.2 Write unit tests for `useProjectStore`
    - Test each action's state transition: `openProject` sets `activeProject` and clears documents and `activeDocumentId`; `closeProject` resets all three; `setDocuments` updates only `documents`; `setActiveDocument` updates only `activeDocumentId`
    - _Requirements: design §"TypeScript unit tests"_

- [x] 17. Implement TanStack Query hooks
  - Create `apps/desktop/src/features/projects/hooks.ts` with all eight hooks as specified in the design: `useRecentProjects`, `useDocuments`, `useCreateDocument`, `useRenameDocument`, `useDeleteDocument`, `useCreateProject`
  - Export `RECENT_PROJECTS_KEY` and `DOCUMENTS_KEY` query key factories
  - _Requirements: design §"TanStack Query Hooks"_

- [x] 18. Implement `AppRouter`
  - Create `apps/desktop/src/app/AppRouter.tsx`
  - Read `activeProject` from `useProjectStore`; render `WorkspaceShell` when non-null, otherwise render `ProjectLibraryScreen`
  - _Requirements: design §"Zustand Store — Routing integration"_

- [x] 19. Implement the project library screen
  - [x] 19.1 Create `apps/desktop/src/features/projects/RecentProjectsList.tsx`
    - Render loading, empty, and error states
    - Render up to 20 `RecentProjectCard` items; each card shows name, truncated path, relative last-opened time
    - Each card has a "Remove from list" button that calls `removeFromRecent` and invalidates `RECENT_PROJECTS_KEY`
    - _Requirements: design §"RecentProjectsList component"_

  - [x] 19.2 Create `apps/desktop/src/features/projects/CreateProjectModal.tsx`
    - Controlled name input and location display populated via `dialog:allow-open` Tauri folder picker
    - Submit button disabled when name is empty or location is not set
    - Inline validation error display on mutation failure
    - On success, call `onCreated(project)` prop
    - _Requirements: design §"CreateProjectModal component"_

  - [ ]* 19.3 Write component tests for `CreateProjectModal`
    - Renders both fields; submit is disabled when name is empty; calls mutation on valid submit; shows inline error on failure
    - Use Vitest + React Testing Library; mock `invoke` and the Tauri dialog plugin
    - _Requirements: design §"React component tests"_

  - [x] 19.4 Create `apps/desktop/src/features/projects/ProjectLibraryScreen.tsx`
    - Render `LibraryHeader`, `LibraryActions` (New Project + Open Project buttons), and `RecentProjectsList`
    - "New Project" opens `CreateProjectModal`; `onCreated` calls `useProjectStore.openProject` and routes to workspace
    - "Open Project" calls the Tauri folder-picker dialog, then calls `openProject(path)`, then `useProjectStore.openProject` on success
    - _Requirements: design §"ProjectLibraryScreen component"_

  - [ ]* 19.5 Write component tests for `ProjectLibraryScreen`
    - Renders empty state; renders recent project list from mocked `useRecentProjects`; calls `openProject` when a card is clicked
    - _Requirements: design §"React component tests"_

- [x] 20. Implement the workspace shell
  - [x] 20.1 Create `apps/desktop/src/features/workspace/WorkspaceTopBar.tsx`
    - Display project name (from `useProjectStore`) and a placeholder document name
    - Show a placeholder `SaveStatusBadge` ("—")
    - Include a "Back to Library" / "Close Project" button that calls `closeProject` IPC then `useProjectStore.closeProject()`
    - _Requirements: design §"WorkspaceShell component", §"WorkspaceTopBar"_

  - [x] 20.2 Create `apps/desktop/src/features/workspace/DocumentListPanel.tsx`
    - Fetch documents with `useDocuments(projectId)`
    - "New Screenplay" button: `useCreateDocument` mutation with a default name
    - Each `DocumentItem` is clickable (sets `activeDocumentId`) and supports double-click / F2 for inline rename
    - Context menu (or icon button) exposes Rename and Delete actions
    - Delete action opens `DeleteDocumentConfirmDialog` before calling `useDeleteDocument`
    - _Requirements: design §"DocumentListPanel component"_

  - [ ]* 20.3 Write component test for `DeleteDocumentConfirmDialog`
    - Renders confirmation text with the document name; calls `deleteDocument` only after confirm click, not on cancel
    - _Requirements: design §"React component tests"_

  - [x] 20.4 Create `apps/desktop/src/features/workspace/WorkspaceShell.tsx`
    - Render `WorkspaceTopBar`, `DocumentListPanel`, and an `EditorPlaceholder` ("Select or create a screenplay") in a three-zone layout
    - No props; reads `activeProject` from `useProjectStore`
    - _Requirements: design §"WorkspaceShell component"_

- [x] 21. Update `App.tsx` and wire `AppRouter`
  - Replace the M0 ping loading screen in `apps/desktop/src/App.tsx` with `<AppRouter />`
  - Wrap `AppRouter` in a `QueryClientProvider` from TanStack Query (create a `QueryClient` instance in `main.tsx` or `App.tsx`)
  - _Requirements: design §"Modified files — App.tsx"_

- [x] 22. Final checkpoint — application runs end-to-end
  - Ensure `cargo build` succeeds with no warnings treated as errors
  - Ensure `pnpm --filter @framewright/desktop typecheck` passes
  - Ensure `pnpm --filter @framewright/desktop test` passes (Vitest unit and component tests)
  - Ensure `pnpm --filter @framewright/shared-contracts test` passes
  - Ask the user if any questions arise

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP
- Property tests (8.2) and integration tests (8.1, 8.3, 8.4) require `tempfile` in `[dev-dependencies]`; task 6 adds this dependency
- All Rust database queries must use SQLx parameterized bindings — no string interpolation into SQL
- `project.json` is written once and never modified; SQLite is the source of truth (Property 9)
- The design's pseudocode for `create_project` and `open_project` is the authoritative specification for task 8
- TanStack Query and Zustand are already in `package.json`; no new npm installs needed

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1", "2.1", "3"] },
    { "id": 1, "tasks": ["2.2", "2.3"] },
    { "id": 2, "tasks": ["4", "5", "6.1"] },
    { "id": 3, "tasks": ["6.2", "7"] },
    { "id": 4, "tasks": ["8.1", "9.1"] },
    { "id": 5, "tasks": ["8.2", "8.3", "8.4", "8.5", "9.2"] },
    { "id": 6, "tasks": ["10"] },
    { "id": 7, "tasks": ["11.1", "11.2"] },
    { "id": 8, "tasks": ["11.3"] },
    { "id": 9, "tasks": ["12", "13"] },
    { "id": 10, "tasks": ["14"] },
    { "id": 11, "tasks": ["15", "16.1", "17"] },
    { "id": 12, "tasks": ["16.2", "18"] },
    { "id": 13, "tasks": ["19.1", "19.2"] },
    { "id": 14, "tasks": ["19.3", "19.4"] },
    { "id": 15, "tasks": ["19.5", "20.1", "20.2"] },
    { "id": 16, "tasks": ["20.3", "20.4"] },
    { "id": 17, "tasks": ["21"] },
    { "id": 18, "tasks": ["22"] }
  ]
}
```
