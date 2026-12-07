# Design Document: Milestone 1 — Project Lifecycle and Persistence

## Overview

Milestone 1 delivers the first user-facing behavior in FRAMEWRIGHT: the project library screen, the create-project flow, the project workspace shell, and the SQLite-backed persistence layer that makes all of it durable. When this milestone is complete, a user can open the app, create a named project in a chosen directory, create screenplay documents within that project, close the application, and reopen the same project to find it exactly as they left it.

The milestone produces two SQLite databases: an app-level database in the Tauri app data directory (tracks recent projects; exists for the lifetime of the installation) and a per-project database inside each project folder (owns document metadata and project settings). The two databases are intentionally decoupled — the library screen works without opening any project file.

All Tauri IPC commands are typed, return `Result<T, AppError>`, and validate their arguments before touching the filesystem or database. The frontend never issues SQL; it drives all persistence through the typed IPC boundary established in Milestone 0.

---

## Architecture

### Component Diagram

```mermaid
graph TD
    subgraph "apps/desktop — React frontend"
        Router["AppRouter<br/>(React state machine:<br/>'library' | 'workspace')"]
        LibScreen["ProjectLibraryScreen"]
        WorkspaceShell["WorkspaceShell"]
        DocList["DocumentListPanel"]
        TopBar["WorkspaceTopBar"]
        PlaceholderEditor["EditorPlaceholder"]

        LibScreen --> CreateProjectModal
        LibScreen --> RecentProjectsList
        CreateProjectModal["CreateProjectModal"]
        RecentProjectsList["RecentProjectsList"]

        WorkspaceShell --> TopBar
        WorkspaceShell --> DocList
        WorkspaceShell --> PlaceholderEditor

        Router --> LibScreen
        Router --> WorkspaceShell
    end

    subgraph "lib/tauri.ts — typed IPC wrapper"
        TauriLib["invokeCommand&lt;Req, Res&gt;()<br/>+ per-command typed helpers"]
    end

    subgraph "packages/shared-contracts — IPC types"
        Contracts["ProjectMetadata · DocumentMetadata<br/>RecentProject · AppError schemas (Zod)"]
    end

    subgraph "Zustand stores"
        ProjectStore["useProjectStore<br/>{ activeProject, documents,<br/>openProject, closeProject }"]
        ThemeStore["useThemeStore (M0, unchanged)"]
    end

    subgraph "TanStack Query"
        QueryLayer["useRecentProjects()<br/>useDocuments(projectId)<br/>useMutations(create/rename/delete)"]
    end

    Router --> TauriLib
    LibScreen --> QueryLayer
    WorkspaceShell --> QueryLayer
    QueryLayer --> TauriLib
    TauriLib --> Contracts
    ProjectStore --> Router

    subgraph "src-tauri — Rust backend"
        Commands["commands/project.rs<br/>commands/document.rs"]
        AppSvc["application/project_service.rs<br/>application/document_service.rs"]
        Domain["domain/project.rs<br/>domain/document.rs"]
        Infra["infrastructure/app_db.rs<br/>infrastructure/project_db.rs<br/>infrastructure/fs.rs"]
        AppErr["error/mod.rs (unchanged from M0)"]

        Commands --> AppSvc
        AppSvc --> Domain
        AppSvc --> Infra
        Infra --> Domain
        Commands --> AppErr
    end

    TauriLib -->|"Tauri IPC invoke()"| Commands

    subgraph "Filesystem"
        AppSQLite[("~/.local/share/framewright/app.sqlite<br/>(recent_projects table)")]
        ProjDir["&lt;user-chosen&gt;/&lt;name&gt;/<br/>project.json + project.sqlite<br/>+ assets/ + exports/ + backups/"]
    end

    Infra --> AppSQLite
    Infra --> ProjDir
```

### Dependency Direction (enforced)

```
React components
  → lib/tauri.ts (typed wrappers)
    → Tauri IPC
      → commands/ (thin handlers, validate args)
        → application/ (use-case logic)
          → domain/ (pure types and rules)
  infrastructure/ (DB + FS)
    → domain/ interfaces

packages/shared-contracts ← UI and commands (Zod schemas + TS types)
```

No React imports in `application/` or `domain/`. No SQLx in `domain/`. No arbitrary SQL from the frontend.

---

## Sequence Diagrams

### Create Project Flow

```mermaid
sequenceDiagram
    actor User
    participant UI as CreateProjectModal
    participant TQ as TanStack Query mutation
    participant IPC as lib/tauri.ts
    participant Cmd as commands::create_project
    participant Svc as ProjectService
    participant FS as infrastructure::fs
    participant AppDB as app.sqlite
    participant ProjDB as project.sqlite

    User->>UI: fills name + picks location
    UI->>UI: client-side validation (name non-empty, path non-empty)
    UI->>TQ: mutate({ name, locationPath })
    TQ->>IPC: createProject(name, locationPath)
    IPC->>Cmd: invoke("create_project", ...)
    Cmd->>Svc: create_project(name, location_path)
    Svc->>Svc: sanitize_name(name) → dir_name
    Svc->>Svc: validate path is accessible
    Svc->>FS: create_project_directory(location_path / dir_name)
    FS-->>Svc: Ok(project_path)
    Svc->>ProjDB: open_or_create + run migrations
    ProjDB-->>Svc: pool
    Svc->>ProjDB: INSERT INTO project_meta (id, name, schema_version, created_at)
    Svc->>FS: write project.json manifest
    Svc->>AppDB: UPSERT recent_projects (id, name, path, last_opened_at)
    AppDB-->>Svc: Ok
    Svc-->>Cmd: ProjectMetadata
    Cmd-->>IPC: Ok(ProjectMetadata)
    IPC-->>TQ: ProjectMetadata (Zod-validated)
    TQ-->>UI: success
    UI->>UI: dispatch openProject(metadata) → router → 'workspace'
```

### Open Project Flow

```mermaid
sequenceDiagram
    actor User
    participant UI as ProjectLibraryScreen
    participant IPC as lib/tauri.ts
    participant Cmd as commands::open_project
    participant Svc as ProjectService
    participant FS as infrastructure::fs
    participant AppDB as app.sqlite
    participant ProjDB as project.sqlite

    User->>UI: clicks recent project OR folder picker
    UI->>IPC: openProject(path)
    IPC->>Cmd: invoke("open_project", { path })
    Cmd->>Svc: open_project(path)
    Svc->>FS: read + validate project.json
    FS-->>Svc: manifest { id, name, schemaVersion }
    Svc->>ProjDB: open connection + run pending migrations
    ProjDB-->>Svc: pool
    Svc->>Svc: register open project in memory (single-writer guard)
    Svc->>AppDB: UPSERT recent_projects (update last_opened_at)
    AppDB-->>Svc: Ok
    Svc-->>Cmd: ProjectMetadata
    Cmd-->>IPC: Ok(ProjectMetadata)
    IPC-->>UI: ProjectMetadata
    UI->>UI: dispatch openProject(metadata) → router → 'workspace'
```

