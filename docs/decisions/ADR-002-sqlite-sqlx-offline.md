# ADR-002: SQLite with SQLx 0.9 (Offline Mode)

- **Status:** Accepted
- **Date:** 2024-11
- **Decision owners:** Engineering

## Context

FRAMEWRIGHT is local-first. All project data — screenplay documents, metadata, settings, and recovery snapshots — must be stored locally without a network connection. The persistence layer must support:
- Transactions for multi-record writes (autosave safety).
- Migrations for schema evolution.
- Fast queries for scene/character navigation indexes.
- Compile-time query validation.

## Options considered

1. **SQLite + SQLx** — Pure Rust, compile-time SQL checking, async, well-maintained.
2. **SQLite + Diesel** — Synchronous ORM, more abstraction, compile-time type safety.
3. **SQLite + rusqlite** — Synchronous, lower-level, no compile-time SQL checking.
4. **Redb / Sled** — Embedded Rust key-value stores; not relational.
5. **Custom file format** — JSON/CBOR files; no query capability.

## Decision

Use **SQLite** via **SQLx 0.9** in offline mode.

Rationale:
- SQLx provides async access compatible with Tokio (Tauri's runtime).
- Compile-time `query!` macros catch SQL errors at build time.
- Offline mode (`SQLX_OFFLINE=true`) allows CI to build without a live database by committing a `sqlx-data.json` query cache.
- SQLite WAL mode supports concurrent reads while a write is in progress.
- SQLite's backup API (not raw file copy) is used for safe backups.

## Consequences

**Benefits:**
- Type-safe SQL from Rust.
- Transactions prevent partial writes.
- Schema migrations are versioned and deterministic.

**Trade-offs:**
- Developers must run `cargo sqlx prepare` after adding SQL queries and commit `sqlx-data.json`.
- Multiple application instances must not write to the same database concurrently (single-writer policy enforced by SQLite WAL + file locking).
- SQLite WAL sidecar files (`.sqlite-shm`, `.sqlite-wal`) must be included in backups; raw file copy is unsafe while the database is active.

## Validation

- `SQLX_OFFLINE=true cargo build` exits 0 in CI.
- Migrations run deterministically on each project open.
- Roundtrip test: create project → close → reopen → data intact.
