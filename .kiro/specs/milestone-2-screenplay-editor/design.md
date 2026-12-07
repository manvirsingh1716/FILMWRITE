# Design Document: Milestone 2 — Canonical Screenplay Model and Basic Editor

## Overview

Milestone 2 delivers the core editing capability of FRAMEWRIGHT: a semantic
screenplay editor built on Tiptap 3 / ProseMirror, backed by a versioned
document model persisted in SQLite. When this milestone is complete, a writer
can open a project, type a full screenplay using all standard element types,
save the document, close the app, and reopen it without any loss of text,
element types, or stable IDs.

The milestone is strictly scoped to: the ProseMirror schema definition, eight
Tiptap extension classes, keyboard input rules (Enter / Tab / Backspace per
element), basic text entry / selection / copy / paste / undo / redo, a
round-trip serialization boundary, two new Tauri IPC commands (`save_document`
and `load_document`), one SQLite migration, an autosave hook with save-status
UI, and the `ScreenplayEditor` React component replacing the placeholder in
`WorkspaceShell`.

This design does **not** include: pagination, PDF export, Fountain import/export,
character autocomplete, scene navigator, word-count display, or find/replace.
Those are Milestone 3 and later.

---

## Architecture

```mermaid
graph TD
    subgraph "Frontend — apps/desktop/src"
        UI[WorkspaceShell]
        SC[ScreenplayEditor component]
        AS[useAutosave hook]
        SS[SaveStatusIndicator]
        TE[Tiptap Editor instance]
    end

    subgraph "packages/screenplay-model"
        DM[ScreenplayDocument types]
        SV[schemaVersion constant]
        WC[wordCount utility]
    end

    subgraph "packages/screenplay-editor"
        EXT[8 Node Extensions]
        KM[KeyboardMap helpers]
        SER[serializer / deserializer]
    end

    subgraph "packages/shared-contracts"
        IPC[IPC schemas — save / load]
    end

    subgraph "Tauri IPC boundary"
        CMD_S[save_document command]
        CMD_L[load_document command]
    end

    subgraph "Rust — src-tauri/src"
        DS[DocumentService]
        PDB[project_db module]
        DB[(SQLite — project.sqlite)]
    end

    UI --> SC
    SC --> TE
    SC --> AS
    SC --> SS
    TE --> EXT
    EXT --> KM
    AS --> SER
    SER --> DM
    AS --> CMD_S
    SC --> CMD_L
    CMD_S --> DS
    CMD_L --> DS
    DS --> PDB
    PDB --> DB
```

The dependency rule from `docs/03_TECHNICAL_ARCHITECTURE.md` is preserved:
`UI → application commands → domain`. The `screenplay-model` package never
imports React, Tauri, SQLx, or PDF libraries.

---

## Sequence Diagrams

### Opening a document

```mermaid
sequenceDiagram
    participant U as User (clicks document in sidebar)
    participant Store as projectStore (Zustand)
    participant SE as ScreenplayEditor
    participant IPC as Tauri IPC
    participant Rust as DocumentService (Rust)
    participant DB as SQLite

    U->>Store: setActiveDocument(doc)
    Store->>SE: activeDocument changes (re-render / useEffect)
    SE->>IPC: invoke('load_document', {project_id, doc_id})
    IPC->>Rust: load_document command
    Rust->>DB: SELECT content, schema_version FROM documents WHERE id = ?
    DB-->>Rust: row
    Rust-->>IPC: DocumentContent { content, schema_version }
    IPC-->>SE: DocumentContent
    SE->>SE: deserialize JSON → ProseMirror doc
    SE->>SE: editor.commands.setContent(pmDoc)
    SE->>SE: saveStatus = 'idle'
```

### Autosave

```mermaid
sequenceDiagram
    participant W as Writer (typing)
    participant TE as Tiptap onUpdate
    participant AS as useAutosave hook
    participant SER as serialize()
    participant IPC as Tauri IPC
    participant DB as SQLite

    W->>TE: keystroke
    TE->>AS: content changed (new ProseMirror JSON)
    AS->>AS: cancel pending debounce timer (1 500 ms)
    AS->>AS: set new debounce timer
    note over AS: If 10 s max interval has elapsed → fire immediately
    AS->>AS: saveStatus = 'saving'
    AS->>SER: serialize(pmJson) → ScreenplayDocument
    SER-->>AS: ScreenplayDocument
    AS->>AS: wordCount(ScreenplayDocument)
    AS->>IPC: invoke('save_document', {project_id, doc_id, content_json, word_count, page_count: 0})
    IPC->>DB: UPDATE documents SET content=?, schema_version=?, word_count=?, updated_at=? WHERE id=?
    DB-->>IPC: ok
    IPC-->>AS: DocumentMetadata
    AS->>AS: saveStatus = 'saved'
```

### Save failure and retry

```mermaid
sequenceDiagram
    participant AS as useAutosave hook
    participant IPC as Tauri IPC
    participant UI as SaveStatusIndicator

    AS->>IPC: invoke('save_document', ...)
    IPC-->>AS: AppError (e.g. disk full)
    AS->>AS: saveStatus = 'error'
    AS->>AS: retain pendingContent in memory (do NOT discard)
    UI->>UI: render "Save failed — Retry" button
    note over AS: Document remains in-memory, no data loss
    UI->>AS: user clicks Retry
    AS->>IPC: invoke('save_document', ...) [same content]
    IPC-->>AS: DocumentMetadata
    AS->>AS: saveStatus = 'saved'
```

---

## Components and Interfaces

### Component: `ScreenplayEditor`

**Location**: `apps/desktop/src/features/screenplay/ScreenplayEditor.tsx`