### Document CRUD Flow

```mermaid
sequenceDiagram
    actor User
    participant UI as DocumentListPanel
    participant IPC as lib/tauri.ts
    participant Cmd as commands::create_document
    participant Svc as DocumentService
    participant ProjDB as project.sqlite

    User->>UI: clicks "+ New Screenplay"
    UI->>IPC: createDocument(projectId, name)
    IPC->>Cmd: invoke("create_document", { projectId, name })
    Cmd->>Svc: create_document(project_id, name)
    Svc->>Svc: validate name (non-empty, ≤ 200 chars)
    Svc->>ProjDB: INSERT INTO documents (id UUID, project_id, name, ...)
    ProjDB-->>Svc: Ok
    Svc-->>Cmd: DocumentMetadata
    Cmd-->>IPC: Ok(DocumentMetadata)
    IPC-->>UI: DocumentMetadata
    UI->>UI: invalidate listDocuments query → refetch
```

---

## SQLite DDL

### App-Level Database: `~/.local/share/framewright/app.sqlite`

Migration file: `migrations/app/001_initial_schema.sql`

```sql
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS recent_projects (
    id              TEXT NOT NULL PRIMARY KEY,   -- UUID v4, matches project.json
    name            TEXT NOT NULL,
    path            TEXT NOT NULL UNIQUE,        -- absolute filesystem path to project dir
    last_opened_at  TEXT NOT NULL,               -- ISO 8601 UTC timestamp
    schema_version  INTEGER NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS idx_recent_projects_last_opened
    ON recent_projects (last_opened_at DESC);
```

**Invariants:**
- `path` is UNIQUE: a project directory cannot appear twice in the recent list.
- `id` is set at project creation and never changes. If the same project is re-opened from a different path (moved), the old path row is obsoleted by the UPSERT on `id`.
- Maximum retained rows: 20. Rows beyond this are pruned by the service after each UPSERT.

### Per-Project Database: `<project_dir>/project.sqlite`

Migration file: `migrations/project/001_initial_schema.sql`

```sql
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

-- Project identity and settings
CREATE TABLE IF NOT EXISTS project_meta (
    key     TEXT NOT NULL PRIMARY KEY,
    value   TEXT NOT NULL
);

-- Seed rows inserted at project creation:
-- ('id',             '<uuid>')
-- ('name',           '<user-supplied name>')
-- ('schema_version', '1')
-- ('created_at',     '<ISO 8601 UTC>')

-- Screenplay documents within this project
CREATE TABLE IF NOT EXISTS documents (
    id          TEXT NOT NULL PRIMARY KEY,   -- UUID v4; never reused after deletion
    project_id  TEXT NOT NULL,               -- matches project_meta key='id'
    name        TEXT NOT NULL,
    created_at  TEXT NOT NULL,               -- ISO 8601 UTC
    updated_at  TEXT NOT NULL,               -- ISO 8601 UTC; updated on rename + save
    word_count  INTEGER NOT NULL DEFAULT 0,
    page_count  INTEGER NOT NULL DEFAULT 0,
    -- content column added in Milestone 2 (screenplay body JSON)
    FOREIGN KEY (project_id) REFERENCES project_meta(key)
        -- project_id references the 'id' key's value; referential integrity
        -- is enforced at the application layer since project_meta is a kv table
);

CREATE INDEX IF NOT EXISTS idx_documents_project_id
    ON documents (project_id);

CREATE INDEX IF NOT EXISTS idx_documents_updated_at
    ON documents (project_id, updated_at DESC);
```

**Notes on the `project_meta` kv design:**
- Using a key-value table for project metadata avoids a wide schema migration every time a new project-level setting is added (e.g., default page size, theme override). The tradeoff is weaker SQL type safety, mitigated by application-layer validation on reads.
- For Milestone 1, only `id`, `name`, `schema_version`, and `created_at` are stored. Additional keys are added with explicit application code, not freeform writes.

---

## Project Filesystem Layout

```text
<user-chosen location>/
└── <sanitized-project-name>/          ← created by FRAMEWRIGHT
    ├── project.json                   ← human-readable manifest (read-only after creation)
    ├── project.sqlite                 ← canonical project database (WAL mode)
    ├── project.sqlite-wal             ← SQLite WAL sidecar (managed by SQLite)
    ├── project.sqlite-shm             ← SQLite shared memory sidecar (managed by SQLite)
    ├── assets/
    │   └── references/                ← future: imported images/PDFs
    ├── exports/                       ← PDF, Fountain, FDX outputs land here
    └── backups/                       ← rotating automatic backups (Milestone 6)
```

### `project.json` Manifest

```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "name": "My Feature Film",
  "schemaVersion": 1,
  "createdAt": "2025-01-15T10:30:00Z"
}
```

`project.json` is human-readable and helps identify a project without opening SQLite. It is **not** the source of truth — `project.sqlite` is. On open, the app reads `project.json` for initial identity, then verifies against `project_meta` in SQLite. If they disagree (e.g., user manually edited the JSON), SQLite wins.

### Project Name Sanitization Rules

A raw user-supplied project name is sanitized before it becomes a directory name:
1. Strip leading/trailing whitespace.
2. Replace any character that is not alphanumeric, space, hyphen, underscore, or period with `_`.
3. Collapse consecutive `_` characters into one.
4. Truncate to 100 bytes (UTF-8).
5. Reject empty result with `AppError::Validation`.
6. Reject names that are only `.` or `..`.
7. If the resulting directory already exists at the target location, return `AppError::Validation("A project with that name already exists at this location")`.

The sanitized name is used only as the directory name. The user-supplied name (original, unsanitized) is stored in `project_meta` and displayed in the UI.

---

## Rust Domain Types

```rust
// src-tauri/src/domain/project.rs

use serde::{Deserialize, Serialize};
use time::OffsetDateTime;
use uuid::Uuid;

/// Pure domain type for a project — no SQLx derives, no Tauri derives.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Project {
    pub id: Uuid,
    pub name: String,
    pub path: String,           // absolute path to project directory
    pub schema_version: u32,
    pub created_at: OffsetDateTime,
}

/// Pure domain type for a document — no editor content in M1.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Document {
    pub id: Uuid,
    pub project_id: Uuid,
    pub name: String,
    pub created_at: OffsetDateTime,
    pub updated_at: OffsetDateTime,
    pub word_count: u32,
    pub page_count: u32,
}

/// Compact record used in the recent-projects list.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RecentProject {
    pub id: Uuid,
    pub name: String,
    pub path: String,
    pub last_opened_at: OffsetDateTime,
    pub schema_version: u32,
}
```

