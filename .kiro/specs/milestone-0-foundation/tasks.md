# Implementation Plan: Milestone 0 — Engineering Foundation

## Overview

Scaffold the complete FRAMEWRIGHT monorepo from an empty directory. No product behavior is delivered. The milestone is complete when a clean clone can install dependencies, pass all CI checks, and launch a Tauri 2 window showing "FRAMEWRIGHT is loading…" with a working Rust→JS ping IPC roundtrip.

Stack: Tauri 2.12.6, React 19, TypeScript 5.8 strict, Vite 8, pnpm 10 workspaces, Tailwind CSS 4, Rust stable 1.100, SQLx 0.9 (offline), GitHub Actions CI.

## Tasks

- [x] 1. Create monorepo root files
  - Create `package.json` as the pnpm workspace root with the scripts defined in the design (`dev`, `build`, `tsc`, `lint`, `format`, `format:check`, `test`) and devDependencies (`typescript ^5.8.0`, `prettier ^3.x`, `eslint ^9.x`)
  - Create `pnpm-workspace.yaml` listing `apps/*` and `packages/*`
  - Create `.npmrc` with `auto-install-peers=true` and `shamefully-hoist=false`
  - Create `Cargo.toml` as the Rust workspace root referencing `apps/desktop/src-tauri` as the workspace member; include `[workspace.lints]` section from the design enforcing `-D warnings` for Clippy and denying Rust warnings
  - Create `rust-toolchain.toml` pinning `channel = "stable"` and specifying the minimum version noted in the design
  - Create `.gitignore` covering `node_modules`, `target`, `dist`, `.env*`, `*.log`, `*.DS_Store`
  - Create `.editorconfig` with standard settings (indent_style=space, indent_size=2, end_of_line=lf, charset=utf-8, trim_trailing_whitespace=true, insert_final_newline=true)
  - Create `README.md` with project name, one-line description, and "Getting Started" instructions (`pnpm install`, `pnpm dev`)
  - Create `CONTRIBUTING.md` documenting the SQLx offline workflow (`cargo sqlx prepare` + commit `sqlx-data.json`) and the CI gate
  - Create `scripts/.gitkeep` as a placeholder
  - _Requirements: 1.1, 1.2_

- [x] 2. Add tooling configuration files
  - [x] 2.1 Create Rust tooling config
    - Create `rustfmt.toml` with `edition = "2021"`, `max_width = 100`, `imports_granularity = "Module"`, `group_imports = "StdExternalCrate"`
    - Create `.clippy.toml` with `msrv = "1.100"`
    - Create `.cargo/config.toml` setting `[env] SQLX_OFFLINE = "true"` for CI builds
    - _Requirements: 1.3_

  - [x] 2.2 Create JavaScript/TypeScript tooling config
    - Create `.prettierrc` with standard settings (singleQuote: true, semi: false, printWidth: 100, tabWidth: 2, trailingComma: "all")
    - Create `eslint.config.mjs` matching the flat-config in the design exactly: `@typescript-eslint/no-explicit-any: 'error'`, `consistent-type-imports`, `no-unused-vars` with `argsIgnorePattern: '^_'`, react-hooks and react-refresh plugins
    - _Requirements: 1.3_

- [x] 3. Create shared-contracts package
  - [x] 3.1 Scaffold shared-contracts package
    - Create `packages/shared-contracts/package.json` with `name: "@framewright/shared-contracts"`, `type: "module"`, dependency on `zod ^3.0.0`
    - Create `packages/shared-contracts/tsconfig.json` with strict TypeScript settings
    - _Requirements: 2.3_

  - [x] 3.2 Implement IPC types and error contract
    - Create `packages/shared-contracts/src/ipc/ping.ts` with `PingRequestSchema`, `PingRequest`, `PingResponseSchema`, `PingResponse` exactly as specified in the design (Zod schemas)
    - Create `packages/shared-contracts/src/errors.ts` with `AppErrorSchema` and `AppError` type mirroring all 7 Rust `AppError` variants (`NotFound`, `PermissionDenied`, `Validation`, `Io`, `Database`, `Serialization`, `Internal`)
    - Create `packages/shared-contracts/src/index.ts` re-exporting from `./ipc/ping` and `./errors`
    - _Requirements: 2.3, 5.1_

  - [ ]* 3.3 Write unit tests for shared-contracts schemas
    - Configure Vitest in `packages/shared-contracts`
    - Test `PingResponseSchema` accepts a valid response object and rejects objects missing `echo` or `timestamp_ms`
    - Test `AppErrorSchema` correctly accepts each of the 7 error codes and rejects an unknown code
    - _Requirements: 2.3, 5.1_