**Purpose**: Mounts the Tiptap editor for the active document, loads content on
mount / document switch, wires autosave, and renders the page-sized container
already styled in `WorkspaceShell`.

**Props**:
```typescript
interface ScreenplayEditorProps {
  projectId: string   // UUID
  document: DocumentMetadata
}
```

**Responsibilities**:
- On mount or when `document.id` changes: call `load_document`, deserialize,
  call `editor.commands.setContent()`.
- Flush the pending autosave before switching away (run on cleanup in
  `useEffect` with `[document.id]` dependency).
- Render `<EditorContent editor={editor} />` inside the existing page container
  that `WorkspaceShell` already provides.
- Render `<SaveStatusIndicator status={saveStatus} onRetry={retrySave} />` via
  `WorkspaceTopBar` (passed as a prop or via context — see Save Status section).
- Must not hold separate mutable copies of screenplay content.

**Load states**:
- `loading` — IPC call in flight; show spinner inside the page container.
- `error` — IPC failed; show inline error with retry option.
- `ready` — editor mounted with content.

---

### Component: `SaveStatusIndicator`

**Location**: `apps/desktop/src/features/screenplay/SaveStatusIndicator.tsx`

**Purpose**: Renders a small text indicator in `WorkspaceTopBar`.

```typescript
type SaveStatus = 'idle' | 'saving' | 'saved' | 'error'

interface SaveStatusIndicatorProps {
  status: SaveStatus
  onRetry: () => void
}
```

| Status  | Display text            | Behavior                  |
|---------|-------------------------|---------------------------|
| `idle`  | _(nothing)_             | Invisible                 |
| `saving`| "Saving…"               | Visible, no action        |
| `saved` | "Saved"                 | Visible for 3 s, then idle|
| `error` | "Save failed — Retry"   | Visible, clicking retries |

The indicator must have an accessible `aria-live="polite"` region so screen
readers announce status changes.

---

### Hook: `useAutosave`

**Location**: `apps/desktop/src/features/screenplay/useAutosave.ts`

**Purpose**: Debounced save with a maximum-interval ceiling.

```typescript
interface UseAutosaveOptions {
  projectId: string
  docId: string
  debounceMs?: number      // default: 1_500
  maxIntervalMs?: number   // default: 10_000
}

interface UseAutosaveResult {
  saveStatus: SaveStatus
  flushNow: () => Promise<void>  // call before unmount / doc switch
  retrySave: () => Promise<void>
}

function useAutosave(
  content: JSONContent | null,   // Tiptap/ProseMirror JSON (null = not yet loaded)
  options: UseAutosaveOptions,
): UseAutosaveResult
```

**Invariants**:
- `content === null` suppresses all save calls (document not yet loaded).
- If a save is in-flight when new content arrives, the new content is buffered
  as `pendingContent`; the save is re-triggered after the in-flight completes.
- `flushNow` bypasses debounce and fires immediately; it awaits completion.
- `retrySave` re-sends the last known `pendingContent` immediately.
- Failed saves never discard `pendingContent`.

---

## Data Models

### `ScreenplayDocument` (canonical domain type)

**Location**: `packages/screenplay-model/src/types.ts`

```typescript
export const CURRENT_SCHEMA_VERSION = 1

export type ScreenplayNodeType =
  | 'screenplay'
  | 'scene_heading'
  | 'action'
  | 'character'
  | 'dialogue'
  | 'parenthetical'
  | 'transition'
  | 'shot'
  | 'section_heading'

export interface ScreenplayTextMark {
  type: 'bold' | 'italic' | 'underline'
  attrs?: Record<string, unknown>
}

export interface ScreenplayTextNode {
  type: 'text'
  text: string
  marks?: ScreenplayTextMark[]
}

export interface ScreenplayElementNode {
  type: Exclude<ScreenplayNodeType, 'screenplay'>
  attrs: Record<string, string | number | null>
  content: ScreenplayTextNode[]
}

export interface ScreenplayDocument {
  schemaVersion: number
  type: 'screenplay'
  content: ScreenplayElementNode[]
}
```

**Validation rules**:
- `schemaVersion` must equal `CURRENT_SCHEMA_VERSION` (1 for Milestone 2).
- `type` must be `'screenplay'`.
- `content` must be a non-empty array of `ScreenplayElementNode`.
- Each element's `content` must only contain `ScreenplayTextNode` items
  (no nested block nodes).
- `scene_heading` nodes must have both `id` (UUID string) and `sceneId`
  (UUID string).
- `character` nodes must have an `id` attribute; `characterId` is optional.

---

### ProseMirror Node Attributes

| Node type        | Required attrs               | Optional attrs       |
|------------------|------------------------------|----------------------|
| `scene_heading`  | `id: string`, `sceneId: string` | —                 |
| `action`         | —                            | —                    |
| `character`      | `id: string`                 | `characterId: string`|
| `dialogue`       | —                            | —                    |
| `parenthetical`  | —                            | —                    |
| `transition`     | —                            | —                    |
| `shot`           | —                            | —                    |
| `section_heading`| `level: 1 \| 2 \| 3`        | —                    |

**ID generation rule**: `id` and `sceneId` are assigned exactly once — when
the node is first created. They must never be regenerated during edits,
serialization, deserialization, or document reload. Use `crypto.randomUUID()`
in the Tiptap extension's `addAttributes()` default value factory.

---

### IPC Contracts (new additions to `shared-contracts`)

**Location**: `packages/shared-contracts/src/ipc/documents.ts`