---

## Rust Command Pseudocode

The commands module is split into two files. Each command validates inputs, delegates to a service, and maps errors to `AppError`. No business logic lives in commands.

### `commands/project.rs`

```rust
// All commands receive AppState (Tauri managed state) for pool access

#[tauri::command]
pub async fn create_project(
    name: String,
    location_path: String,
    state: tauri::State<'_, AppState>,
) -> Result<ProjectMetadata, AppError> {
    // 1. Validate: name non-empty, location_path non-empty
    // 2. Delegate to ProjectService::create_project(name, location_path)
    // 3. Return ProjectMetadata
}

#[tauri::command]
pub async fn open_project(
    path: String,
    state: tauri::State<'_, AppState>,
) -> Result<ProjectMetadata, AppError> {
    // 1. Validate: path non-empty
    // 2. Delegate to ProjectService::open_project(path)
    // 3. Return ProjectMetadata
}

#[tauri::command]
pub async fn close_project(
    project_id: String,
    state: tauri::State<'_, AppState>,
) -> Result<(), AppError> {
    // 1. Parse project_id as UUID
    // 2. Delegate to ProjectService::close_project(project_id)
    // 3. Flush pending writes (no editor in M1 — no-op)
}

#[tauri::command]
pub async fn list_recent_projects(
    state: tauri::State<'_, AppState>,
) -> Result<Vec<RecentProjectResponse>, AppError> {
    // 1. Delegate to ProjectService::list_recent_projects()
    // 2. Return up to 20 entries sorted by last_opened_at DESC
}

#[tauri::command]
pub async fn remove_from_recent(
    path: String,
    state: tauri::State<'_, AppState>,
) -> Result<(), AppError> {
    // 1. Validate: path non-empty
    // 2. DELETE FROM recent_projects WHERE path = ?
}
```

### `commands/document.rs`

```rust
#[tauri::command]
pub async fn create_document(
    project_id: String,
    name: String,
    state: tauri::State<'_, AppState>,
) -> Result<DocumentMetadata, AppError> {
    // 1. Parse project_id as UUID
    // 2. Validate: name non-empty, len ≤ 200 chars
    // 3. Delegate to DocumentService::create_document(project_id, name)
    // 4. Return DocumentMetadata
}

#[tauri::command]
pub async fn rename_document(
    project_id: String,
    doc_id: String,
    new_name: String,
    state: tauri::State<'_, AppState>,
) -> Result<DocumentMetadata, AppError> {
    // 1. Parse UUIDs
    // 2. Validate: new_name non-empty, len ≤ 200 chars
    // 3. Delegate to DocumentService::rename_document(project_id, doc_id, new_name)
    // 4. Return updated DocumentMetadata
}

#[tauri::command]
pub async fn delete_document(
    project_id: String,
    doc_id: String,
    state: tauri::State<'_, AppState>,
) -> Result<(), AppError> {
    // 1. Parse UUIDs
    // 2. Delegate to DocumentService::delete_document(project_id, doc_id)
    // NOTE: soft-delete not required in M1; hard DELETE is correct
}

#[tauri::command]
pub async fn list_documents(
    project_id: String,
    state: tauri::State<'_, AppState>,
) -> Result<Vec<DocumentMetadata>, AppError> {
    // 1. Parse project_id as UUID
    // 2. Delegate to DocumentService::list_documents(project_id)
    // 3. Return ordered by updated_at DESC
}
```

### Application Service: `application/project_service.rs`

```pascal
PROCEDURE create_project(name: String, location_path: String) → ProjectMetadata

  SEQUENCE
    dir_name ← sanitize_project_name(name)
    project_path ← location_path / dir_name

    IF project_path exists THEN
      RETURN Error(Validation, "A project already exists at that location")
    END IF

    // Check write access to location_path
    TRY create temp file at location_path
    CATCH PermissionDenied → RETURN Error(PermissionDenied, ...)
    CATCH NotFound → RETURN Error(NotFound, "Location path does not exist")

    // Create directory tree
    fs::create_dir_all(project_path / "assets" / "references")
    fs::create_dir_all(project_path / "exports")
    fs::create_dir_all(project_path / "backups")

    project_id ← Uuid::new_v4()
    now ← OffsetDateTime::now_utc()

    // Write project.json manifest
    manifest ← ProjectManifest { id: project_id, name, schema_version: 1, created_at: now }
    fs::write_json(project_path / "project.json", manifest)

    // Open per-project SQLite and run migrations
    pool ← open_project_db(project_path / "project.sqlite")
    run_project_migrations(pool)

    // Seed project_meta
    db::insert_project_meta(pool, "id", project_id.to_string())
    db::insert_project_meta(pool, "name", name)
    db::insert_project_meta(pool, "schema_version", "1")
    db::insert_project_meta(pool, "created_at", now.to_rfc3339())

    // Register in app-level recent_projects
    app_db::upsert_recent_project(app_pool, project_id, name, project_path, now)
    app_db::prune_recent_projects(app_pool, limit=20)

    // Register as open (single-writer guard)
    state.register_open_project(project_id, project_path, pool)

    RETURN ProjectMetadata { id: project_id, name, path: project_path, ... }
  END SEQUENCE
```

```pascal
PROCEDURE open_project(path: String) → ProjectMetadata

  SEQUENCE
    // Check not already open
    IF state.is_project_open(path) THEN
      WARN "Project already open in this instance"
    END IF

    // Validate path exists and is a FRAMEWRIGHT project
    manifest_path ← path / "project.json"
    IF NOT fs::exists(manifest_path) THEN
      RETURN Error(NotFound, "No project.json found at this location")
    END IF

    manifest ← fs::read_json(manifest_path)
    ASSERT manifest.schemaVersion is known

    db_path ← path / "project.sqlite"
    IF NOT fs::exists(db_path) THEN
      RETURN Error(NotFound, "project.sqlite missing — project may be corrupt")
    END IF

    pool ← open_project_db(db_path)
    run_project_migrations(pool)  // idempotent: applies only new migrations

    // Read authoritative name from SQLite (wins over project.json)
    db_name ← db::get_project_meta(pool, "name")
    db_id ← db::get_project_meta(pool, "id")

    now ← OffsetDateTime::now_utc()
    app_db::upsert_recent_project(app_pool, db_id, db_name, path, now)
    app_db::prune_recent_projects(app_pool, limit=20)

    state.register_open_project(db_id, path, pool)

    RETURN ProjectMetadata { id: db_id, name: db_name, path, ... }
  END SEQUENCE
```

### Application Service: `application/document_service.rs`

