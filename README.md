# FRAMEWRIGHT

A professional local-first desktop screenplay-writing application.

## Requirements

- [Rust stable](https://rustup.rs/) (see `rust-toolchain.toml`)
- [Node.js 22 LTS](https://nodejs.org/)
- [pnpm 10](https://pnpm.io/) — `npm install -g pnpm@10`
- Linux: `libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf`

## Setup

```bash
pnpm install
```

## Development

```bash
pnpm dev        # launches Tauri dev window
pnpm typecheck  # TypeScript strict check (all packages)
pnpm lint       # ESLint
pnpm format     # Prettier (write)
```

## Rust checks

```bash
cd apps/desktop/src-tauri
SQLX_OFFLINE=true cargo build
SQLX_OFFLINE=true cargo clippy -- -D warnings
cargo test
```

## See also

- `docs/` — full product and engineering documentation
- `CONTRIBUTING.md` — developer workflow details
- `docs/decisions/` — Architecture Decision Records
