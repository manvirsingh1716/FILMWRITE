# Design Document: Milestone 0 — Engineering Foundation

## Overview

Milestone 0 establishes the FRAMEWRIGHT repository scaffold and engineering foundation. No user-facing product behavior is delivered; the output is a fully wired, verifiable project structure that every subsequent milestone builds on. The milestone is complete when a clean clone can install dependencies, run all checks, and launch a Tauri 2 desktop window showing "FRAMEWRIGHT is loading…" with a working Rust→JS ping IPC roundtrip.

The stack is: **Tauri 2.12.6** desktop shell, **React 19 + TypeScript strict + Vite 8** frontend, **pnpm 10 workspaces** monorepo, **Tailwind CSS 4** styling, **Rust stable 1.100** backend, **SQLx 0.9** (offline mode) for future SQLite access, and **GitHub Actions CI** (Linux + Windows).

---

## Architecture

### Component Diagram

```mermaid
graph TD
    subgraph "apps/desktop (Tauri app)"
        UI["React UI Layer<br/>(App.tsx, features/, components/)"]
        TauriInvoke["lib/tauri.ts<br/>(typed invoke wrapper)"]
        UI --> TauriInvoke
    end

    subgraph "src-tauri (Rust binary)"
        Commands["commands/<br/>(ping, future IPC handlers)"]
        Application["application/<br/>(use-case stubs, Phase 1+)"]
        Domain["domain/<br/>(pure business rules, Phase 1+)"]
        Infra["infrastructure/<br/>(SQLite, filesystem, Phase 1+)"]
        AppError["error/<br/>(AppError enum)"]
        Commands --> Application
        Application --> Domain
        Infra --> Domain
        Commands --> AppError
    end

    subgraph "packages/"
        ScreenplayModel["screenplay-model<br/>(domain types stub)"]
        ScreenplayEditor["screenplay-editor<br/>(Tiptap schema stub, Phase 2)"]
        SharedContracts["shared-contracts<br/>(IPC type stubs)"]
    end

    TauriInvoke -->|"Tauri IPC invoke()"| Commands
    UI --> SharedContracts
    Commands --> SharedContracts
    ScreenplayModel -.->|"future import"| Domain
    ScreenplayEditor -.->|"future import"| UI
```

**Dependency direction rule (enforced from day one):**

```
UI → lib/tauri.ts → Tauri IPC → commands → application → domain
infrastructure → domain interfaces
packages/shared-contracts ← UI and commands (shared types only)
```

The `domain` crate/module must never import React, Tauri APIs, SQLx, filesystem, or PDF libraries. The UI must never issue SQL or touch project files directly.

### Module Responsibilities

| Module | Location | Responsibility in M0 |
|---|---|---|
| React UI | `apps/desktop/src/` | Renders loading screen; calls `ping` via typed wrapper |
| `lib/tauri.ts` | `apps/desktop/src/lib/` | Type-safe `invoke` wrapper; single point for IPC calls |
| Tauri commands | `src-tauri/src/commands/` | Exposes `ping` command; scaffold for future commands |
| AppError | `src-tauri/src/error/` | Typed error enum used by all commands |
| `screenplay-model` | `packages/screenplay-model/` | Stub package; domain types added in M2 |
| `screenplay-editor` | `packages/screenplay-editor/` | Stub package; Tiptap extensions added in M2 |
| `shared-contracts` | `packages/shared-contracts/` | Zod schemas + TypeScript types for IPC payloads |
| SQLx migrations | `src-tauri/migrations/` | Empty directory; migration infrastructure wired |
| CI | `.github/workflows/ci.yml` | lint+typecheck, rust-checks, build-smoke (Linux + Windows) |

---

## Repository Directory Tree

The complete target file tree for the Milestone 0 deliverable:

```text
framewright/
├── .github/
│   └── workflows/
│       └── ci.yml
├── apps/
│   └── desktop/
│       ├── index.html
│       ├── package.json
│       ├── tsconfig.json
│       ├── tsconfig.node.json
│       ├── vite.config.ts
│       ├── tailwind.config.ts
│       ├── public/
│       │   └── fonts/
│       │       └── CourierPrime-Regular.ttf   (+ Bold, Italic, BoldItalic)
│       └── src/
│           ├── main.tsx
│           ├── App.tsx
│           ├── lib/
│           │   └── tauri.ts
│           ├── styles/
│           │   └── globals.css
│           └── vite-env.d.ts
├── apps/
│   └── desktop/
│       └── src-tauri/
│           ├── Cargo.toml
│           ├── build.rs
│           ├── tauri.conf.json
│           ├── capabilities/
│           │   └── default.json
│           ├── migrations/
│           │   └── .gitkeep
│           └── src/
│               ├── lib.rs
│               ├── commands/
│               │   └── mod.rs
│               ├── application/
│               │   └── mod.rs
│               ├── domain/
│               │   └── mod.rs
│               ├── infrastructure/
│               │   └── mod.rs
│               └── error/
│                   └── mod.rs
├── packages/
│   ├── screenplay-model/
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   └── src/
│   │       └── index.ts
│   ├── screenplay-editor/
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   └── src/
│   │       └── index.ts
│   └── shared-contracts/
│       ├── package.json
│       ├── tsconfig.json
│       └── src/
│           ├── index.ts
│           └── ipc/
│               └── ping.ts
├── docs/
│   ├── decisions/
│   │   ├── ADR-001-tauri-2.md
│   │   ├── ADR-002-sqlite-sqlx-offline.md
│   │   ├── ADR-003-tiptap-3.md
│   │   ├── ADR-004-printpdf-crate.md
│   │   └── ADR-005-courier-prime-font.md
│   └── (existing docs/ files unchanged)
├── scripts/
│   └── .gitkeep
├── .cargo/
│   └── config.toml                            (SQLX_OFFLINE=true for CI)
├── Cargo.toml                                 (workspace root)
├── Cargo.lock
├── package.json                               (pnpm workspace root)
├── pnpm-workspace.yaml
├── .npmrc
├── .prettierrc
├── eslint.config.mjs
├── rustfmt.toml
├── .clippy.toml
├── README.md
└── CONTRIBUTING.md
```

> **Note:** `src-tauri/` lives inside `apps/desktop/` per Tauri 2 convention. The Rust workspace root `Cargo.toml` at the repository root references `apps/desktop/src-tauri` as the workspace member.

---

## Technology Version Table

| Technology | Version | Justification / notes |
|---|---|---|
| Rust (stable) | 1.100 | Minimum for Tauri 2.12.x; pinned in `rust-toolchain.toml` |
| Tauri | 2.12.6 | LTS-track; avoids pre-release churn |
| Node.js | 22 LTS | Required by Vite 8 and pnpm 10 |
| pnpm | 10.x | Efficient workspace monorepo; deterministic installs |
| React | 19.x | Concurrent features; stable release |
| TypeScript | 5.8 | Strict mode; best inference with React 19 |
| Vite | 8.x | Plugin ecosystem for Tauri; fast HMR |
| Tailwind CSS | 4.x | CSS-first config; CSS variable tokens |
| SQLx | 0.9 | Compile-time query checking; offline mode for CI |
| Serde | 1.x | Rust JSON serialization |
| Tokio | 1.x | Async runtime (required by SQLx + Tauri) |
| Zod | 3.x | Runtime validation of IPC payloads on frontend |
| Lucide React | latest stable | Icon library |
| Courier Prime | 4.213 (SIL OFL 1.1) | Bundled screenplay font |

---

## CI Pipeline Structure

```mermaid
graph LR
    Push["git push / PR"] --> LT["job: lint-and-typecheck<br/>(ubuntu-latest)"]
    Push --> RC["job: rust-checks<br/>(ubuntu-latest)"]
    LT --> BS["job: build-smoke<br/>(matrix: ubuntu-latest, windows-latest)"]
    RC --> BS
```

### Job: `lint-and-typecheck`

Steps (in order):
1. `actions/checkout@v4`
2. `actions/setup-node@v4` (Node 22)
3. Install pnpm via `npm install -g pnpm@10`
4. `pnpm install --frozen-lockfile`
5. `pnpm -r tsc --noEmit` — TypeScript strict check across all packages
6. `pnpm eslint .` — ESLint flat config
7. `pnpm prettier --check .` — format check

### Job: `rust-checks`

Environment variable: `SQLX_OFFLINE=true`