```pascal
PROCEDURE create_document(project_id: Uuid, name: String) → DocumentMetadata

  SEQUENCE
    pool ← state.get_project_pool(project_id)
      or RETURN Error(NotFound, "Project not open")

    IF name.trim().is_empty() OR name.len() > 200 THEN
      RETURN Error(Validation, "Document name must be 1–200 characters")
    END IF

    doc_id ← Uuid::new_v4()
    now ← OffsetDateTime::now_utc()

    db::execute(pool,
      "INSERT INTO documents (id, project_id, name, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)",
      doc_id, project_id, name.trim(), now, now
    )

    RETURN DocumentMetadata { id: doc_id, project_id, name: name.trim(), ... }
  END SEQUENCE
```

---

## AppState: Managed State in Tauri

```rust
// src-tauri/src/application/app_state.rs

use std::collections::HashMap;
use std::sync::Arc;
use tokio::sync::RwLock;
use sqlx::SqlitePool;
use uuid::Uuid;

pub struct OpenProject {
    pub project_id: Uuid,
    pub path: String,
    pub pool: SqlitePool,
}

pub struct AppState {
    /// Connection pool for the app-level SQLite (recent projects, app settings).
    pub app_pool: SqlitePool,

    /// Map from project_id → open project state.
    /// RwLock: many readers (list commands), exclusive writer (open/close).
    pub open_projects: Arc<RwLock<HashMap<Uuid, OpenProject>>>,
}

impl AppState {
    pub async fn get_project_pool(&self, project_id: Uuid) -> Option<SqlitePool> {
        let guard = self.open_projects.read().await;
        guard.get(&project_id).map(|p| p.pool.clone())
    }

    pub async fn is_project_open_by_path(&self, path: &str) -> bool {
        let guard = self.open_projects.read().await;
        guard.values().any(|p| p.path == path)
    }

    pub async fn register_open_project(&self, project: OpenProject) {
        let mut guard = self.open_projects.write().await;
        guard.insert(project.project_id, project);
    }

    pub async fn close_project(&self, project_id: Uuid) {
        let mut guard = self.open_projects.write().await;
        if let Some(proj) = guard.remove(&project_id) {
            proj.pool.close().await;
        }
    }
}
```

`AppState` is registered with Tauri's managed state system in `lib.rs`:

```rust
.manage(AppState { app_pool, open_projects: Arc::new(RwLock::new(HashMap::new())) })
```

---

## IPC Contract Types (shared-contracts)

### TypeScript / Zod

```typescript
// packages/shared-contracts/src/ipc/projects.ts

import { z } from 'zod'

export const ProjectMetadataSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1),
  path: z.string().min(1),
  schemaVersion: z.number().int().positive(),
  createdAt: z.string().datetime(),
})
export type ProjectMetadata = z.infer<typeof ProjectMetadataSchema>

export const RecentProjectSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1),
  path: z.string().min(1),
  lastOpenedAt: z.string().datetime(),
  schemaVersion: z.number().int().positive(),
})
export type RecentProject = z.infer<typeof RecentProjectSchema>

export const DocumentMetadataSchema = z.object({
  id: z.string().uuid(),
  projectId: z.string().uuid(),
  name: z.string().min(1),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  wordCount: z.number().int().nonnegative(),
  pageCount: z.number().int().nonnegative(),
})
export type DocumentMetadata = z.infer<typeof DocumentMetadataSchema>
```

### lib/tauri.ts additions

```typescript
// apps/desktop/src/lib/tauri.ts  (additions to M0 file)

import { invoke } from '@tauri-apps/api/core'
import {
  ProjectMetadata, ProjectMetadataSchema,
  RecentProject, RecentProjectSchema,
  DocumentMetadata, DocumentMetadataSchema,
} from '@framewright/shared-contracts'
import { z } from 'zod'

async function invokeCommand<T>(
  command: string,
  args: Record<string, unknown>,
  schema: z.ZodType<T>,
): Promise<T> {
  const raw = await invoke<unknown>(command, args)
  return schema.parse(raw)
}

export const createProject = (name: string, locationPath: string) =>
  invokeCommand('create_project', { name, locationPath }, ProjectMetadataSchema)

export const openProject = (path: string) =>
  invokeCommand('open_project', { path }, ProjectMetadataSchema)

export const closeProject = (projectId: string) =>
  invoke<void>('close_project', { projectId })

export const listRecentProjects = () =>
  invokeCommand('list_recent_projects', {}, z.array(RecentProjectSchema))

export const removeFromRecent = (path: string) =>
  invoke<void>('remove_from_recent', { path })

export const createDocument = (projectId: string, name: string) =>
  invokeCommand('create_document', { projectId, name }, DocumentMetadataSchema)

export const renameDocument = (projectId: string, docId: string, newName: string) =>
  invokeCommand('rename_document', { projectId, docId, newName }, DocumentMetadataSchema)

export const deleteDocument = (projectId: string, docId: string) =>
  invoke<void>('delete_document', { projectId, docId })

export const listDocuments = (projectId: string) =>
  invokeCommand('list_documents', { projectId }, z.array(DocumentMetadataSchema))
```

---

## React Component Tree

```
App
└── AppRouter                         (state: 'library' | 'workspace')
    ├── [route='library']
    │   └── ProjectLibraryScreen
    │       ├── LibraryHeader         (logo, app name)
    │       ├── LibraryActions        (New Project btn, Open Project btn)
    │       ├── RecentProjectsList    (TanStack Query: useRecentProjects)
    │       │   ├── RecentProjectCard × N
    │       │   │   └── [hover] RemoveFromRecentButton
    │       │   ├── EmptyState        (shown when list is empty)
    │       │   └── ErrorState        (shown on query error)
    │       └── CreateProjectModal    (shown when New Project clicked)
    │           ├── NameInput
    │           ├── LocationPicker    (Tauri dialog:open folder picker)
    │           ├── ValidationErrors
    │           └── ConfirmButton / CancelButton
    │
    └── [route='workspace']
        └── WorkspaceShell
            ├── WorkspaceTopBar
            │   ├── ProjectName       (read-only label in M1)
            │   ├── DocumentName      (active document name, or placeholder)
            │   ├── SaveStatusBadge   (placeholder "—" in M1; wired in M2)
            │   └── WorkspaceActions  (placeholder; export/settings added later)
            ├── DocumentListPanel     (left sidebar)
            │   ├── DocumentListHeader
            │   │   └── NewDocumentButton
            │   ├── DocumentItem × N  (TanStack Query: useDocuments)
            │   │   ├── [click] select document
            │   │   ├── [double-click / F2] inline rename
            │   │   └── [context menu] Rename, Delete
            │   ├── RenameDocumentModal
            │   └── DeleteDocumentConfirmDialog
            └── EditorPlaceholder     (center; "Select or create a screenplay")
```

---

## Zustand Store