- [x] 4. Create screenplay-model and screenplay-editor stub packages
  - Create `packages/screenplay-model/package.json` with `name: "@framewright/screenplay-model"`, `type: "module"`
  - Create `packages/screenplay-model/tsconfig.json`
  - Create `packages/screenplay-model/src/index.ts` exporting `SCREENPLAY_MODEL_VERSION = '0.0.1'`
  - Create `packages/screenplay-editor/package.json` with `name: "@framewright/screenplay-editor"`, `type: "module"`
  - Create `packages/screenplay-editor/tsconfig.json`
  - Create `packages/screenplay-editor/src/index.ts` exporting `SCREENPLAY_EDITOR_VERSION = '0.0.1'`
  - _Requirements: 2.4_

- [x] 5. Scaffold Tauri desktop app configuration
  - [x] 5.1 Create apps/desktop package and Vite config
    - Create `apps/desktop/package.json` with `name: "@framewright/desktop"`, dependencies (`@tauri-apps/api ^2.12.6`, `react ^19.0.0`, `react-dom ^19.0.0`, `zod ^3.0.0`) and devDependencies (`@tauri-apps/cli ^2.12.6`, `@vitejs/plugin-react ^4.0.0`, `@types/react ^19.0.0`, `@types/react-dom ^19.0.0`, `vite ^8.0.0`, `tailwindcss ^4.0.0`, `vitest ^3.0.0`, `typescript ^5.8.0`) and workspace reference to `@framewright/shared-contracts`
    - Create `apps/desktop/vite.config.ts` exactly as specified in the design (port 1420, `watch.ignored: ['**/src-tauri/**']`, platform-conditional build targets, `envPrefix`)
    - Create `apps/desktop/index.html` with `<div id="root">` and `<script type="module" src="/src/main.tsx">`
    - _Requirements: 2.1_

  - [x] 5.2 Create TypeScript configs for apps/desktop
    - Create `apps/desktop/tsconfig.json` with all strict flags from the design (`strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`, `noImplicitReturns`, `noFallthroughCasesInSwitch`, `exactOptionalPropertyTypes`, `useUnknownInCatchVariables`), `jsx: "react-jsx"`, `moduleResolution: "bundler"`
    - Create `apps/desktop/tsconfig.node.json` covering `vite.config.ts` and `tailwind.config.ts`
    - _Requirements: 2.1_

  - [x] 5.3 Create Tailwind and global styles
    - Create `apps/desktop/tailwind.config.ts` as specified in the design (darkMode: 'class', Courier Prime font family extension, CSS-variable-based color tokens)
    - Create `apps/desktop/src/styles/globals.css` with `@import "tailwindcss"`, all CSS custom properties listed in the design under `:root` (surfaces, text, borders, accent, semantic states, page/canvas, focus ring, motion tokens) and a `.dark` override block, plus the `@media (prefers-reduced-motion)` block setting durations to `0ms`
    - _Requirements: 2.1, 2.2_