Steps (in order):
1. `actions/checkout@v4`
2. `dtolnay/rust-toolchain@stable` with `components: rustfmt, clippy`
3. `Swatinem/rust-cache@v2` — cache Cargo registry + build artifacts
4. `cargo fmt --all --check`
5. `cargo clippy --all-targets --all-features -- -D warnings`
6. `cargo test --all`

### Job: `build-smoke`

Matrix: `[ubuntu-latest, windows-latest]`
Needs: `lint-and-typecheck`, `rust-checks`

Steps (in order):
1. `actions/checkout@v4`
2. `actions/setup-node@v4` (Node 22)
3. Install pnpm
4. `pnpm install --frozen-lockfile`
5. `dtolnay/rust-toolchain@stable`
6. `Swatinem/rust-cache@v2`
7. Install Linux system dependencies (conditional on `ubuntu-latest`): `libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf`
8. `cargo build --release` — builds the Tauri binary (not `tauri build` — no packaging in smoke)
9. Artifact upload: binary path for reference

---

## SQLx Offline Mode Build Flow

SQLx 0.9 compiles SQL queries against a live database by default. Offline mode allows CI to build without a running SQLite instance.

```mermaid
sequenceDiagram
    participant Dev as Developer (local)
    participant DB as SQLite (dev)
    participant Repo as Git repo
    participant CI

    Dev->>DB: cargo sqlx prepare
    DB-->>Dev: sqlx-data.json (query metadata)
    Dev->>Repo: git add sqlx-data.json && git commit
    CI->>Repo: checkout
    CI->>CI: SQLX_OFFLINE=true cargo build
    Note over CI: Reads sqlx-data.json,<br/>no live DB needed
```

**Implementation details:**
- `sqlx-data.json` is committed to `apps/desktop/src-tauri/` (alongside `Cargo.toml`).
- `.cargo/config.toml` at the repository root sets `[env] SQLX_OFFLINE = "true"` so CI picks it up without explicit env injection in every job.
- In M0, `sqlx-data.json` contains an empty queries object `{}` because no SQL queries exist yet.
- When a developer adds a query in M1+, they run `cargo sqlx prepare` locally and commit the updated file.
- The `CONTRIBUTING.md` documents this workflow explicitly.

---

## IPC Contract: `ping` Command

The `ping` command is the sole IPC command in M0. It proves the full Rust→JS roundtrip works.

### TypeScript side (request/response types)

```typescript
// packages/shared-contracts/src/ipc/ping.ts

import { z } from 'zod'

export const PingRequestSchema = z.object({
  message: z.string(),
})
export type PingRequest = z.infer<typeof PingRequestSchema>

export const PingResponseSchema = z.object({
  echo: z.string(),
  timestamp_ms: z.number(),
})
export type PingResponse = z.infer<typeof PingResponseSchema>
```

### Rust side (command signature)

```rust
// src-tauri/src/commands/mod.rs

use crate::error::AppError;
use serde::{Deserialize, Serialize};

#[derive(Debug, Deserialize)]
pub struct PingRequest {
    pub message: String,
}

#[derive(Debug, Serialize)]
pub struct PingResponse {
    pub echo: String,
    pub timestamp_ms: u64,
}

#[tauri::command]
pub async fn ping(request: PingRequest) -> Result<PingResponse, AppError> {
    let timestamp_ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|_| AppError::Internal("system time error".into()))?
        .as_millis() as u64;

    Ok(PingResponse {
        echo: request.message,
        timestamp_ms,
    })
}
```

### Frontend invoke call

```typescript
// apps/desktop/src/lib/tauri.ts

import { invoke } from '@tauri-apps/api/core'
import {
  PingRequest,
  PingResponse,
  PingResponseSchema,
} from '@framewright/shared-contracts'

export async function ping(request: PingRequest): Promise<PingResponse> {
  const raw = await invoke<unknown>('ping', { request })
  return PingResponseSchema.parse(raw)
}
```

### Usage in App.tsx (startup proof)

```typescript
// apps/desktop/src/App.tsx  (simplified)
import { useEffect } from 'react'
import { ping } from './lib/tauri'

export function App() {
  useEffect(() => {
    ping({ message: 'hello from react' })
      .then((r) => console.log('[ping]', r))
      .catch((e) => console.error('[ping error]', e))
  }, [])

  return (
    <main className="app-shell">
      <p>FRAMEWRIGHT is loading…</p>
    </main>
  )
}
```