```typescript
// apps/desktop/src/stores/projectStore.ts

import { create } from 'zustand'
import type { ProjectMetadata, DocumentMetadata } from '@framewright/shared-contracts'

interface ProjectState {
  // Active project; null when on the library screen
  activeProject: ProjectMetadata | null
  // Documents for the active project (kept in sync with TanStack Query cache)
  documents: DocumentMetadata[]
  // Currently selected document; null when no document is open
  activeDocumentId: string | null

  // Actions
  openProject: (project: ProjectMetadata) => void
  closeProject: () => void
  setDocuments: (docs: DocumentMetadata[]) => void
  setActiveDocument: (docId: string | null) => void
}

export const useProjectStore = create<ProjectState>((set) => ({
  activeProject: null,
  documents: [],
  activeDocumentId: null,

  openProject: (project) =>
    set({ activeProject: project, documents: [], activeDocumentId: null }),

  closeProject: () =>
    set({ activeProject: null, documents: [], activeDocumentId: null }),

  setDocuments: (docs) => set({ documents: docs }),

  setActiveDocument: (docId) => set({ activeDocumentId: docId }),
}))
```

**Routing integration:** `AppRouter` reads `activeProject` from the store. When it is non-null, it renders `WorkspaceShell`; otherwise it renders `ProjectLibraryScreen`. No external routing library is needed in Milestone 1.

```typescript
// apps/desktop/src/app/AppRouter.tsx

import { useProjectStore } from '../stores/projectStore'
import { ProjectLibraryScreen } from '../features/projects/ProjectLibraryScreen'
import { WorkspaceShell } from '../features/workspace/WorkspaceShell'

export function AppRouter() {
  const activeProject = useProjectStore((s) => s.activeProject)
  return activeProject ? <WorkspaceShell /> : <ProjectLibraryScreen />
}
```

---

## TanStack Query Hooks

```typescript
// apps/desktop/src/features/projects/hooks.ts

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import * as tauri from '../../lib/tauri'

export const RECENT_PROJECTS_KEY = ['recentProjects'] as const
export const DOCUMENTS_KEY = (projectId: string) => ['documents', projectId] as const

export function useRecentProjects() {
  return useQuery({
    queryKey: RECENT_PROJECTS_KEY,
    queryFn: tauri.listRecentProjects,
    staleTime: 5_000,
  })
}

export function useDocuments(projectId: string) {
  return useQuery({
    queryKey: DOCUMENTS_KEY(projectId),
    queryFn: () => tauri.listDocuments(projectId),
    enabled: !!projectId,
  })
}

export function useCreateDocument(projectId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (name: string) => tauri.createDocument(projectId, name),
    onSuccess: () => qc.invalidateQueries({ queryKey: DOCUMENTS_KEY(projectId) }),
  })
}

export function useRenameDocument(projectId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ docId, newName }: { docId: string; newName: string }) =>
      tauri.renameDocument(projectId, docId, newName),
    onSuccess: () => qc.invalidateQueries({ queryKey: DOCUMENTS_KEY(projectId) }),
  })
}

export function useDeleteDocument(projectId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (docId: string) => tauri.deleteDocument(projectId, docId),
    onSuccess: () => qc.invalidateQueries({ queryKey: DOCUMENTS_KEY(projectId) }),
  })
}

export function useCreateProject() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ name, locationPath }: { name: string; locationPath: string }) =>
      tauri.createProject(name, locationPath),
    onSuccess: () => qc.invalidateQueries({ queryKey: RECENT_PROJECTS_KEY }),
  })
}
```

---

## Capability File Updates

The existing `capabilities/default.json` grants only `core:default`. Milestone 1 requires filesystem and dialog access. The updated file:

```json
{
  "$schema": "https://schema.tauri.app/capability/2",
  "identifier": "default",
  "description": "Default capability for FRAMEWRIGHT desktop",
  "windows": ["main"],
  "permissions": [
    "core:default",
    "fs:allow-read",
    "fs:allow-write",
    "fs:allow-create",
    "fs:allow-mkdir",
    "fs:allow-exists",
    "dialog:allow-open",
    "dialog:allow-save"
  ]
}
```

**Scope note:** `fs:allow-read` and `fs:allow-write` should be scoped to the user's project directories in a future security hardening pass. For Milestone 1, broad permissions are acceptable because the app only accesses paths the user explicitly selects via the dialog picker.

---

## `lib.rs` Updates

```rust
// src-tauri/src/lib.rs — Milestone 1 additions

pub mod application;
pub mod commands;
pub mod domain;
pub mod error;
pub mod infrastructure;

use application::app_state::AppState;
use infrastructure::app_db;
use std::collections::HashMap;
use std::sync::Arc;
use tokio::sync::RwLock;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Initialize structured logging (unchanged from M0)
    tracing_subscriber::registry()
        .with(tracing_subscriber::fmt::layer())
        .with(tracing_subscriber::EnvFilter::from_default_env())
        .init();

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .setup(|app| {
            // Initialize app-level SQLite in the Tauri app data directory
            let app_data_dir = app.path().app_data_dir()
                .expect("app data dir must be available");
            std::fs::create_dir_all(&app_data_dir)?;

            let app_pool = tauri::async_runtime::block_on(
                app_db::open_app_db(app_data_dir.join("app.sqlite"))
            )?;

            let state = AppState {
                app_pool,
                open_projects: Arc::new(RwLock::new(HashMap::new())),
            };
            app.manage(state);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::ping,
            commands::project::create_project,
            commands::project::open_project,
            commands::project::close_project,
            commands::project::list_recent_projects,
            commands::project::remove_from_recent,
            commands::document::create_document,
            commands::document::rename_document,
            commands::document::delete_document,
            commands::document::list_documents,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
```

---

## Error Handling

The `AppError` enum established in Milestone 0 covers all Milestone 1 error cases. No new variants are needed.

### Error Scenarios

#### Path not found

**Condition:** User supplies a `location_path` for project creation that does not exist on disk, or `open_project` is called with a path where `project.json` is absent.
**Rust response:** `AppError::NotFound(message)` returned from the command.
**Frontend response:** `useCreateProject` / `useQuery` error state; `CreateProjectModal` or library error banner displays: "The location could not be found. Please choose an existing folder."
**Recovery:** User picks a different path via the folder picker.

#### Permission denied

**Condition:** The process cannot create files in the chosen `location_path` (e.g., `/root/`, a read-only mount).
**Rust response:** `std::io::Error::PermissionDenied` converted to `AppError::PermissionDenied`.
**Frontend response:** "You don't have permission to create a project here. Choose a different location."
**Recovery:** User picks a writable directory.

#### Name collision

**Condition:** A directory named `<sanitized-name>` already exists at the chosen location.
**Rust response:** `AppError::Validation("A project with that name already exists at this location")`.
**Frontend response:** Inline validation error on the name field in `CreateProjectModal`.
**Recovery:** User changes the project name or picks a different location.