```typescript
import { z } from 'zod'

// ─── Save document ────────────────────────────────────────────────────────────

export const SaveDocumentRequestSchema = z.object({
  project_id: z.string().uuid(),
  doc_id: z.string().uuid(),
  content_json: z.string().min(1),   // serialized ScreenplayDocument JSON
  word_count: z.number().int().nonnegative(),
  page_count: z.number().int().nonnegative(),
})
export type SaveDocumentRequest = z.infer<typeof SaveDocumentRequestSchema>

// Returns DocumentMetadata (already defined in projects.ts)

// ─── Load document ────────────────────────────────────────────────────────────

export const DocumentContentSchema = z.object({
  content: z.string().nullable(),   // null = document exists but has no content yet
  schema_version: z.number().int().nonnegative(),
})
export type DocumentContent = z.infer<typeof DocumentContentSchema>

export const LoadDocumentRequestSchema = z.object({
  project_id: z.string().uuid(),
  doc_id: z.string().uuid(),
})
export type LoadDocumentRequest = z.infer<typeof LoadDocumentRequestSchema>
```

Export these types from `packages/shared-contracts/src/ipc/index.ts`.

---

## Algorithmic Pseudocode

### ProseMirror Schema Overview

The Tiptap editor is configured with a custom schema that replaces the default
`doc` → `paragraph` hierarchy with a `screenplay` → screenplay-element hierarchy.

```pascal
SCHEMA screenplay_schema IS
  NODES:
    screenplay  { content: block+, defining: true }  -- document root
    scene_heading  { group: "block", content: "inline*",
                     attrs: { id: UUID, sceneId: UUID } }
    action         { group: "block", content: "inline*" }
    character      { group: "block", content: "inline*",
                     attrs: { id: UUID, characterId: UUID? } }
    dialogue       { group: "block", content: "inline*" }
    parenthetical  { group: "block", content: "inline*" }
    transition     { group: "block", content: "inline*" }
    shot           { group: "block", content: "inline*" }
    section_heading { group: "block", content: "inline*",
                      attrs: { level: 1|2|3 } }
    text           { group: "inline" }

  MARKS:
    bold, italic, underline   -- allowed on all inline content

  TOP_NODE: screenplay
END SCHEMA
```

The Tiptap `Document` extension is replaced by a custom `ScreenplayDocument`
extension that sets `topNode: true` and `name: 'screenplay'`. All eight element
extensions set `group: 'block'` and `content: 'inline*'`.

**Critical**: Tiptap's built-in `Document` extension must be excluded when
building the editor. Use `extensions: [ScreenplayDocument, ...elementExtensions,
Text, Bold, Italic, Underline]`. Do not include `StarterKit`.

---

### Keyboard Behavior Map

The table below is the normative specification for keyboard handlers in each
extension. Implement each rule as a ProseMirror `keymap` via
`extension.addKeyboardShortcuts()`.

#### Enter key

| Current node       | Action                                             |
|--------------------|----------------------------------------------------|
| `scene_heading`    | Insert new `action` node after                     |
| `action`           | Insert new `action` node after (standard split)    |
| `character`        | Insert new `dialogue` node after                   |
| `dialogue`         | If caret at end → insert new `character` node after; if caret in middle → split at caret, both halves remain `dialogue` |
| `parenthetical`    | Insert new `dialogue` node after                   |
| `transition`       | Insert new `scene_heading` node after              |
| `shot`             | Insert new `action` node after                     |
| `section_heading`  | Insert new `action` node after                     |

**Empty block rule**: pressing Enter in an empty block converts it to `action`
rather than inserting a second empty block. This prevents cascading empty nodes.

```pascal
PROCEDURE handle_enter(node, state, dispatch)
  IF node.textContent IS empty THEN
    dispatch(state.tr.setNodeMarkup(pos, action_type))
    RETURN true  -- handled
  END IF
  APPLY normal_enter_transition(node.type)
END PROCEDURE
```

#### Shift+Enter key

All node types: insert a hard break (`<br>`) within the current node. The node
type does not change. Implemented as `'Shift-Enter': () => editor.commands.setHardBreak()`.

#### Tab key

| Current node       | Action                                              |
|--------------------|-----------------------------------------------------|
| `scene_heading`    | No-op (do not steal focus)                          |
| `action`           | Convert current node to `character`                 |
| `character`        | Convert to `parenthetical`                          |
| `dialogue`         | Convert to `action`                                 |
| `parenthetical`    | Convert to `dialogue`                               |
| `transition`       | No-op                                               |
| `shot`             | No-op                                               |
| `section_heading`  | No-op                                               |

**Tab must not** call `event.preventDefault()` when the editor does not have
focus, and must not `blur()` or `focus()` elements outside the editor.

#### Shift+Tab key

| Current node       | Action                             |
|--------------------|------------------------------------|
| `character`        | Convert to `action`                |
| `parenthetical`    | Convert to `character`             |
| `dialogue`         | No-op (or convert to action)       |
| All others         | No-op                              |

#### Backspace at block start

```pascal
PROCEDURE handle_backspace_at_start(node, pos, state, dispatch)
  IF pos IS at_start_of_document THEN
    RETURN false  -- let default behavior handle (no merge)
  END IF

  previous_node ← get_node_before(pos)

  IF node.type IS action AND previous_node.type IS action THEN
    MERGE nodes (standard ProseMirror joinBackward)
    RETURN true
  END IF

  IF node.type IS dialogue AND previous_node.type IS character THEN
    -- backspace from start of dialogue collapses into character cue
    MERGE into previous character node
    RETURN true
  END IF

  IF node.type IS parenthetical AND previous_node.type IS dialogue THEN
    MERGE into previous dialogue node
    RETURN true
  END IF

  -- All other combinations: convert current node to action, do not merge
  dispatch(state.tr.setNodeMarkup(pos, action_type))
  RETURN true
END PROCEDURE
```

---

### Serialization: ProseMirror JSON ↔ ScreenplayDocument