---

## Error Handling Strategy

### AppError Enum (Rust)

```rust
// src-tauri/src/error/mod.rs

use serde::Serialize;
use thiserror::Error;

#[derive(Debug, Error, Serialize)]
#[serde(tag = "code", content = "message")]
pub enum AppError {
    #[error("not found: {0}")]
    NotFound(String),

    #[error("permission denied: {0}")]
    PermissionDenied(String),

    #[error("validation error: {0}")]
    Validation(String),

    #[error("io error: {0}")]
    Io(String),

    #[error("database error: {0}")]
    Database(String),

    #[error("serialization error: {0}")]
    Serialization(String),

    #[error("internal error: {0}")]
    Internal(String),
}
```

**Serialization contract:** `AppError` serializes to `{ "code": "NotFound", "message": "..." }` via `#[serde(tag = "code", content = "message")]`. The frontend can discriminate on `code` without parsing free-form strings.

**Conversion impls required (added as needed in future milestones):**

```rust
impl From<std::io::Error> for AppError {
    fn from(e: std::io::Error) -> Self {
        AppError::Io(e.to_string())
    }
}

impl From<sqlx::Error> for AppError {
    fn from(e: sqlx::Error) -> Self {
        AppError::Database(e.to_string())
    }
}
```

**Frontend error type mirror:**

```typescript
// packages/shared-contracts/src/index.ts

import { z } from 'zod'

export const AppErrorSchema = z.object({
  code: z.enum([
    'NotFound',
    'PermissionDenied',
    'Validation',
    'Io',
    'Database',
    'Serialization',
    'Internal',
  ]),
  message: z.string(),
})
export type AppError = z.infer<typeof AppErrorSchema>
```

**Rule:** No raw Rust `std::io::Error`, `sqlx::Error`, or `anyhow` errors must reach the Tauri IPC boundary. Every command converts to `AppError` before returning. No internal paths, stack traces, or database internals are surfaced to the frontend.

---

## CSS Token Strategy (Themes)

Tailwind CSS 4 uses a CSS-first config. All semantic tokens are defined as CSS custom properties in `globals.css` and referenced in `tailwind.config.ts`.

### Token groups

```css
/* apps/desktop/src/styles/globals.css */

@import "tailwindcss";

:root {
  /* Surfaces */
  --color-bg-base: ...;
  --color-bg-surface: ...;
  --color-bg-elevated: ...;

  /* Text */
  --color-text-primary: ...;
  --color-text-secondary: ...;
  --color-text-muted: ...;
  --color-text-disabled: ...;

  /* Borders */
  --color-border-default: ...;
  --color-border-subtle: ...;
  --color-border-focus: ...;

  /* Accent / brand */
  --color-accent: ...;
  --color-accent-hover: ...;

  /* Semantic states */
  --color-success: ...;
  --color-warning: ...;
  --color-error: ...;

  /* Page / screenplay canvas */
  --color-page-bg: ...;
  --color-canvas-bg: ...;

  /* Focus ring */
  --focus-ring-width: 2px;
  --focus-ring-offset: 2px;

  /* Spacing scale — not values, just the variable names defined here */
  /* Spacing uses Tailwind defaults; override via tw config if needed */

  /* Motion */
  --duration-fast: 100ms;
  --duration-normal: 200ms;
  --easing-default: ease-in-out;
}

.dark {
  /* dark mode overrides for every variable above */
}

@media (prefers-reduced-motion: reduce) {
  --duration-fast: 0ms;
  --duration-normal: 0ms;
}
```

**Rules:**
- No raw hex/rgb values in component files; always use a token variable.
- Light theme values live in `:root`; dark overrides live in `.dark` class (applied by React via Zustand theme state or `<html>` class toggle).
- The screenplay page canvas tokens (`--color-page-bg`, `--color-canvas-bg`) are distinct from app shell surface tokens — the page must always look like paper.
- Token naming follows the pattern `--color-{group}-{role}`.

---

## Components and Interfaces

### Tauri App Builder (`src-tauri/src/lib.rs`)