#### Read-only directory (open existing project)

**Condition:** `project.sqlite` exists but cannot be opened for writing (read-only filesystem).
**Rust response:** `sqlx::Error` mapped to `AppError::Database` or `AppError::PermissionDenied`.
**Frontend response:** Error state on the library screen: "This project is on a read-only location and cannot be opened for editing."
**Recovery:** User copies the project to a writable location, then opens it from there.

#### Single-writer guard (same path opened twice)

**Condition:** `open_project` is called with a path already tracked in `AppState::open_projects`.
**Rust response:** A warning is logged; the existing `ProjectMetadata` is returned (not an error). This handles the case where the user clicks a recent-project entry that is already open.
**Frontend response:** Router navigates to the workspace for the already-open project.

#### Validation errors

**Condition:** Empty project name, name too long, empty document name, document name too long.
**Rust response:** `AppError::Validation(message)` from the service layer, before any filesystem or DB access.
**Frontend response:** Inline field error in the relevant modal. The form submit button remains disabled until all fields are valid (client-side pre-check mirrors the server-side rules).

#### Document delete while content exists

**Condition:** User confirms deletion of a document that has content (word_count > 0 or the document has been used).
**Frontend response:** `DeleteDocumentConfirmDialog` always requires explicit confirmation before calling `deleteDocument`. The dialog states: "This will permanently delete '[name]'. This cannot be undone." The command always performs a hard DELETE; no soft-delete in Milestone 1.

---

## Key Files Created or Modified

### New Rust files
| File | Purpose |
|---|---|
| `src-tauri/src/domain/project.rs` | `Project`, `Document`, `RecentProject` pure types |
| `src-tauri/src/domain/document.rs` | Document validation rules |
| `src-tauri/src/application/app_state.rs` | `AppState` struct with pool management |
| `src-tauri/src/application/project_service.rs` | `create_project`, `open_project`, `close_project` |
| `src-tauri/src/application/document_service.rs` | `create_document`, `rename_document`, `delete_document`, `list_documents` |
| `src-tauri/src/infrastructure/app_db.rs` | App-level SQLite pool, `upsert_recent_project`, `prune` |
| `src-tauri/src/infrastructure/project_db.rs` | Per-project SQLite pool, migration runner |
| `src-tauri/src/infrastructure/fs.rs` | Directory creation, `project.json` read/write, name sanitization |
| `src-tauri/src/commands/project.rs` | Tauri command handlers for project IPC |
| `src-tauri/src/commands/document.rs` | Tauri command handlers for document IPC |
| `src-tauri/migrations/app/001_initial_schema.sql` | App-level DB schema |
| `src-tauri/migrations/project/001_initial_schema.sql` | Per-project DB schema |

### New TypeScript files
| File | Purpose |
|---|---|
| `packages/shared-contracts/src/ipc/projects.ts` | Zod schemas + types for all project/document IPC |
| `apps/desktop/src/stores/projectStore.ts` | Zustand store |
| `apps/desktop/src/features/projects/ProjectLibraryScreen.tsx` | Library home screen |
| `apps/desktop/src/features/projects/CreateProjectModal.tsx` | New project flow |
| `apps/desktop/src/features/projects/RecentProjectsList.tsx` | Recent projects list |
| `apps/desktop/src/features/projects/hooks.ts` | TanStack Query hooks |
| `apps/desktop/src/features/workspace/WorkspaceShell.tsx` | Workspace layout |
| `apps/desktop/src/features/workspace/WorkspaceTopBar.tsx` | Top bar |
| `apps/desktop/src/features/workspace/DocumentListPanel.tsx` | Left sidebar |
| `apps/desktop/src/app/AppRouter.tsx` | Simple library/workspace router |

### Modified files
| File | Change |
|---|---|
| `src-tauri/src/lib.rs` | Add `.setup()`, register `AppState`, register new commands |
| `src-tauri/src/commands/mod.rs` | Re-export `project` and `document` submodules |
| `src-tauri/src/domain/mod.rs` | Re-export `project` and `document` submodules |
| `src-tauri/src/application/mod.rs` | Re-export service modules and `app_state` |
| `src-tauri/src/infrastructure/mod.rs` | Re-export `app_db`, `project_db`, `fs` |
| `apps/desktop/src/App.tsx` | Replace M0 loading screen with `<AppRouter />` |
| `apps/desktop/src/lib/tauri.ts` | Add typed wrappers for all M1 commands |
| `apps/desktop/src-tauri/capabilities/default.json` | Add `fs:*` and `dialog:*` permissions |
| `packages/shared-contracts/src/index.ts` | Export new project/document schemas |

---

## Testable Invariants

These are the correctness properties the implementation must satisfy. They drive both unit tests and integration tests.

### Project invariants

1. **Name round-trip:** A project created with name `N` must return `name == N` from `list_recent_projects()` and `open_project()`.
2. **UUID stability:** `create_project` returns `id == X`; `open_project(same_path)` returns `id == X`. The ID never changes across close/reopen cycles.
3. **Path uniqueness in recent list:** No path appears twice in `list_recent_projects()`. Opening the same project twice produces one entry, with `last_opened_at` updated.
4. **Recency cap:** `list_recent_projects()` never returns more than 20 entries.
5. **SQLite wins on name conflict:** If `project.json` says name `A` but `project_meta` says name `B`, `open_project` returns name `B`.
6. **Failed creation leaves no directory:** If `create_project` fails after creating the directory (e.g., on SQLite init failure), the partially-created directory is removed before returning the error.
7. **Name sanitization rejects dangerous inputs:** Names containing `../`, null bytes, or only `.`/`..` characters must return `AppError::Validation` without touching the filesystem.
8. **Concurrent open guard:** Calling `open_project` with an already-open path must not return an error; it returns the existing metadata without duplicating the pool.

### Document invariants

9. **Empty name rejected:** `create_document("", ...)` returns `AppError::Validation`.
10. **Name length limit:** `create_document("x".repeat(201), ...)` returns `AppError::Validation`.
11. **Document UUID never reused:** After `delete_document(id)`, no subsequent `list_documents` call returns a document with that `id`.
12. **Updated_at advances on rename:** `rename_document` must set `updated_at` to a value ≥ the previous `updated_at`.
13. **List ordered by recency:** `list_documents(project_id)` returns documents ordered by `updated_at DESC`.
14. **Rename on unknown doc_id returns NotFound:** `rename_document` with a doc_id not in the project's `documents` table returns `AppError::NotFound`.

### Filesystem invariants

15. **Project directory structure:** After `create_project`, the directory contains `project.json`, `project.sqlite`, `assets/references/`, `exports/`, and `backups/`.
16. **project.json is valid JSON with required fields:** After creation and after re-open, `project.json` parses to `{ id, name, schemaVersion, createdAt }` with correct types.
17. **WAL mode active:** After opening a project database, `PRAGMA journal_mode` returns `wal`.

