# ADR-003: Tiptap 3 as the ProseMirror Editor Framework

- **Status:** Accepted
- **Date:** 2024-11
- **Decision owners:** Engineering

## Context

The screenplay editor is the core user experience. It needs:
- A semantic document model (node types: scene_heading, action, character, dialogue, etc.).
- Keyboard-first element navigation and transitions.
- Custom extensions for screenplay-specific behavior.
- Undo/redo, find/replace, autocomplete.
- Serialization that does not depend on the editor DOM.

ProseMirror is the foundation. The question is whether to use it directly or through a framework.

## Options considered

1. **Tiptap 3** (on ProseMirror) — Stable since 2024, clean extension API, TypeScript-first.
2. **Tiptap 2** — Previous major version; different extension API, less TypeScript-strict.
3. **ProseMirror directly** — Maximum control, but far more boilerplate for every extension.
4. **Slate.js** — React-first, but less mature plugin system and serialization model.
5. **Lexical** — Facebook's editor; good React integration but less screenplay-specific extension experience.

## Decision

Use **Tiptap 3** (the current stable major version).

Rationale:
- Tiptap 3 is the actively maintained major version; Tiptap 2 is in maintenance mode.
- The extension API in Tiptap 3 is cleaner and more TypeScript-friendly.
- Custom node extensions for all required screenplay element types are straightforward.
- Serialization (`.getJSON()` / `setContent()`) returns the ProseMirror document JSON, not DOM HTML.

**Dual dialogue note:** The ProseMirror schema will include an open extension point for a `dual_dialogue` node. Implementation is deferred to P1. This prevents the schema from needing a breaking version bump when dual dialogue is added.

## Consequences

**Benefits:**
- Rich extension ecosystem (Tiptap extensions for common behaviors can be adapted).
- Clean TypeScript types for all extension classes and commands.
- Serialization is decoupled from the DOM.

**Trade-offs:**
- Tiptap 3 is a newer major version; some community packages may still target Tiptap 2.
- Custom screenplay node extensions require understanding ProseMirror's schema model.
- Must validate that all required keyboard behaviors work in WebKit (Tauri's renderer on Linux).

## Validation

- All required screenplay node types render and edit correctly.
- Serialization round-trips preserve element types and stable IDs.
- Keyboard navigation follows the spec in `docs/05_SCREENPLAY_EDITING_BEHAVIOR.md`.