- [x] 6. Create the Rust backend skeleton
  - [x] 6.1 Create src-tauri Cargo.toml and build.rs
    - Create `apps/desktop/src-tauri/Cargo.toml` with the crate name, all dependencies from the design (`tauri 2.12.6` with `devtools` feature, `tauri-plugin-shell 2`, `serde 1` with `derive`, `serde_json 1`, `sqlx 0.9` with sqlite/runtime-tokio-native-tls/macros/migrate features, `thiserror 1`, `tokio 1` with `full`)
    - Create `apps/desktop/src-tauri/build.rs` with `fn main() { tauri_build::build() }`
    - Create `apps/desktop/src-tauri/migrations/.gitkeep`
    - Create `apps/desktop/src-tauri/sqlx-data.json` with empty queries object `{}`
    - _Requirements: 3.1_

  - [x] 6.2 Create tauri.conf.json and capabilities
    - Create `apps/desktop/src-tauri/tauri.conf.json` with `identifier: "com.framewright.app"`, `productName: "FRAMEWRIGHT"`, pointing to `../dist` for bundle and `http://localhost:1420` for devUrl, window configured to show on startup
    - Create `apps/desktop/src-tauri/capabilities/default.json` granting only `core:default` capability (no filesystem, shell commands, or dialog permissions)
    - _Requirements: 3.1, 6.2_

  - [x] 6.3 Create Rust module stubs
    - Create `apps/desktop/src-tauri/src/application/mod.rs` with the `AppContext` placeholder struct and a comment noting it is replaced in M1
    - Create `apps/desktop/src-tauri/src/domain/mod.rs` as a stub with a comment that this module must never import Tauri, SQLx, or IO crates
    - Create `apps/desktop/src-tauri/src/infrastructure/mod.rs` as a stub with a comment that SQLite pool and filesystem adapters are added in M1
    - _Requirements: 3.2_

  - [x] 6.4 Implement AppError enum
    - Create `apps/desktop/src-tauri/src/error/mod.rs` with the `AppError` enum exactly as specified in the design: 7 variants (`NotFound`, `PermissionDenied`, `Validation`, `Io`, `Database`, `Serialization`, `Internal`), `#[derive(Debug, Error, Serialize)]`, `#[serde(tag = "code", content = "message")]`
    - Add the two `From` conversion impls for `std::io::Error` and `sqlx::Error`
    - _Requirements: 5.1_

  - [x] 6.5 Implement the ping command
    - Create `apps/desktop/src-tauri/src/commands/mod.rs` with `PingRequest` (deserializable), `PingResponse` (serializable), and the `ping` async Tauri command that returns `echo: request.message` and `timestamp_ms` from `SystemTime::now()`
    - _Requirements: 4.1_

  - [x] 6.6 Wire lib.rs and register the ping command
    - Create `apps/desktop/src-tauri/src/lib.rs` declaring all five modules (`commands`, `error`, `application`, `domain`, `infrastructure`), constructing `tauri::Builder::default()` with `tauri_plugin_shell::init()`, registering `commands::ping` via `tauri::generate_handler!`, and including the `#[cfg_attr(mobile, tauri::mobile_entry_point)]` pragma
    - _Requirements: 3.1, 4.1_

- [x] 7. Checkpoint — Rust backend compiles cleanly
  - Run `SQLX_OFFLINE=true cargo build` from the workspace root and confirm it exits 0
  - Run `cargo fmt --all --check` and confirm no formatting issues
  - Run `cargo clippy --all-targets --all-features -- -D warnings` and confirm zero warnings
  - Run `cargo test --all` and confirm all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 8. Create the React frontend skeleton
  - [x] 8.1 Create the typed IPC wrapper
    - Create `apps/desktop/src/lib/tauri.ts` with the `ping` function that calls `invoke<unknown>('ping', { request })` and validates the response with `PingResponseSchema.parse(raw)`, importing types from `@framewright/shared-contracts`; the function must never return `unknown` to its caller
    - _Requirements: 4.2_

  - [x] 8.2 Create App.tsx and main entry point
    - Create `apps/desktop/src/App.tsx` with the `App` component: a `useEffect` that calls `ping({ message: 'hello from react' })` on mount and logs the result, and a `<main className="app-shell">` returning `<p>FRAMEWRIGHT is loading…</p>`
    - Create `apps/desktop/src/main.tsx` calling `createRoot(document.getElementById('root')!).render(<App />)` with strict mode
    - Create `apps/desktop/src/vite-env.d.ts` with `/// <reference types="vite/client" />`
    - _Requirements: 4.2, 4.3_

- [x] 9. Download and place Courier Prime font files
  - Download the 4 Courier Prime font weights from the GitHub repository (`CourierPrime-Regular.ttf`, `CourierPrime-Bold.ttf`, `CourierPrime-Italic.ttf`, `CourierPrime-BoldItalic.ttf`) and place them under `apps/desktop/public/fonts/`
  - Add the SIL OFL 1.1 `LICENSE` file for the font in the same directory
  - Register the `@font-face` declarations for all 4 weights in `apps/desktop/src/styles/globals.css` pointing to `../fonts/CourierPrime-*.ttf`
  - _Requirements: 2.5_

- [x] 10. Write Rust unit tests
  - [x] 10.1 Write ping command unit tests
    - In `apps/desktop/src-tauri/src/commands/mod.rs`, add a `#[cfg(test)]` module
    - Write a test that constructs a `PingRequest` with a known message, calls `ping` via `.await`, and asserts `response.echo == request.message`
    - Write a test that asserts `response.timestamp_ms > 0`
    - _Requirements: 4.1_

  - [x] 10.2 Write AppError serialization tests
    - In `apps/desktop/src-tauri/src/error/mod.rs`, add a `#[cfg(test)]` module
    - Write tests that serialize each variant of `AppError` to JSON and assert the output matches `{ "code": "<Variant>", "message": "..." }` exactly, covering at least `NotFound`, `Internal`, and `Validation`
    - _Requirements: 5.1_