---

## Testing Strategy

### Rust unit tests

Each service and infrastructure module has inline `#[cfg(test)]` tests. Use `sqlx::SqlitePool` with an in-memory database (`:memory:`) for fast isolation.

Key test cases:
- `sanitize_project_name`: table-driven tests covering empty string, path traversal, null bytes, long names, Unicode names, names with slashes.
- `ProjectService::create_project`: uses a temp directory (`tempfile` crate); verifies directory structure, `project.json` contents, SQLite schema, recent-projects entry.
- `DocumentService::create_document` / `rename_document` / `delete_document`: use in-memory SQLite; verify all invariants 9–14.
- `AppError` serialization: existing M0 tests continue to pass (no changes to the enum).

### TypeScript unit tests (Vitest)

- Zod schema tests: `ProjectMetadataSchema`, `DocumentMetadataSchema`, `RecentProjectSchema` parse valid objects and reject invalid ones (missing fields, wrong types, bad UUIDs, bad datetime strings).
- `useProjectStore`: test `openProject`, `closeProject`, `setDocuments`, `setActiveDocument` state transitions.
- `sanitize` utility (if extracted to TypeScript for client-side pre-validation): same table-driven tests as the Rust version.

### Integration tests (Rust, with real filesystem)

Using `tempfile::TempDir`, run the full create → open → list documents → delete → reopen cycle:
- Verify invariants 1–8 and 15–17 against a real SQLite file on disk.
- Test the `open_project` path after the app restarts (simulate by dropping and recreating the pool).

### React component tests (Vitest + React Testing Library)

- `ProjectLibraryScreen`: renders empty state, renders recent project list, calls `openProject` on card click.
- `CreateProjectModal`: renders fields, disables submit when name is empty, calls `createProject` mutation on valid submit, displays inline error on mutation failure.
- `DeleteDocumentConfirmDialog`: renders confirmation text with document name; calls `deleteDocument` only after confirm click.

### End-to-end (Playwright / Tauri E2E)

One E2E test covering the milestone exit gate:
1. Launch app.
2. Click "New Project", fill name `"Test Project"`, pick a temp directory.
3. Confirm workspace opens with project name in top bar.
4. Click "+ New Screenplay", name it `"My Script"`.
5. Confirm document appears in the left sidebar.
6. Close app (simulate via Tauri `app.exit(0)` in test).
7. Relaunch app.
8. Confirm "Test Project" appears in recent projects list.
9. Click it to open.
10. Confirm "My Script" appears in the document list.

---

## Performance Considerations

- SQLite WAL mode allows the app to read the recent-projects list while a project database is being written (non-blocking reads).
- `list_recent_projects` is capped at 20 rows; the query is O(1) for practical purposes.
- Project opening is synchronous within the Tauri setup call but happens before the window renders content, so perceived latency is hidden by the library screen load.
- `useRecentProjects` uses `staleTime: 5_000` so the query does not re-fetch on every component mount within a 5-second window.
- TanStack Query mutations invalidate only the affected query key, not the entire cache.

---

## Security Considerations

- **Path validation:** All paths received from the frontend are validated in Rust before use. `create_project` constructs the final path by joining the user-chosen `location_path` with the sanitized `dir_name` using `std::path::Path::join`, then verifies the result is not a symlink to an unexpected location.
- **SQL injection:** All database queries use SQLx parameterized bindings (the `?` placeholder). No string interpolation into SQL.
- **No project content leaves the machine:** The IPC commands operate only on local filesystem paths. No network calls in Milestone 1.
- **Single-writer policy:** The `AppState::open_projects` map prevents two pools from being opened against the same SQLite file, avoiding WAL corruption from concurrent writers.
- **Capability scoping:** `fs:allow-read` and `fs:allow-write` are granted broadly in Milestone 1. A future hardening pass should scope these to the user's selected project root using Tauri's scope API.

---

## Components and Interfaces

### Component: ProjectLibraryScreen

**Purpose:** Home screen. Shows recent projects and entry points for creating or opening a project.

**Interface:**
```typescript
// No props — reads from TanStack Query and dispatches to Zustand
function ProjectLibraryScreen(): JSX.Element
```

**Responsibilities:**
- Render the FRAMEWRIGHT logo and app name.
- Trigger `CreateProjectModal` on "New Project" click.
- Trigger a Tauri folder-picker dialog on "Open Project" click, then call `openProject(path)`.
- Display `RecentProjectsList` with loading, empty, and error states.
- Route to workspace on successful open.

### Component: CreateProjectModal

**Purpose:** Collects project name and location, validates inputs, and calls the `create_project` IPC command.

**Interface:**
```typescript
interface CreateProjectModalProps {
  open: boolean
  onClose: () => void
  onCreated: (project: ProjectMetadata) => void
}
```

**Responsibilities:**
- Render controlled name input and location display (populated via dialog picker).
- Disable submit when name is empty or location is not set.
- Display inline validation errors returned by the mutation.
- Call `useCreateProject` mutation on submit.

### Component: RecentProjectsList

**Purpose:** Renders up to 20 recent project entries, each clickable to open.

**Interface:**
```typescript
interface RecentProjectsListProps {
  onOpen: (project: RecentProject) => void
}
```

**Responsibilities:**
- Fetch via `useRecentProjects()`.
- Render empty state when list is empty, error state on fetch failure.
- For each entry: show name, truncated path, relative last-opened time.
- Offer a "Remove from list" action per entry (does not delete the project).

### Component: WorkspaceShell

**Purpose:** Top-level layout for the writing workspace in Milestone 1.

**Interface:**
```typescript
// No props — reads activeProject from Zustand
function WorkspaceShell(): JSX.Element
```

**Responsibilities:**
- Render `WorkspaceTopBar`, `DocumentListPanel`, and `EditorPlaceholder` in a three-zone layout.
- Provide a "Back to Library" / "Close Project" action that calls `close_project` IPC and clears Zustand state.

### Component: DocumentListPanel

**Purpose:** Left sidebar showing documents in the active project. Supports create, rename, delete.

**Interface:**
```typescript
// No props — reads activeProject from Zustand
function DocumentListPanel(): JSX.Element
```

**Responsibilities:**
- Fetch via `useDocuments(projectId)`.
- Render each document with name and updated_at.
- "New Screenplay" button triggers `createDocument` with a default name.
- Double-click or F2 on a document item opens inline rename.
- Context menu (or icon button) on each item exposes Rename and Delete actions.
- Delete triggers `DeleteDocumentConfirmDialog` before calling `deleteDocument`.

### Service: ProjectService (Rust)

**Purpose:** Orchestrates filesystem operations and database writes for project lifecycle.

