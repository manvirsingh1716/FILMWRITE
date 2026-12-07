# ADR-001: Tauri 2 as the Desktop Shell

- **Status:** Accepted
- **Date:** 2024-11
- **Decision owners:** Engineering

## Context

FRAMEWRIGHT is a local-first desktop application for professional screenplay writing. It needs a desktop shell that:
- Runs on Linux (primary), with cross-platform architecture for Windows and macOS.
- Allows a Rust backend for SQLite access, file I/O, and PDF rendering.
- Renders a React + TypeScript frontend.
- Avoids a hosted backend, Electron's high memory footprint, or complex native platform SDKs.

## Options considered

1. **Tauri 2** — Rust-native desktop shell, Vite/React frontend, WebKit2GTK on Linux.
2. **Electron** — Chromium-based, Node.js backend. Mature, large ecosystem, but heavy (100–300 MB baseline).
3. **Flutter** — Cross-platform, Dart language. Requires rewriting all backend logic in Dart.
4. **Native Qt/GTK** — Maximum performance, but very high development cost with no React.

## Decision

Use **Tauri 2** (pinned to 2.12.x stable).

Rationale:
- Rust backend is the best choice for safe SQLite access, file I/O, and future PDF rendering.
- Significantly smaller binary than Electron.
- Uses the system WebKit on Linux, which is already installed and battle-tested.
- Tauri's capability system supports least-privilege filesystem access by design.
- Active maintenance and growing ecosystem.

## Consequences

**Benefits:**
- Rust safety for all I/O and persistence operations.
- Small application bundle.
- Tauri IPC provides a clean, typed boundary between frontend and backend.

**Trade-offs:**
- WebKit on Linux may differ from Chrome in some CSS/JS behaviors. Test on WebKit.
- Tauri capabilities must be configured explicitly — no implicit filesystem or shell access.
- Tauri 3 (alpha) is in development; track migration when it reaches stable.

## Validation

- App launches on Ubuntu/Linux with webkit2gtk-4.1 installed.
- Rust backend can invoke Tauri commands from the React frontend.
- CI builds on Linux and Windows runners.
