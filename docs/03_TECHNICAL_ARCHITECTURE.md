# 03 — Technical Architecture

## 1. Architecture style

Use a **modular monolith** with explicit boundaries between:
- Presentation (React).
- Application use cases.
- Domain rules and document model.
- Infrastructure (SQLite, filesystem, import/export, PDF).

Do not introduce microservices, a hosted backend, Kubernetes, or a distributed event system for this local desktop product.

## 2. Approved baseline stack

- Desktop shell: Tauri 2.
- Frontend: React + TypeScript, strict mode.
- Build tooling: Vite.
- Package manager: pnpm workspaces.
- Styling: Tailwind CSS and a small, accessible component system (shadcn/ui components may be adapted, not blindly accepted).
- Icons: Lucide.
- Editor: Tiptap on ProseMirror, with custom screenplay schema/extensions.
- Frontend local UI state: Zustand only where shared client state is genuinely needed.
- Async command/query lifecycle: TanStack Query where useful; do not create a fake network layer for every local operation.
- Native backend: Rust.
- Database: SQLite, accessed from Rust using SQLx or a similarly well-supported Rust SQLite layer.
- Serialization: Serde.
- Frontend validation: Zod for external/UI boundaries where useful.
- Tests: Vitest, React Testing Library, Playwright or Tauri E2E tooling, Rust unit/integration tests.
- Formatting/linting: Prettier, ESLint, rustfmt, Clippy.

Before pinning versions, check current stable compatibility of Tauri, its plugins, Rust, Node, and the selected editor packages. Commit lockfiles.

## 3. Dependency direction

Allowed dependency direction:

`UI -> application commands/queries -> domain`

`application -> domain interfaces`

`infrastructure -> domain/application interfaces`

The domain must not import React, Tauri APIs, SQLx, filesystem code, or PDF libraries.

The UI must not issue arbitrary SQL or directly manipulate project files. It calls typed Tauri commands or a typed frontend adapter.

## 4. Suggested repository structure

Start small; add folders only when they contain real code.

```text
framewright/
├── apps/
│   └── desktop/
│       ├── src/
│       │   ├── app/
│       │   │   ├── router/
│       │   │   └── providers/
│       │   ├── components/
│       │   │   ├── ui/
│       │   │   └── layout/
│       │   ├── features/
│       │   │   ├── projects/
│       │   │   ├── screenplay/
│       │   │   ├── scenes/
│       │   │   ├── characters/
│       │   │   ├── outline/
│       │   │   ├── search/
│       │   │   └── settings/
│       │   ├── lib/
│       │   ├── stores/
│       │   └── styles/
│       └── src-tauri/
│           ├── src/
│           │   ├── commands/
│           │   ├── application/
│           │   ├── domain/
│           │   ├── infrastructure/
│           │   ├── persistence/
│           │   ├── error/
│           │   └── lib.rs
│           ├── migrations/
│           ├── capabilities/
│           └── tauri.conf.json
├── packages/
│   ├── screenplay-model/
│   ├── screenplay-editor/
│   ├── screenplay-parser/
│   ├── screenplay-export/
│   ├── design-system/
│   ├── shared-contracts/
│   └── test-fixtures/
├── docs/
├── scripts/
├── package.json
├── pnpm-workspace.yaml
└── README.md
```

Do not split a package merely to make the folder tree look sophisticated. A package is justified by independent responsibility, reuse, or testability.

## 5. Domain modules

### Projects
Project lifecycle, metadata, storage location, project manifest, backup/restore.

### Screenplay documents
Document lifecycle and canonical screenplay content.

### Editor
Tiptap/ProseMirror schema, commands, input rules, keyboard behavior, selection and editor UI adapters.

### Scenes and characters
Derived/indexed metadata linked to stable IDs in the canonical document. Avoid storing divergent copies of screenplay text.

### Import/export
Fountain, plain text, FDX, PDF and project archive adapters.

### Persistence
SQLite repositories, migrations, transactions, recovery snapshots.

### Settings
Application preferences and per-project writing preferences.

## 6. Tauri command boundary

Expose narrow, typed commands such as:
- `create_project`
- `open_project`
- `close_project`
- `list_recent_projects`
- `create_document`
- `load_document`
- `save_document_transaction`
- `export_pdf`
- `import_fountain`
- `export_fountain`
- `create_backup`
- `restore_backup`

Command names are illustrative. Group and version contracts consistently.

Commands must:
- Validate arguments.
- Return typed success/error results.
- Avoid leaking raw database or filesystem errors to users.
- Enforce project-root boundaries.
- Avoid blocking the UI thread for long operations.
- Support cancellation/progress for lengthy imports/exports where needed.

## 7. State ownership

- ProseMirror owns the active editing transaction/state.
- The canonical persisted document is the serialized semantic document.
- React state owns transient UI state (panels, dialogs, selected view, theme).
- SQLite owns durable project metadata and persisted documents.
- Derived scene/character indexes are rebuildable from canonical document content.
- Do not keep multiple independently mutable copies of screenplay content.

## 8. Future extensibility

Future production features should consume stable domain IDs and application-level interfaces. Do not implement production modules in Phase 1.

Future AI must be an optional adapter/service boundary. It must not be required for editing, saving, import, export, or PDF generation.