```rust
// src-tauri/src/lib.rs

mod commands;
mod error;
mod application;
mod domain;
mod infrastructure;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .invoke_handler(tauri::generate_handler![
            commands::ping,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
```

**Key invariants:**
- `invoke_handler!` macro registers every command. Adding a command requires both the Rust function and registration here.
- Module structure (`commands`, `error`, `application`, `domain`, `infrastructure`) is wired from day one even though sub-modules are stubs, so future additions never restructure `lib.rs`.
- Mobile entry point pragma is included for forward compatibility.

### Application and Domain Stubs

```rust
// src-tauri/src/application/mod.rs
// Stub — use-case types and traits added in Milestone 1+
pub struct AppContext; // placeholder; replaced in M1

// src-tauri/src/domain/mod.rs
// Stub — pure domain types; no Tauri/SQLx imports allowed here
// Domain must remain framework-agnostic.

// src-tauri/src/infrastructure/mod.rs
// Stub — SQLite pool, filesystem adapters added in M1
```

### Package Stubs

**`screenplay-model/src/index.ts`:**
```typescript
// Stub — screenplay domain types (nodes, marks, schema) added in Milestone 2
export const SCREENPLAY_MODEL_VERSION = '0.0.1'
```

**`screenplay-editor/src/index.ts`:**
```typescript
// Stub — Tiptap extensions and editor factory added in Milestone 2
export const SCREENPLAY_EDITOR_VERSION = '0.0.1'
```

**`shared-contracts/src/index.ts`:**
```typescript
export * from './ipc/ping'
export * from './errors'
```

---

## Key Configuration Files

### `pnpm-workspace.yaml`

```yaml
packages:
  - 'apps/*'
  - 'packages/*'
```

### `package.json` (workspace root)

```json
{
  "name": "framewright",
  "private": true,
  "version": "0.0.0",
  "scripts": {
    "dev": "pnpm --filter @framewright/desktop tauri dev",
    "build": "pnpm --filter @framewright/desktop tauri build",
    "tsc": "pnpm -r tsc --noEmit",
    "lint": "eslint .",
    "format": "prettier --write .",
    "format:check": "prettier --check .",
    "test": "pnpm -r test"
  },
  "devDependencies": {
    "typescript": "^5.8.0",
    "prettier": "^3.x",
    "eslint": "^9.x"
  }
}
```

### `tsconfig.json` (strict settings, `apps/desktop/`)

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "bundler",
    "resolveJsonModule": true,
    "allowImportingTsExtensions": true,
    "verbatimModuleSyntax": true,
    "noEmit": true,
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitOverride": true,
    "noImplicitReturns": true,
    "noFallthroughCasesInSwitch": true,
    "exactOptionalPropertyTypes": true,
    "useUnknownInCatchVariables": true,
    "forceConsistentCasingInFileNames": true,
    "skipLibCheck": false,
    "jsx": "react-jsx"
  },
  "include": ["src"],
  "references": [{ "path": "./tsconfig.node.json" }]
}
```

**`tsconfig.node.json`** covers `vite.config.ts` and `tailwind.config.ts` with `"module": "ESNext"` and `"moduleResolution": "bundler"`.

### `eslint.config.mjs` (flat config)

```javascript
// eslint.config.mjs
import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'