**Interface:**
```rust
pub trait ProjectService: Send + Sync {
    async fn create_project(&self, name: String, location_path: String)
        -> Result<ProjectMetadata, AppError>;
    async fn open_project(&self, path: String)
        -> Result<ProjectMetadata, AppError>;
    async fn close_project(&self, project_id: Uuid)
        -> Result<(), AppError>;
    async fn list_recent_projects(&self)
        -> Result<Vec<RecentProject>, AppError>;
    async fn remove_from_recent(&self, path: String)
        -> Result<(), AppError>;
}
```

### Service: DocumentService (Rust)

**Purpose:** Manages document CRUD within an open project's SQLite database.

**Interface:**
```rust
pub trait DocumentService: Send + Sync {
    async fn create_document(&self, project_id: Uuid, name: String)
        -> Result<DocumentMetadata, AppError>;
    async fn rename_document(&self, project_id: Uuid, doc_id: Uuid, new_name: String)
        -> Result<DocumentMetadata, AppError>;
    async fn delete_document(&self, project_id: Uuid, doc_id: Uuid)
        -> Result<(), AppError>;
    async fn list_documents(&self, project_id: Uuid)
        -> Result<Vec<DocumentMetadata>, AppError>;
}
```

---

## Data Models

### ProjectMetadata (IPC response type)

Returned by `create_project` and `open_project`. Serialized from the Rust domain type to JSON over IPC.

```typescript
interface ProjectMetadata {
  id: string           // UUID v4
  name: string         // User-supplied display name (original, unsanitized)
  path: string         // Absolute path to project directory
  schemaVersion: number
  createdAt: string    // ISO 8601 UTC datetime
}
```

**Validation rules:**
- `id` must be a valid UUID v4 string.
- `name` must be 1–200 characters.
- `path` must be non-empty and point to a directory containing `project.json`.
- `schemaVersion` must be a positive integer.

### DocumentMetadata (IPC response type)

Returned by all document commands.

```typescript
interface DocumentMetadata {
  id: string           // UUID v4; never reused after deletion
  projectId: string    // UUID v4 of the containing project
  name: string         // User-supplied document name
  createdAt: string    // ISO 8601 UTC
  updatedAt: string    // ISO 8601 UTC; advances on rename and save
  wordCount: number    // ≥ 0; always 0 in M1 (editor not yet wired)
  pageCount: number    // ≥ 0; always 0 in M1
}
```

**Validation rules:**
- `id` and `projectId` are valid UUID v4 strings.
- `name` is 1–200 characters.
- `updatedAt` ≥ `createdAt`.
- `wordCount` and `pageCount` are non-negative integers.

### RecentProject (IPC response type)

Returned by `list_recent_projects`.

```typescript
interface RecentProject {
  id: string           // UUID v4; matches the project's id in project.json
  name: string         // Last-known display name
  path: string         // Absolute filesystem path
  lastOpenedAt: string // ISO 8601 UTC
  schemaVersion: number
}
```

### ProjectManifest (project.json on disk)

```typescript
interface ProjectManifest {
  id: string           // UUID v4
  name: string
  schemaVersion: number
  createdAt: string    // ISO 8601 UTC
}
```

**Rules:** `project.json` is written once at creation and never modified afterward. It is a human-readable identity record. All mutable project state lives in `project.sqlite`.

### Project (Rust domain type — not serialized directly over IPC)

```rust
pub struct Project {
    pub id: Uuid,
    pub name: String,
    pub path: String,
    pub schema_version: u32,
    pub created_at: OffsetDateTime,
}
```

### Document (Rust domain type)

```rust
pub struct Document {
    pub id: Uuid,
    pub project_id: Uuid,
    pub name: String,
    pub created_at: OffsetDateTime,
    pub updated_at: OffsetDateTime,
    pub word_count: u32,
    pub page_count: u32,
}
```

---

## Correctness Properties

The following universal properties must hold for any valid implementation. They are expressed as invariants over all possible inputs and sequences of operations.

### Property 1: Project ID immutability

For all projects P created with `create_project`, and for all subsequent `open_project(P.path)` calls, the returned `id` equals the original `id`. IDs are assigned once at creation and never change.

### Property 2: Recent list path uniqueness

For all sequences of `create_project` and `open_project` operations, `list_recent_projects()` never contains two entries with the same `path` value.

### Property 3: Recent list bound

For all sequences of project operations, `list_recent_projects()` returns at most 20 entries.

### Property 4: Document ID non-reuse

For all projects, no two documents returned by `list_documents(project_id)` share the same `id`. An `id` returned by a `create_document` call and subsequently deleted must never reappear in any future `list_documents` result.

### Property 5: Document name validation completeness

For all names `N` where `N.trim().is_empty()` or `N.len() > 200`, `create_document` returns `AppError::Validation` without inserting any row into the `documents` table.

### Property 6: Updated_at monotonicity

For all documents D with `updatedAt = T`, after any successful `rename_document(D.id)` call, the returned `updatedAt` value is greater than or equal to `T`.

### Property 7: Sanitization safety

For all project names N containing path separators (`/`, `\`), null bytes (`\0`), or whose sanitized form is empty or equals `.` or `..`, `create_project` returns `AppError::Validation` without creating any file or directory on disk.

### Property 8: Persistence across restart

For all projects P and document sets {D₁, …, Dₙ} confirmed present in `list_documents(P.id)`, after the project pool is closed and `open_project(P.path)` is called again, `list_documents(P.id)` returns a set containing exactly the non-deleted members of {D₁, …, Dₙ}.

### Property 9: SQLite authority over project.json

For all projects P where the `name` field in `project.json` differs from the `name` value in `project_meta`, `open_project(P.path)` returns the name stored in `project_meta`.

### Property 10: Failed creation atomicity

For all `create_project` calls that fail at any point after the project directory is created, the partially-created directory is removed before the error is returned, leaving the filesystem in its pre-call state.

---

## Dependencies

No new Rust or npm dependencies are added in Milestone 1 beyond what is already declared in `Cargo.toml` and `package.json`.

All required Rust crates are already present:
- `sqlx` 0.9 with `sqlite`, `runtime-tokio`, `macros`, `migrate`, `uuid` features
- `uuid` 1.x with `v4`, `serde` features
- `time` 0.3 with `serde` feature
- `serde` / `serde_json` 1.x
- `thiserror` 1.x
- `tokio` 1.x
- `tauri-plugin-dialog` 2.x
- `tauri-plugin-fs` 2.x

Required npm packages not yet installed (to be added to `apps/desktop/package.json`):
- `@tanstack/react-query` ^5 — async data fetching and mutation lifecycle
- `zustand` ^5 — shared client state

The `tempfile` crate should be added to `[dev-dependencies]` in `Cargo.toml` for integration tests.
