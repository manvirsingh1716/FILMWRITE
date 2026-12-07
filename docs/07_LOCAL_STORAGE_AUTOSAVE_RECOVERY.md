# 07 — Local Storage, Autosave and Recovery

## 1. Local-first requirements

- Core writing must work offline.
- No account or network connection is required.
- User chooses where project folders live.
- Project files must be understandable, portable and documented.
- Never store the only copy of user content in an application cache or temporary directory.

## 2. Project package proposal

A project is a directory with a documented structure:

```text
My Screenplay/
├── project.json
├── project.sqlite
├── assets/
│   └── references/
├── exports/
└── backups/
```

The exact layout may evolve, but the project manifest must identify the project format version and database schema version.

Do not place generated temporary files or unbounded caches in the user-facing project root.

## 3. Database responsibilities

SQLite stores:
- Project metadata.
- Document metadata.
- Canonical serialized screenplay documents.
- Title-page metadata.
- Indexed scene and character metadata.
- Revision snapshots and recovery records.
- Project-level settings.

Use foreign keys and constraints. Use migrations for schema changes. Use transactions for multi-record writes.

Do not duplicate full screenplay text in multiple tables unless there is a documented reason. Derived indexes must be rebuildable.

## 4. Autosave model

Recommended behavior:
- Editor transactions mark the document dirty.
- Debounce routine persistence to avoid writing on every keystroke.
- Also enforce a maximum unsaved interval so continuous typing cannot postpone saving indefinitely.
- Flush pending changes on explicit save, document switch, project close, and orderly application shutdown.
- Use transactional writes.
- Display Saving, Saved, and Save failed states.
- A save failure must retain the unsaved in-memory document and offer retry/recovery. Never show Saved when persistence failed.

Choose actual debounce/max interval values through usability and crash testing; document them in settings/implementation.

## 5. Recovery

- Maintain a last-committed document.
- Create periodic recovery snapshots or an append-only recovery journal.
- On startup, detect incomplete/dirty sessions.
- Offer recovery when a newer valid recovery state exists.
- Do not silently overwrite the last committed state.
- Let the user inspect or restore recovered content.
- Clean up obsolete recovery data only after a successful save and retention policy check.

## 6. Backups

P0:
- Manual project backup.
- Automatic rotating backups.
- Restore from backup to a new location by default.
- Validate backup contents before replacing anything.
- Show backup timestamp and project identity.
- Never restore over the only existing project copy without explicit confirmation.

## 7. File safety

- Use safe path handling and validate paths against the selected project root.
- Avoid path traversal when extracting/importing archives.
- Write exports and manifests to temporary files before replacing destinations.
- Detect missing, locked, read-only or externally modified project files.
- Handle insufficient disk space.
- Handle application crash during writes.
- Do not assume a project folder is always writable.

## 8. SQLite operational choices

- Use transactions and foreign keys.
- Evaluate WAL mode for concurrent readers and writes.
- Define checkpoint/close behavior.
- Do not allow multiple application instances to corrupt or race on the same project. Use a lock/lease strategy or safe single-writer policy.
- Run integrity checks where appropriate.
- Document backup behavior for SQLite databases, including WAL sidecar handling. Prefer SQLite's supported backup mechanism over copying only the main database file while it is active.

## 9. Data ownership and privacy

- No telemetry by default in Phase 1.
- No project content leaves the machine.
- Do not add cloud calls or remote fonts.
- Any future network feature must be explicit, opt-in, and separately documented.