- [x] 11. Checkpoint — TypeScript compiles and lints cleanly
  - Run `pnpm install` to wire workspace dependencies
  - Run `pnpm -r tsc --noEmit` and confirm all packages typecheck at zero errors
  - Run `pnpm eslint .` and confirm zero violations
  - Run `pnpm prettier --check .` and confirm all files are formatted
  - Ensure all tests pass, ask the user if questions arise.

- [x] 12. Create ADR documents
  - Create `docs/decisions/ADR-001-tauri-2.md` covering context (cross-platform desktop shell), options (Electron, Tauri 2, Flutter desktop), decision (Tauri 2.12.6), and consequences (smaller binary, Rust expertise required, strict IPC boundary)
  - Create `docs/decisions/ADR-002-sqlite-sqlx-offline.md` covering context (local-first, CI without DB), options (SQLx online, rusqlite, Diesel), decision (SQLx 0.9 + SQLX_OFFLINE), and consequences (`cargo sqlx prepare` workflow)
  - Create `docs/decisions/ADR-003-tiptap-3.md` covering context (semantic screenplay node types), options (Tiptap 3, Slate.js, plain ProseMirror, Lexical), decision (Tiptap 3, added in M2)
  - Create `docs/decisions/ADR-004-printpdf-crate.md` covering context (PDF from Rust with physical page units), options (`printpdf`, `lopdf`, wkhtmltopdf, headless Chrome), decision (`printpdf` crate, added in M4)
  - Create `docs/decisions/ADR-005-courier-prime-font.md` covering context (industry-standard Courier-family font with redistribution license), options (Liberation Mono, Courier Prime SIL OFL, Courier New), decision (Courier Prime 4.213 SIL OFL 1.1)
  - _Requirements: 7.1_

- [x] 13. Create GitHub Actions CI workflow
  - Create `.github/workflows/ci.yml` with the three jobs defined in the design:
    - `lint-and-typecheck` (ubuntu-latest): checkout, Node 22 setup, pnpm install, `pnpm -r tsc --noEmit`, `pnpm eslint .`, `pnpm prettier --check .`
    - `rust-checks` (ubuntu-latest, `SQLX_OFFLINE=true`): checkout, `dtolnay/rust-toolchain@stable` with rustfmt+clippy components, `Swatinem/rust-cache@v2`, `cargo fmt --all --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test --all`
    - `build-smoke` (matrix: ubuntu-latest + windows-latest, needs both prior jobs): checkout, Node 22, pnpm, rust toolchain, rust-cache, conditional Linux system deps (`libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf`), `cargo build --release`, artifact upload
  - _Requirements: 6.1_

- [x] 14. Final checkpoint — full exit gate
  - Verify `pnpm install` succeeds on a clean install
  - Verify `pnpm -r tsc --noEmit` exits 0
  - Verify `pnpm eslint .` exits 0
  - Verify `pnpm prettier --check .` exits 0
  - Verify `SQLX_OFFLINE=true cargo build` exits 0
  - Verify `cargo clippy --all-targets --all-features -- -D warnings` exits 0
  - Verify `cargo test --all` exits 0
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster first pass; core functionality is covered by the non-optional tasks
- Each task references specific requirements for traceability
- Task 7 and 11 are checkpoints — they produce no new files; they validate what was built in the preceding tasks
- Task 14 is the milestone exit gate; it must pass before Milestone 0 is considered done
- The design has no Correctness Properties that require property-based tests (the properties are verified by unit tests and static analysis); `*`-marked tasks use standard unit tests
- Font files in task 9 must be downloaded from the upstream Courier Prime repository; the SIL OFL 1.1 license must accompany them
- `sqlx-data.json` is committed as an empty `{}` object in M0; developers must run `cargo sqlx prepare` and commit the updated file whenever a SQL query is added in M1+

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2.1", "2.2"] },
    { "id": 2, "tasks": ["3.1", "4"] },
    { "id": 3, "tasks": ["3.2"] },
    { "id": 4, "tasks": ["3.3", "5.1"] },
    { "id": 5, "tasks": ["5.2", "5.3", "6.1"] },
    { "id": 6, "tasks": ["6.2", "6.3", "6.4"] },
    { "id": 7, "tasks": ["6.5"] },
    { "id": 8, "tasks": ["6.6"] },
    { "id": 9, "tasks": ["7"] },
    { "id": 10, "tasks": ["8.1"] },
    { "id": 11, "tasks": ["8.2", "9"] },
    { "id": 12, "tasks": ["10.1", "10.2"] },
    { "id": 13, "tasks": ["11"] },
    { "id": 14, "tasks": ["12", "13"] },
    { "id": 15, "tasks": ["14"] }
  ]
}
```