**Location**: `packages/screenplay-editor/src/serializer.ts`

The ProseMirror `editor.getJSON()` output is structurally very close to
`ScreenplayDocument`. The serializer is a thin adapter that adds
`schemaVersion`, validates all required attributes, and rejects unknown node
types.

```pascal
ALGORITHM serialize(pmJson: JSONContent) → ScreenplayDocument
  PRECONDITION: pmJson.type = 'screenplay' AND pmJson.content IS non-empty array

  result.schemaVersion ← CURRENT_SCHEMA_VERSION
  result.type ← 'screenplay'
  result.content ← []

  FOR each pmNode IN pmJson.content DO
    ASSERT pmNode.type IN KNOWN_SCREENPLAY_NODE_TYPES
    element ← {
      type: pmNode.type,
      attrs: pmNode.attrs ?? {},
      content: map_inline_content(pmNode.content ?? [])
    }

    -- Validate required attrs
    IF pmNode.type = 'scene_heading' THEN
      ASSERT element.attrs.id IS valid_uuid
      ASSERT element.attrs.sceneId IS valid_uuid
    END IF
    IF pmNode.type = 'section_heading' THEN
      ASSERT element.attrs.level IN [1, 2, 3]
    END IF

    result.content.push(element)
  END FOR

  RETURN result

POSTCONDITION: result.schemaVersion = CURRENT_SCHEMA_VERSION
POSTCONDITION: all ids and sceneIds present in input are preserved unchanged
END ALGORITHM

ALGORITHM deserialize(doc: ScreenplayDocument) → JSONContent
  PRECONDITION: doc.schemaVersion <= CURRENT_SCHEMA_VERSION
  PRECONDITION: doc.type = 'screenplay'

  IF doc.schemaVersion < CURRENT_SCHEMA_VERSION THEN
    doc ← migrate(doc)  -- see Schema Versioning section
  END IF

  pmJson.type ← 'screenplay'
  pmJson.content ← []

  FOR each element IN doc.content DO
    pmNode ← {
      type: element.type,
      attrs: element.attrs,
      content: map_text_nodes(element.content)
    }
    pmJson.content.push(pmNode)
  END FOR

  RETURN pmJson

POSTCONDITION: deserialize(serialize(pmJson)) deep-equals pmJson (round-trip)
END ALGORITHM
```

---

### Word Count Algorithm

**Location**: `packages/screenplay-model/src/wordCount.ts`

```pascal
ALGORITHM wordCount(doc: ScreenplayDocument) → number
  total ← 0

  FOR each element IN doc.content DO
    FOR each textNode IN element.content DO
      words ← textNode.text.trim().split(/\s+/).filter(w => w.length > 0)
      total ← total + words.length
    END FOR
  END FOR

  RETURN total

POSTCONDITION: result >= 0
POSTCONDITION: wordCount(emptyDoc) = 0
END ALGORITHM
```

---

### Empty Document Factory

```pascal
FUNCTION createEmptyScreenplay() → ScreenplayDocument
  RETURN {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    type: 'screenplay',
    content: [
      {
        type: 'scene_heading',
        attrs: { id: randomUUID(), sceneId: randomUUID() },
        content: []
      }
    ]
  }
END FUNCTION
```

When `load_document` returns `content: null` (newly created document with no
saved content), `ScreenplayEditor` calls `createEmptyScreenplay()` and sets
that as the initial editor content. This ensures the editor always starts with
at least one node.

---

## Key Functions with Formal Specifications

### `serialize(pmJson)`

**Signature**: `serialize(pmJson: JSONContent): ScreenplayDocument`

**Preconditions**:
- `pmJson.type === 'screenplay'`
- `pmJson.content` is a non-empty array
- Every node in `pmJson.content` has a `type` that is a member of `ScreenplayNodeType`

**Postconditions**:
- `result.schemaVersion === CURRENT_SCHEMA_VERSION`
- For every `scene_heading` node in input, the output has the same `id` and `sceneId` values (identity preserved)
- `deserialize(result)` produces a JSON object deep-equal to `pmJson`
- Throws `SerializationError` if preconditions are violated; never returns a partial result

**Loop invariants**:
- After processing element `i`, all elements 0…i have valid `type` and non-null `attrs`

---

### `deserialize(doc)`

**Signature**: `deserialize(doc: ScreenplayDocument): JSONContent`

**Preconditions**:
- `doc.schemaVersion <= CURRENT_SCHEMA_VERSION`
- `doc.type === 'screenplay'`

**Postconditions**:
- `result.type === 'screenplay'`
- `serialize(result)` produces a `ScreenplayDocument` where all IDs match the input
- If `doc.schemaVersion < CURRENT_SCHEMA_VERSION`, the migration is applied before deserialization

**Loop invariants**:
- After processing element `i`, the output array has `i+1` well-formed ProseMirror nodes

---

### `useAutosave` (save trigger logic)

**Preconditions**:
- `content !== null` (document has been loaded)
- `projectId` and `docId` are valid UUIDs
- No concurrent in-flight save for the same `docId`

**Postconditions**:
- If a debounce timer fires: `invoke('save_document', ...)` is called with the current `content`
- If `flushNow()` is called: any pending timer is cancelled; `invoke` is called immediately and awaited
- If `invoke` fails: `saveStatus === 'error'` and `pendingContent` retains the unsaved state
- If `invoke` succeeds: `saveStatus === 'saved'`; transitions to `'idle'` after 3 seconds

**Loop invariants**: N/A (event-driven, not loop-based)

---

## Example Usage

