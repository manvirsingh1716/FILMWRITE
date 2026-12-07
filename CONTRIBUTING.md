# Contributing to FRAMEWRIGHT

## Development environment

1. Install Rust stable via [rustup](https://rustup.rs/). The `rust-toolchain.toml` pins the channel.
2. Install Node.js 22 LTS and pnpm 10 (`npm install -g pnpm@10`).
3. On Linux, install system dependencies:
   ```bash
   sudo apt-get install libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf
   ```
4. Run `pnpm install` from the repository root.

## Running the app

```bash
pnpm dev
```

This runs `tauri dev` inside `apps/desktop/`, starting the Vite dev server and the Tauri window.

## Checks before committing

```bash
pnpm typecheck        # tsc --noEmit across all packages
pnpm lint             # ESLint
pnpm format:check     # Prettier
cd apps/desktop/src-tauri && SQLX_OFFLINE=true cargo clippy -- -D warnings
cd apps/desktop/src-tauri && cargo test
```

## SQLx offline mode

This project uses SQLx compile-time query checking. CI builds without a live database using SQLx's offline mode.

- The file `apps/desktop/src-tauri/sqlx-data.json` is committed to git and contains pre-validated query metadata.
- When you add or modify a SQL query, run `cargo sqlx prepare` from `apps/desktop/src-tauri/` with a live dev database (`DATABASE_URL=sqlite:./dev.sqlite`) and commit the updated `sqlx-data.json`.
- The `.cargo/config.toml` sets `SQLX_OFFLINE=true` globally so CI never needs a live database.
- The `dev.sqlite` file is gitignored.

## Architecture rules

- Domain logic must not import React, Tauri APIs, SQLx, or filesystem code.
- The UI must only call Tauri commands through `apps/desktop/src/lib/tauri.ts`.
- Use typed contracts from `packages/shared-contracts/` for all IPC payloads.
- See `docs/03_TECHNICAL_ARCHITECTURE.md` for the full dependency direction rules.

## Code style

- TypeScript strict mode is enforced. No `any` without an inline justification comment.
- Rust: `rustfmt` and `clippy -D warnings` must pass.
- Prettier and ESLint must pass for all JS/TS files.

## ADRs

Significant architectural decisions are documented as ADRs in `docs/decisions/`. Use the template in `docs/12_DECISIONS_AND_OPEN_QUESTIONS.md`. Number sequentially from ADR-006 for new decisions.