export default tseslint.config(
  { ignores: ['**/dist', '**/node_modules', '**/target'] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.strictTypeChecked],
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      parserOptions: {
        project: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
)
```

### `rustfmt.toml`

```toml
edition = "2021"
max_width = 100
imports_granularity = "Module"
group_imports = "StdExternalCrate"
```

### `.clippy.toml`

```toml
# Applied via RUSTFLAGS or Cargo.toml [lints] — Clippy config file is advisory
# Actual deny-warnings is enforced via CI flag: cargo clippy -- -D warnings
msrv = "1.100"
```

**`Cargo.toml` workspace lints section** (enforces `-D warnings` at the workspace level):

```toml
[workspace.lints.clippy]
all = "warn"
pedantic = "warn"

[workspace.lints.rust]
warnings = "deny"
```

### `vite.config.ts`

```typescript
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(async () => ({
  plugins: [react()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    watch: {
      ignored: ['**/src-tauri/**'],
    },
  },
  envPrefix: ['VITE_', 'TAURI_ENV_'],
  build: {
    target: process.env.TAURI_ENV_PLATFORM === 'windows' ? 'chrome105' : 'chrome110',
    minify: !process.env.TAURI_ENV_DEBUG ? 'esbuild' : false,
    sourcemap: !!process.env.TAURI_ENV_DEBUG,
  },
}))
```

### `tailwind.config.ts`

Tailwind CSS 4 is CSS-first; `tailwind.config.ts` is minimal:

```typescript
import type { Config } from 'tailwindcss'

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // All semantic colors resolved via CSS variables — defined in globals.css
        // e.g. bg: 'var(--color-bg-base)'
      },
      fontFamily: {
        screenplay: ['Courier Prime', 'Courier New', 'monospace'],
      },
    },
  },
  plugins: [],
} satisfies Config
```

---

## Algorithmic Pseudocode

### Main Algorithm: Startup Sequence

```pascal
ALGORITHM framewright_startup
INPUT: none
OUTPUT: visible Tauri window with "FRAMEWRIGHT is loading…"

BEGIN
  // Rust side
  SEQUENCE tauri_app_init
    builder ← tauri::Builder::default()
    builder.plugin(shell_plugin)
    builder.invoke_handler([ping_command])
    app ← builder.run(generate_context())
    ASSERT app started without error
  END SEQUENCE

  // Frontend side (React)
  SEQUENCE react_bootstrap
    root ← createRoot(document.getElementById("root"))
    root.render(<App />)
  END SEQUENCE

  // App component mount
  SEQUENCE app_mount
    ON componentDidMount:
      result ← await ping({ message: "hello from react" })
      log("[ping]", result)   // proves full IPC roundtrip
    
    RENDER:
      <main class="app-shell">
        "FRAMEWRIGHT is loading…"
      </main>
  END SEQUENCE
END
```

### Algorithm: Typed IPC Invoke

```pascal
ALGORITHM typed_invoke(command_name, request_payload)
INPUT: command_name: string, request_payload: unknown
OUTPUT: validated response or throws AppError

BEGIN
  raw_result ← await tauri.invoke(command_name, request_payload)
  
  IF invoke throws THEN
    error ← AppErrorSchema.parse(thrown_value)
    THROW error
  END IF
  
  validated ← ResponseSchema.parse(raw_result)
  RETURN validated
END
```

**Preconditions:**
- `command_name` matches a registered Tauri command.
- `request_payload` satisfies the command's Zod request schema.

**Postconditions:**
- Returns typed `PingResponse` if successful.
- Throws a parsed `AppError` if the command returns an error.
- Never returns `unknown` to callers.

---

## ADR File Structure

Each ADR lives under `docs/decisions/` and follows this template (from `docs/12_DECISIONS_AND_OPEN_QUESTIONS.md`):

```markdown
# ADR-NNN: Short title

- Status: Accepted
- Date: YYYY-MM-DD
- Decision owners: Engineering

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

### ADR Summary Table

| ADR | Title | Status |
|---|---|---|
| ADR-001 | Tauri 2 as desktop shell | Accepted |
| ADR-002 | SQLite + SQLx 0.9 offline mode | Accepted |
| ADR-003 | Tiptap 3 on ProseMirror as editor | Accepted |
| ADR-004 | `printpdf` crate as PDF renderer | Accepted |
| ADR-005 | Courier Prime (SIL OFL 1.1) bundled font | Accepted |

**ADR-001: Tauri 2** — context: needed a cross-platform desktop shell with native menus, tray, and filesystem access without Electron's memory overhead. Options: Electron, Tauri 2, Flutter desktop. Decision: Tauri 2.12.6, using the Rust backend for all persistence and IPC. Consequences: smaller binary, Rust expertise required; Tauri IPC boundary must be strictly typed.

**ADR-002: SQLite + SQLx offline** — context: local-first; no hosted database; CI must build without a running SQLite server. Options: SQLx online, rusqlite (no compile-time check), SQLite via Diesel. Decision: SQLx 0.9 with `SQLX_OFFLINE=true` and committed `sqlx-data.json`. Consequences: developer must run `cargo sqlx prepare` after adding queries; CI is clean.

