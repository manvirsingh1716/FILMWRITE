# 12 — Decisions and Open Questions

## 1. Provisional decisions

| Topic | Decision |
|---|---|
| Product | FRAMEWRIGHT (working name) |
| Phase 1 scope | Professional screenplay writer only |
| Desktop framework | Tauri 2 |
| Frontend | React + TypeScript |
| Build | Vite |
| Editor | Tiptap / ProseMirror |
| Native backend | Rust |
| Database | SQLite, Rust-owned persistence |
| Architecture | Modular monolith |
| Storage | Local project directory/package |
| Default page | US Letter |
| Default screenplay font | Bundled licensed Courier-family 12 pt |
| Core operation | Offline, no account required |
| Future production features | Stable IDs/interfaces, implemented later |
| Future AI | Optional, not part of Phase 1 |

These decisions should be recorded as ADRs when implementation validates them.

## 2. Questions to validate before locking implementation

1. **Target OS for the first release:** Is Ubuntu/Linux the only initial release target, or should Windows packaging be part of the first public release?
2. **Screenplay standard:** Which exact published screenplay-format reference and representative scripts will be used as the formatting acceptance baseline?
3. **Font licensing:** Which Courier-family font will be bundled after license review?
4. **Page numbering:** Confirm the chosen convention for first screenplay page and title page.
5. **Dual dialogue:** Include in P0 or P1? It affects document schema and pagination.
6. **FDX scope:** Which Final Draft versions and constructs are mandatory for the first compatible release?
7. **A4:** P1 by default; confirm whether it is required for initial release.
8. **Revision colors:** Basic draft snapshots in P1; full production revision-color workflow is deferred.
9. **Project package:** Confirm directory package as the canonical user-facing format. A single-file archive can be an export/backup format.
10. **Minimum hardware:** Define reference machine and minimum supported window size.

## 3. ADR template

Create files under `docs/decisions/` using:

```text
# ADR-NNN: Short title

- Status: Proposed | Accepted | Superseded
- Date:
- Decision owners:

## Context
What problem or constraint requires a decision?

## Options considered
What realistic alternatives were considered?

## Decision
What are we choosing?

## Consequences
Benefits, trade-offs, migration implications and risks.

## Validation
How will we test whether this decision works?
```

## 4. Important warning

Do not claim exact StudioBinder or Final Draft feature parity based on marketing pages or screenshots. Maintain a feature comparison matrix based on verified behavior, and distinguish:
- Implemented and tested.
- Implemented with limitations.
- Planned.
- Not supported.

The product must be honest about format compatibility and formatting conventions.