```typescript
// WorkspaceShell.tsx — replace the placeholder with:
import { ScreenplayEditor } from '@/features/screenplay/ScreenplayEditor'

// Inside the <main> element, when activeDocument != null:
<ScreenplayEditor
  projectId={activeProject.id}
  document={activeDocument}
/>
```

```typescript
// ScreenplayEditor.tsx — minimal structure
export function ScreenplayEditor({ projectId, document }: ScreenplayEditorProps) {
  const { saveStatus, flushNow, retrySave } = useAutosave(content, {
    projectId,
    docId: document.id,
  })

  const editor = useEditor({
    extensions: [
      ScreenplayDocument,
      SceneHeadingExtension,
      ActionExtension,
      CharacterExtension,
      DialogueExtension,
      ParentheticalExtension,
      TransitionExtension,
      ShotExtension,
      SectionHeadingExtension,
      Text,
      Bold,
      Italic,
      Underline,
    ],
    onUpdate: ({ editor }) => {
      setContent(editor.getJSON())
    },
  })

  // Load content on document change
  useEffect(() => {
    if (!editor) return
    loadDocument(projectId, document.id).then((result) => {
      const pmDoc = result.content
        ? deserialize(JSON.parse(result.content))
        : deserialize(createEmptyScreenplay())
      editor.commands.setContent(pmDoc, false) // false = don't emit update
    })
    return () => { flushNow() }   // flush on doc switch / unmount
  }, [document.id, editor])

  return (
    <div className="screenplay-page">
      <EditorContent editor={editor} />
    </div>
  )
}
```

---

## Rust Backend

### SQLite Migration

**File**: `apps/desktop/src-tauri/migrations/project/002_add_document_content.sql`

```sql
-- Milestone 2: add screenplay content storage to per-project documents table
ALTER TABLE documents ADD COLUMN content TEXT;
ALTER TABLE documents ADD COLUMN schema_version INTEGER NOT NULL DEFAULT 1;
```

This migration is additive only. Existing documents get `content = NULL` and
`schema_version = 1`. The frontend treats `content = NULL` as a new empty
document and writes the first content on the initial autosave.

---

### Domain Type Update

**File**: `apps/desktop/src-tauri/src/domain/document.rs`

Add `content` and `schema_version` to `Document`. Because `Document` is
returned from `list_documents` (which should not transfer content), define a
separate type for the content response.

```rust
/// The content payload returned by `load_document`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DocumentContent {
    /// Serialized ScreenplayDocument JSON, or None for a new document.
    pub content: Option<String>,
    pub schema_version: u32,
}
```

`Document` gains two new fields that are **not** serialized in list responses
(to avoid sending megabytes of content when listing documents):

```rust
// New fields on Document (not included in list_documents SELECT)
// Use a separate save_document_full type or add a separate DB row struct.
```

**Recommended approach**: Keep `Document` as-is (metadata only). Introduce
`DocumentRow` as an internal Rust type that includes `content: Option<String>`
and `schema_version: u32` for the `save_document` and `load_document` DB
queries. `Document` remains the IPC-safe metadata type.

---

### New Tauri Commands

**File**: `apps/desktop/src-tauri/src/commands/document.rs` — append the two new commands.

#### `save_document`

```rust
#[derive(Debug, Deserialize)]
pub struct SaveDocumentRequest {
    pub project_id: String,
    pub doc_id: String,
    pub content_json: String,
    pub word_count: u32,
    pub page_count: u32,
}

#[tauri::command]
pub async fn save_document(
    request: SaveDocumentRequest,
    state: State<'_, AppState>,
) -> Result<Document, AppError> {
    // 1. Parse UUIDs
    // 2. Validate content_json is non-empty
    // 3. Call DocumentService::save_document(...)
    // 4. Return updated DocumentMetadata
}
```

**Validation**:
- `content_json` must be non-empty.
- `content_json` length must not exceed 50 MB (guard against accidental giant payloads).
- `word_count` and `page_count` must be non-negative.

#### `load_document`

```rust
#[derive(Debug, Deserialize)]
pub struct LoadDocumentRequest {
    pub project_id: String,
    pub doc_id: String,
}

#[tauri::command]
pub async fn load_document(
    request: LoadDocumentRequest,
    state: State<'_, AppState>,
) -> Result<DocumentContent, AppError> {
    // 1. Parse UUIDs
    // 2. Call DocumentService::load_document(...)
    // 3. Return DocumentContent { content, schema_version }
}
```

Both commands must be registered in `lib.rs`:
```rust
commands::document::save_document,
commands::document::load_document,
```

---

### `DocumentService` additions

**File**: `apps/desktop/src-tauri/src/application/document_service.rs`

```rust
pub async fn save_document(
    &self,
    project_id: Uuid,
    doc_id: Uuid,
    content_json: &str,
    word_count: u32,
    page_count: u32,
) -> Result<Document, AppError> {
    // Preconditions: project open, doc exists in this project
    // 1. get_project_pool
    // 2. project_db::save_document_content(pool, doc_id, content_json, word_count, page_count, now)
    // 3. project_db::get_document → return updated Document
}

pub async fn load_document(
    &self,
    project_id: Uuid,
    doc_id: Uuid,
) -> Result<DocumentContent, AppError> {
    // 1. get_project_pool
    // 2. project_db::get_document_content(pool, doc_id) → Option<(String, u32)>
    // 3. Return DocumentContent { content, schema_version }
    // Returns AppError::NotFound if doc_id does not belong to project_id
}
```

---

### `project_db` additions

**File**: `apps/desktop/src-tauri/src/infrastructure/project_db.rs`