**ADR-003: Tiptap 3 on ProseMirror** — context: screenplay requires semantic node types (scene_heading, action, character, etc.), not generic styled paragraphs. Options: Tiptap 3, Slate.js, plain ProseMirror, Lexical. Decision: Tiptap 3 (adds M2). Consequences: custom schema extensions required; ProseMirror schema is the canonical editor representation.

**ADR-004: `printpdf` crate** — context: PDF must be generated from the Rust backend using physical page units; browser `window.print()` is insufficient. Options: `printpdf`, `lopdf`, wkhtmltopdf via shell, headless Chrome. Decision: `printpdf` crate (adds M4). Consequences: layout math in Rust; no HTML rendering pipeline needed.

**ADR-005: Courier Prime** — context: screenplay industry standard requires a Courier-family monospaced 12pt font; must be bundled and licensed for redistribution. Options: Liberation Mono (not Courier), Courier Prime (SIL OFL 1.1), Courier New (not freely redistributable). Decision: Courier Prime 4.213, SIL OFL 1.1. Consequences: font file committed to repo; license file included.

---

## Error Handling

### Error Scenario 1: Tauri IPC failure

**Condition:** A Tauri command returns `Err(AppError)`.
**Response:** `lib/tauri.ts` catches the thrown value, parses it with `AppErrorSchema`, and re-throws a typed `AppError`.
**Recovery:** Callers receive a discriminated `AppError` and can branch on `code`. In M0, `App.tsx` logs to console. In M1+, errors surface via UI toast/status.

### Error Scenario 2: Zod parse failure on IPC response

**Condition:** Rust changes response shape without updating the TypeScript contract.
**Response:** `PingResponseSchema.parse(raw)` throws a `ZodError` at runtime.
**Recovery:** Treated as a contract violation; always a programming error in M0, never a user-facing condition. Logged to console. CI type-checking and tests prevent this in production.

### Error Scenario 3: `cargo build` fails due to SQLx query drift

**Condition:** `sqlx-data.json` is out of sync with SQL queries in source.
**Response:** Build fails with a SQLx compile error citing the mismatched query.
**Recovery:** Developer runs `cargo sqlx prepare` and commits the updated `sqlx-data.json`. Documented in `CONTRIBUTING.md`.

---

## Testing Strategy

### Unit Testing

**Rust unit tests** (`cargo test --all`):
- `src-tauri/src/commands/mod.rs`: test `ping` returns the input message in `echo` and a positive `timestamp_ms`.
- `src-tauri/src/error/mod.rs`: test `AppError` serializes to the expected `{ code, message }` JSON shape.

**TypeScript unit tests** (Vitest):
- `packages/shared-contracts`: test `PingResponseSchema` accepts valid responses and rejects missing fields.
- `packages/shared-contracts`: test `AppErrorSchema` correctly discriminates all error codes.

### Integration Testing

No integration tests in M0. The IPC roundtrip is validated manually against the exit gate checklist and by the build-smoke CI job.

### Property-Based Testing

No property-based tests in M0. The `AppError` serialization shape has only finitely many variants; example-based tests are sufficient.

### End-to-End

No Playwright tests in M0. E2E tests are added in M3 once the editor and writing workflow exist.

### Exit Gate Checklist (CI-enforced)

| Check | Command | Job |
|---|---|---|
| TypeScript strict compile | `pnpm -r tsc --noEmit` | lint-and-typecheck |
| ESLint | `pnpm eslint .` | lint-and-typecheck |
| Prettier | `pnpm prettier --check .` | lint-and-typecheck |
| Rust format | `cargo fmt --all --check` | rust-checks |
| Clippy (deny warnings) | `cargo clippy --all-targets --all-features -- -D warnings` | rust-checks |
| Rust tests | `cargo test --all` | rust-checks |
| Rust binary build | `cargo build --release` | build-smoke (Linux + Windows) |

Manual gate (not in CI for M0):
- `pnpm tauri dev` launches window on developer machine.
- Ping log appears in browser console.

---

## Performance Considerations

Milestone 0 has no end-user performance requirements. The only relevant performance constraint is **cold CI time**: the `Swatinem/rust-cache@v2` action caches the Cargo registry and incremental build artifacts to keep `cargo build --release` under 10 minutes on first-run Linux CI and under 15 minutes on Windows.

---