```rust
/// Persist screenplay content and update metadata for a document.
pub async fn save_document_content(
    pool: &SqlitePool,
    doc_id: &Uuid,
    content_json: &str,
    word_count: u32,
    page_count: u32,
    updated_at: &OffsetDateTime,
) -> Result<(), AppError> {
    // UPDATE documents
    // SET content = ?, schema_version = 1, word_count = ?, page_count = ?, updated_at = ?
    // WHERE id = ?
}

/// Load content and schema_version for a document.
pub async fn get_document_content(
    pool: &SqlitePool,
    doc_id: &Uuid,
) -> Result<Option<(Option<String>, u32)>, AppError> {
    // SELECT content, schema_version FROM documents WHERE id = ?
    // Returns None if the row does not exist
}
```

---

## Tiptap Extension Structure

Each of the eight extensions follows the same pattern. The pattern is specified
here once; the implementation repeats it per node type.

### Extension Template

**Location**: `packages/screenplay-editor/src/extensions/<NodeName>.ts`

```typescript
import { Node, mergeAttributes } from '@tiptap/core'

export const ActionExtension = Node.create({
  name: 'action',
  group: 'block',
  content: 'inline*',
  defining: true,

  parseHTML() {
    return [{ tag: 'p[data-type="action"]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['p', mergeAttributes(HTMLAttributes, { 'data-type': 'action' }), 0]
  },

  addKeyboardShortcuts() {
    return {
      Enter: () => { /* see keyboard map */ },
      'Shift-Enter': () => this.editor.commands.setHardBreak(),
      Tab: () => { /* convert to character */ },
      'Shift-Tab': () => false,
      Backspace: () => { /* merge or convert per backspace rules */ },
    }
  },
})
```

### Extension Details Per Node

#### `ScreenplayDocument`

```typescript
Node.create({
  name: 'screenplay',
  topNode: true,
  content: 'block+',
})
```

This replaces Tiptap's built-in `Document` extension. It is added to extensions
in place of `Document`; `StarterKit` is not used.

#### `SceneHeadingExtension`

- `name: 'scene_heading'`
- Attrs: `id` (default: `() => crypto.randomUUID()`), `sceneId` (default: `() => crypto.randomUUID()`)
- CSS class: `screenplay-scene-heading` → `text-transform: uppercase; font-weight: normal`
- Enter → insert `action` node after
- Tab → no-op (return false to allow default)
- Backspace at start → no-op if first node in document; otherwise convert to `action`

#### `ActionExtension`

- `name: 'action'`
- No attrs
- CSS class: `screenplay-action`
- Enter → split into two `action` nodes (default ProseMirror split behavior)
- Tab → convert current node to `character` (assign new `id` UUID)
- Backspace at start → standard `joinBackward` if previous is `action`; otherwise convert to `action`

#### `CharacterExtension`

- `name: 'character'`
- Attrs: `id` (default: `() => crypto.randomUUID()`), `characterId` (default: `null`)
- CSS class: `screenplay-character` → `text-transform: uppercase; text-align: center` (or margin-based indent per formatting spec)
- Enter → insert `dialogue` node after
- Tab → convert to `parenthetical`
- Shift+Tab → convert to `action`
- Backspace at start → merge with previous `dialogue` or convert to `action`

#### `DialogueExtension`

- `name: 'dialogue'`
- No required attrs
- CSS class: `screenplay-dialogue`
- Enter at end of block → insert `character` node after
- Enter in middle of block → standard split, both nodes remain `dialogue`
- Tab → convert to `action`
- Backspace at start → merge into previous `character` node

#### `ParentheticalExtension`

- `name: 'parenthetical'`
- No required attrs
- CSS class: `screenplay-parenthetical`
- Enter → insert `dialogue` node after
- Tab → convert to `dialogue`
- Shift+Tab → convert to `character`
- Backspace at start → merge into previous `dialogue` node

#### `TransitionExtension`

- `name: 'transition'`
- No required attrs
- CSS class: `screenplay-transition` → `text-transform: uppercase; text-align: right`
- Enter → insert `scene_heading` node after
- Tab → no-op

#### `ShotExtension`

- `name: 'shot'`
- No required attrs
- CSS class: `screenplay-shot` → `text-transform: uppercase`
- Enter → insert `action` node after
- Tab → no-op

#### `SectionHeadingExtension`

- `name: 'section_heading'`
- Attrs: `level` (default: 1, allowed: 1 | 2 | 3)
- CSS class: `screenplay-section-heading-{level}`
- Enter → insert `action` node after
- Tab → no-op

---

## CSS Styling for Editor Elements

**Location**: `apps/desktop/src/styles/globals.css` (or a new `screenplay-editor.css`)

All widths are expressed as CSS custom properties derived from formatting spec
values. These values are for the editor display only; the PDF renderer uses
physical units independently.

```css
/* Screenplay editor element styles */
.ProseMirror [data-type="scene_heading"] {
  text-transform: uppercase;
  margin-top: 1em;
}

.ProseMirror [data-type="action"] {
  margin-top: 0.5em;
}

.ProseMirror [data-type="character"] {
  text-transform: uppercase;
  margin-left: var(--screenplay-character-indent);  /* ~2.2in from left margin */
  margin-top: 1em;
}

.ProseMirror [data-type="dialogue"] {
  margin-left: var(--screenplay-dialogue-indent);   /* ~1in from left margin */
  margin-right: var(--screenplay-dialogue-right);   /* ~1.5in from right margin */
}

.ProseMirror [data-type="parenthetical"] {
  margin-left: var(--screenplay-paren-indent);      /* ~1.5in from left margin */
  margin-right: var(--screenplay-paren-right);
}

.ProseMirror [data-type="transition"] {
  text-transform: uppercase;
  text-align: right;
  margin-top: 1em;
}

.ProseMirror [data-type="shot"] {
  text-transform: uppercase;
}
```