## Security Considerations

- **Tauri capabilities** (`capabilities/default.json`): grant only `core:default` in M0. No filesystem, shell, or dialog permissions are opened until the commands that use them are implemented.
- **No arbitrary shell exposure**: the `tauri-plugin-shell` is initialized but no `Command::new` calls exist in M0.
- **No remote content**: the Tauri `webviewUrl` points to `localhost:1420` (dev) or `dist/index.html` (prod). No external URLs are loaded.
- **CSP**: Tauri 2 default CSP is kept; not loosened.
- **No secrets in source**: `sqlx-data.json` contains only query metadata, no connection strings. All Cargo credentials are in environment variables, not committed files.

---

## Dependencies

### Rust dependencies (`Cargo.toml`)

```toml
[dependencies]
tauri = { version = "2.12.6", features = ["devtools"] }
tauri-plugin-shell = "2"
serde = { version = "1", features = ["derive"] }
serde_json = "1"
sqlx = { version = "0.9", features = ["sqlite", "runtime-tokio-native-tls", "macros", "migrate"] }
thiserror = "1"
tokio = { version = "1", features = ["full"] }

[build-dependencies]
tauri-build = { version = "2", features = [] }
```

### Node dependencies (`apps/desktop/package.json`)

```json
{
  "dependencies": {
    "@tauri-apps/api": "^2.12.6",
    "react": "^19.0.0",
    "react-dom": "^19.0.0",
    "zod": "^3.0.0"
  },
  "devDependencies": {
    "@tauri-apps/cli": "^2.12.6",
    "@vitejs/plugin-react": "^4.0.0",
    "@types/react": "^19.0.0",
    "@types/react-dom": "^19.0.0",
    "vite": "^8.0.0",
    "tailwindcss": "^4.0.0",
    "vitest": "^3.0.0",
    "typescript": "^5.8.0"
  }
}
```

### Package dependencies

`shared-contracts` depends on: `zod`
`screenplay-model` depends on: nothing (pure types)
`screenplay-editor` depends on: nothing in M0 (Tiptap added in M2)

---

## Data Models

Milestone 0 defines the IPC payload types and the error contract. No SQLite schema tables exist yet — those are added in Milestone 1.

### PingRequest

| Field | Type | Constraint |
|---|---|---|
| `message` | `string` | Non-empty; arbitrary UTF-8 text |

### PingResponse

| Field | Type | Constraint |
|---|---|---|
| `echo` | `string` | Exact copy of `PingRequest.message` |
| `timestamp_ms` | `number` (u64) | Unix epoch milliseconds at time of command execution; > 0 |

### AppError

| Field | Type | Constraint |
|---|---|---|
| `code` | `AppErrorCode` enum | One of: `NotFound`, `PermissionDenied`, `Validation`, `Io`, `Database`, `Serialization`, `Internal` |
| `message` | `string` | Human-readable error detail; must not contain raw stack traces or database internals |

The `code` field enables frontend switch/match without string parsing. The `message` field is for logging and developer-facing display only — it is not shown verbatim in production UI.

---

## Correctness Properties

The following invariants must hold for every future change that touches M0 infrastructure:

### Property 1: IPC echo identity

For all valid `PingRequest` values `r`, `ping(r).echo === r.message`. The Rust command returns the input message unchanged.

### Property 2: Error code exhaustiveness

The `AppError` Zod schema's `code` enum contains exactly the same variants as the Rust `AppError` enum. Any addition to either side is a breaking contract change and requires both sides to be updated in the same commit.

### Property 3: Dependency direction integrity

No file under `src-tauri/src/domain/` imports from `tauri`, `sqlx`, or any filesystem/IO crate. Verified by Clippy lint rules and code review on every PR.

### Property 4: No untyped IPC surface

No TypeScript file uses `any` as the type of an IPC call result. ESLint rule `@typescript-eslint/no-explicit-any: 'error'` enforces zero suppressions in M0.

### Property 5: SQLx offline build

`SQLX_OFFLINE=true cargo build` succeeds on a machine with no SQLite database present, using only the committed `sqlx-data.json`. Enforced by the `rust-checks` CI job.

### Property 6: CI gate is authoritative

A milestone is not considered complete if any CI job is red. Manual test results do not override a failing CI check.