The exact pixel values for the CSS variables are derived from `docs/06_FORMATTING_PAGINATION_EXPORT.md`
and must be validated against the full layout spec in Milestone 4. Use the
variables rather than hardcoded values so Milestone 4 can adjust them centrally.

---

## Error Handling

### Save failures

**Condition**: `invoke('save_document', ...)` rejects (disk full, project closed, etc.)

**Response**: `saveStatus = 'error'`; `pendingContent` retains the unsaved state.
`SaveStatusIndicator` renders "Save failed — Retry" with a retry button.

**Recovery**: User clicks Retry → `retrySave()` fires immediately with the same
content. If the project was closed while content was pending, the editor shows
an error dialog before switching away.

### Load failures

**Condition**: `invoke('load_document', ...)` rejects.

**Response**: `ScreenplayEditor` renders an inline error state inside the page
container: "Failed to load document. [Retry]". The editor is not mounted. No
content is discarded.

### Schema version mismatch

**Condition**: `doc.schemaVersion > CURRENT_SCHEMA_VERSION` (a future version
of the app saved this document).

**Response**: `deserialize` throws `UnknownSchemaVersionError`. `ScreenplayEditor`
shows a non-dismissable error: "This document was created with a newer version
of FRAMEWRIGHT and cannot be opened." Never overwrite such a document.

### Document not belonging to project

**Condition**: `load_document` or `save_document` is called with a `doc_id`
that does not belong to `project_id`.

**Response**: Rust command returns `AppError::NotFound`. Treated as a load
failure on the frontend.

---

## Testing Strategy

### Unit testing — `screenplay-model`

**Framework**: Vitest

- `wordCount(emptyDoc) === 0`
- `wordCount(doc with known text) === expected count`
- `createEmptyScreenplay()` returns a valid `ScreenplayDocument` with one
  `scene_heading` and correct `schemaVersion`
- Stable IDs: `createEmptyScreenplay()` called twice produces different UUIDs

### Unit testing — `screenplay-editor` (serializer)

**Framework**: Vitest

- `serialize(deserialize(doc))` deep-equals `doc` (round-trip JSON fixture)
- `deserialize(serialize(pmJson))` deep-equals `pmJson` (round-trip ProseMirror fixture)
- `serialize` preserves `id` and `sceneId` through round-trip
- `serialize` throws `SerializationError` on unknown node types
- `deserialize` throws `UnknownSchemaVersionError` when `schemaVersion > CURRENT_SCHEMA_VERSION`

Fixtures to cover: empty screenplay, all eight element types, mixed content,
unicode text, inline marks (bold, italic, underline).

### Unit testing — Tiptap extensions

**Framework**: Vitest + `@tiptap/core` editor instance (headless, no DOM)

- Each extension: Enter produces the correct next-node type
- Each extension: Tab converts to the correct node type
- Empty-block Enter converts to `action` rather than inserting empty node
- Backspace at block start: merge or convert per rules
- Shift+Enter inserts a hard break without changing node type
- `scene_heading` Enter: new node has fresh UUIDs for `id` and `sceneId`
- `scene_heading` attrs are preserved after programmatic `setContent`

### Unit testing — `useAutosave`

**Framework**: Vitest + `@testing-library/react`

- Debounce fires after 1 500 ms of inactivity
- Max interval fires after 10 000 ms even with continuous input
- `flushNow` bypasses debounce and awaits save
- Failed save sets `saveStatus = 'error'` and retains `pendingContent`
- `retrySave` re-sends `pendingContent`
- `content === null` suppresses save calls

### Unit testing — Rust `project_db`

**Framework**: Rust `#[tokio::test]` with in-memory SQLite

- `save_document_content` persists content and updates `updated_at`
- `get_document_content` returns `None` for a new document (NULL content)
- `get_document_content` returns persisted content after save
- Round-trip: save then load returns identical `content_json`
- `word_count` and `page_count` are updated correctly

### Integration testing — save/load IPC round-trip

**Framework**: Rust integration test or Playwright Tauri E2E

- Create project → create document → save content → close project pool →
  reopen project → load document → content matches

### Serialization fixture tests

Create a test fixture file at `packages/screenplay-editor/src/__fixtures__/basic_screenplay.json`
containing a canonical `ScreenplayDocument` with all eight element types, known
text, and known UUIDs. The serialization tests assert round-trip identity
against this fixture. This fixture is also used for the Rust round-trip test
(load fixture JSON, save via `save_document_content`, load via
`get_document_content`, assert identical string).

---

## Schema Versioning and Migration

**Current version**: `CURRENT_SCHEMA_VERSION = 1`

### Version tracking

The `schemaVersion` field on `ScreenplayDocument` is set to
`CURRENT_SCHEMA_VERSION` on every `serialize()` call.

SQLite stores `schema_version` as an integer column alongside `content`. On
load, the Rust command returns `schema_version` to the frontend; `deserialize`
checks it before processing.

### Future migration pattern

When schema version 2 is introduced (future milestone):
1. Increment `CURRENT_SCHEMA_VERSION` in `screenplay-model`.
2. Add a `migrateV1ToV2(doc: ScreenplayDocument): ScreenplayDocument` function
   in `packages/screenplay-model/src/migrations.ts`.
3. `deserialize` calls the migration chain: `if (doc.schemaVersion === 1) doc = migrateV1ToV2(doc)`.
4. Never overwrite a document with `schemaVersion > CURRENT_SCHEMA_VERSION`.
5. Add migration tests with fixtures.

For Milestone 2, only version 1 exists. The migration infrastructure is
documented here so the pattern is established, but no migration code needs to
be written yet.

---

## React Component Tree Update

After Milestone 2, the workspace render tree looks like this:

```
WorkspaceShell
├── WorkspaceTopBar (project, activeDocument, saveStatus, onRetry)
│   └── SaveStatusIndicator
└── div.workspace-body
    ├── DocumentListPanel
    └── main
        ├── [no document] → "Select a screenplay…" placeholder
        └── [document selected]
            └── ScreenplayEditor (projectId, document)
                ├── div.screenplay-page
                │   └── EditorContent (Tiptap)
                └── [loading] → LoadingSpinner
                └── [error] → LoadError with Retry
```

`saveStatus` and `onRetry` need to reach `WorkspaceTopBar`. Pass them from
`ScreenplayEditor` up via a callback prop on `WorkspaceShell`, or lift the
save-state into the Zustand `projectStore`. The simplest approach for Milestone
2 is to add `saveStatus` and `onRetry` to `projectStore`:

```typescript
// Add to projectStore
saveStatus: SaveStatus
setSaveStatus: (status: SaveStatus) => void
retrySave: (() => Promise<void>) | null
setRetrySave: (fn: (() => Promise<void>) | null) => void
```

`useAutosave` calls `setSaveStatus` on every status transition.
`WorkspaceTopBar` reads `saveStatus` and `retrySave` from the store.

---

## Performance Considerations

- Autosave serializes the full ProseMirror JSON on every debounce tick. For
  Milestone 2 (documents up to a few thousand words), this is negligible. If
  a document grows beyond ~100 KB of JSON, consider diffing or batching — but
  that is a Milestone 3+ concern.
- `editor.getJSON()` is O(n) in the number of nodes. It is called only on
  `onUpdate`, not on every keystroke render.
- The SQLite `content TEXT` column is uncompressed. Typical 120-page screenplays
  produce ~200–400 KB of JSON. This is well within SQLite's row size limits.
- Do not call `serialize()` synchronously on the render thread during typing.
  The debounce already defers it; ensure `serialize` runs outside React's
  render cycle (it does, inside the `useAutosave` effect).

---

## Security Considerations

- `content_json` is passed through the Tauri IPC command boundary and stored as
  a SQL parameter (bound value, not interpolated string). SQL injection is not
  possible through this path.
- The 50 MB size guard on `save_document` prevents accidental memory exhaustion
  from a corrupted editor state.
- The `deserialize` function validates `schemaVersion` and known node types
  before constructing ProseMirror nodes. Unknown node types throw
  `SerializationError` and are not silently dropped or executed.
- Editor HTML is never persisted. ProseMirror JSON is persisted. Rendering HTML
  from ProseMirror JSON is ProseMirror's own renderer, not `innerHTML`.
- No network requests are made with document content.

---

## Dependencies

### New frontend dependencies

| Package | Purpose | Note |
|---------|---------|------|
| `@tiptap/core` | Editor core | Use Tiptap 3 |
| `@tiptap/react` | React integration | `useEditor`, `EditorContent` |
| `@tiptap/extension-text` | Base text node | Required when not using StarterKit |
| `@tiptap/extension-bold` | Bold mark | |
| `@tiptap/extension-italic` | Italic mark | |
| `@tiptap/extension-underline` | Underline mark | |
| `@tiptap/extension-hard-break` | Shift+Enter hard break | |

**Do not install `@tiptap/starter-kit`**. It includes a default `Document`
extension and default `Paragraph` extension that conflict with the custom
screenplay schema.

Verify that the installed versions of `@tiptap/core` and `@tiptap/react` are
mutually compatible before pinning. Commit `pnpm-lock.yaml` after installation.

### No new Rust dependencies

The existing `sqlx`, `serde`, `serde_json`, `uuid`, and `time` crates already
support all requirements for the new Rust commands.

---

## Correctness Properties

The following properties must hold universally across all valid inputs. They
inform property-based tests in `packages/screenplay-editor` and
`packages/screenplay-model`.

### Property 1: Serialization round-trip identity

For all valid ProseMirror JSON documents `pmDoc` produced by the screenplay editor:

```
deserialize(serialize(pmDoc)) deep-equals pmDoc
```

And for all valid `ScreenplayDocument` values `doc`:

```
serialize(deserialize(doc)) deep-equals doc
```

### Property 2: Stable-ID preservation

For any `scene_heading` node with attributes `{id, sceneId}` in a document:

```
serialize(doc).content[i].attrs.id === doc.content[i].attrs.id
serialize(doc).content[i].attrs.sceneId === doc.content[i].attrs.sceneId
```

IDs must not change across any sequence of serialize / deserialize calls.

### Property 3: No data loss on save/load cycle

For any `ScreenplayDocument` `doc` saved via `save_document` and then retrieved
via `load_document`:

```
JSON.parse(loaded.content) deep-equals doc
```

### Property 4: Word count non-negativity

For all `ScreenplayDocument` values `doc`:

```
wordCount(doc) >= 0
```

### Property 5: Empty document well-formedness

```
createEmptyScreenplay().schemaVersion === CURRENT_SCHEMA_VERSION
createEmptyScreenplay().content.length === 1
createEmptyScreenplay().content[0].type === 'scene_heading'
isValidUUID(createEmptyScreenplay().content[0].attrs.id)
isValidUUID(createEmptyScreenplay().content[0].attrs.sceneId)
```

### Property 6: Autosave content retention on failure

If `invoke('save_document', ...)` rejects with any error, the in-memory
`pendingContent` value at the time of failure is not discarded. A subsequent
`retrySave()` call submits the same `pendingContent`.

### Property 7: Schema version guard

For any `ScreenplayDocument` where `doc.schemaVersion > CURRENT_SCHEMA_VERSION`:

```
deserialize(doc) throws UnknownSchemaVersionError
```

No partial write occurs. The document is never overwritten.
