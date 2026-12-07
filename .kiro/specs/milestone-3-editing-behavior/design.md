# Design Document: Milestone 3 — Professional Screenplay Editing Behavior

## Overview

Milestone 3 turns the working Milestone 2 editor into a professional keyboard-first
writing environment. The editor already mounts, persists, and supports the eight
screenplay element types with basic Enter/Tab transitions. This milestone polishes
those transitions to the full rules in `docs/05_SCREENPLAY_EDITING_BEHAVIOR.md`,
adds Shift-Enter soft breaks, empty-block exits, and safe Backspace merging, and
builds six new capabilities: character autocomplete, scene heading assistance,
element conversion shortcuts and menu, find/replace with in-editor highlights,
a scene navigator sidebar, live word count / estimated runtime, and focus mode.

The exit gate is: a representative writing workflow can be completed
keyboard-first without manual formatting.

Out of scope (M4+): pagination, page count, PDF export, Fountain import/export,
project-wide search, character navigator panel, customizable shortcuts.

## Architecture

```mermaid
graph TD
    subgraph "apps/desktop/src (React UI)"
        WS[WorkspaceShell]
        TB[WorkspaceTopBar<br/>+ ElementMenu + FocusMode toggle<br/>+ StatsBadge]
        SB[SidebarPanel<br/>tabs: Screenplays / Scenes]
        SN[SceneNavigatorPanel]
        ED[ScreenplayEditor<br/>new Editor instance]
        AC[AutocompletePopup]
        FR[FindReplaceBar]
        DLP[DocumentListPanel]
    end

    subgraph "packages/screenplay-editor (framework-agnostic)"
        EXT[8 element extensions<br/>delegating to keyboard module]
        KB[keyboard/elementTransitions.ts<br/>pure rule tables + helpers]
        CV[ElementConversionExtension<br/>Alt+1..8 + convertBlockTo]
        ACX[AutocompleteExtension<br/>PM plugin + suggestion state]
        FRX[FindReplaceExtension<br/>PM plugin + decorations + commands]
        DX[DocScan module<br/>characters, scenes, locations]
        HB[HardBreak wiring]
    end

    subgraph "packages/screenplay-model"
        WC[wordCount, types]
    end

    subgraph "apps/desktop/src/stores"
        PS[projectStore<br/>+ focusMode, findReplaceVisible]
    end

    WS --> TB
    WS --> SB
    SB --> DLP
    SB --> SN
    WS --> ED
    ED --> EXT
    EXT --> KB
    ED --> ACX
    ED --> CV
    ED --> FRX
    ED --> HB
    ACX --> DX
    SN --> DX
    AC --> ACX
    FR --> FRX
    ED --> WC
    TB --> PS
    WS --> PS
```

Layering rules (unchanged from M2):

- `packages/screenplay-editor` may import ProseMirror/Tiptap and
  `screenplay-model`. It must NOT import React, Tauri, or Zustand.
- All React components live in `apps/desktop/src`.
- `projectStore` holds only serializable-ish UI state (booleans, enums, strings)
  — never the editor instance.

### Editor instance access for React components

The editor is created imperatively with `new Editor({...})` inside
`ScreenplayEditor.tsx` (Tiptap 3 `useEditor` bug workaround — must be kept).
New UI (find bar, autocomplete popup, element menu, scene navigator, stats)
needs the live editor instance. Introduce a React context:

**File**: `apps/desktop/src/features/screenplay/EditorContext.tsx`

```typescript
import { createContext, useContext } from 'react'
import type { Editor } from '@tiptap/core'

export const EditorContext = createContext<Editor | null>(null)

export function useEditorInstance(): Editor | null {
  return useContext(EditorContext)
}
```

`ScreenplayEditor` wraps its render output in
`<EditorContext.Provider value={editor}>`. Sibling components rendered by
`WorkspaceShell` (topbar, sidebar) are out of that tree, so
`DocumentEditorContainer` ALSO renders topbar-adjacent consumers through
context alternative: the scene navigator and stats live inside the editor
column (see File Layout), and the topbar reads stats/find visibility from
`projectStore` (not the editor). Components that must command the editor but
sit outside the context (topbar's element menu, find bar toggle) use a
module-level **editor registry**:

**File**: `apps/desktop/src/features/screenplay/editorRegistry.ts`

```typescript
import type { Editor } from '@tiptap/core'

let activeEditor: Editor | null = null
export function registerActiveEditor(editor: Editor | null) { activeEditor = editor }
export function getActiveEditor(): Editor | null { return activeEditor }
```

`ScreenplayEditor` calls `registerActiveEditor(editor)` in its setup effect and
`registerActiveEditor(null)` in cleanup. Topbar buttons call
`getActiveEditor()?.chain().focus().convertBlockTo('action').run()` etc.

---

## Sequence Diagrams

### Character autocomplete — typing through a suggestion

```mermaid
sequenceDiagram
    participant W as Writer
    participant PM as ProseMirror (character node)
    participant PL as AutocompletePlugin
    participant V as PluginView → React
    participant UI as AutocompletePopup

    W->>PM: types "MA" in character node
    PM->>PL: transaction (apply)
    PL->>PL: state.active ← computeQuery(state.selection)
    Note over PL: if node.type ≠ character OR query empty → active = null
    PL->>V: update(view, prevState)
    V->>UI: props: { coords, items, index }
    UI->>UI: render popup under caret (position: fixed)
    W->>PM: ArrowDown
    PM->>PL: handleKeyDown (plugin)
    PL->>PL: index ← (index+1) mod items.length
    PL->>V: update
    UI->>UI: highlight next item
    W->>PM: Enter
    PM->>PL: handleKeyDown → plugin intercepts, returns true
    PL->>PM: replace character node text with "MARA"
    Note over PL: extension suffix (V.O.…) applied if chosen item has one
    PM->>PL: apply → active = null
    UI->>UI: popup unmounts
```

### Find and replace

```mermaid
sequenceDiagram
    participant W as Writer
    participant WS as WorkspaceShell
    participant FRB as FindReplaceBar (React)
    participant E as Editor (getActiveEditor)
    participant P as FindReplacePlugin (PM state)
    participant D as Decorations (inline)

    W->>WS: Ctrl/Cmd+F
    WS->>WS: e.preventDefault(); set findVisible=true (store)
    FRB->>FRB: mounts, focus find input
    W->>FRB: types "mara"
    FRB->>E: editor.setFindQuery("mara")
    E->>P: dispatch plugin meta { type: 'query', value }
    P->>P: recompute matches = scanTextNodes(doc, query)
    P->>D: decorations for each match range
    D-->>W: highlighted text in editor
    W->>FRB: Enter
    FRB->>E: editor.findNext()
    E->>P: meta { type: 'next' } → activeIndex++
    P->>E: setTextSelection(match.range); scrollIntoView
    W->>FRB: Replace (Cmd+H mode)
    FRB->>E: editor.replaceCurrentMatch(replacement)
    E->>P: tr.insertContentAt(activeMatch, replacement)
    P->>P: recompute matches on apply (docChanged)
    W->>FRB: Escape
    FRB->>E: editor.closeFind(); E.commands.focus()
```

### Scene navigator jump

```mermaid
sequenceDiagram
    participant U as User
    participant SN as SceneNavigatorPanel
    participant E as Editor
    U->>SN: clicks scene #4
    SN->>E: chain().focus().setTextSelection(pos + 1).run()
    E->>E: scrollIntoView() via selection change
    SN->>SN: activeSceneId = scene.sceneId (highlight)
```

---

## Part 1 — Keyboard Behavior Refinement

### Current state and gaps

| Rule | Milestone 2 state | Gap |
|---|---|---|
| Enter per element | exists per-extension | mid-block split for dialogue must stay dialogue (currently `splitBlock().setNode('character')` changes the *second* half's type incorrectly when caret is mid-block); empty-block exit missing |
| Shift+Enter | **not implemented** (no HardBreak extension installed) | add `@tiptap/extension-hard-break` and per-element handling |
| Backspace at start | not implemented | merge/convert rules |
| Tab/Shift+Tab | partial, some steal focus or no-op | never blur; complete conversion map |
| Transition Enter | inserts `action` | must insert `scene_heading` |

### New module: `packages/screenplay-editor/src/keyboard/elementTransitions.ts`

All rules live in one pure module; extensions delegate to it. This makes the
behavior testable without instantiating editors where possible, and keeps the
rule tables in one auditable place.

```typescript
import type { Editor } from '@tiptap/core'

export type ScreenplayElement =
  | 'scene_heading' | 'action' | 'character' | 'dialogue'
  | 'parenthetical' | 'transition' | 'shot' | 'section_heading'

/** Node created when Enter is pressed at the END of a non-empty block. */
export const ENTER_NEXT: Record<ScreenplayElement, ScreenplayElement> = {
  scene_heading: 'action',
  action: 'action',
  character: 'dialogue',
  dialogue: 'character',
  parenthetical: 'dialogue',
  transition: 'scene_heading',
  shot: 'action',
  section_heading: 'action',
}

/** Tab conversion target (null = no-op, do NOT steal focus). */
export const TAB_NEXT: Record<ScreenplayElement, ScreenplayElement | null> = {
  scene_heading: null,
  action: 'character',
  character: 'parenthetical',
  dialogue: 'action',
  parenthetical: 'dialogue',
  transition: null,
  shot: null,
  section_heading: null,
}

/** Shift+Tab conversion target (null = no-op). */
export const SHIFT_TAB_NEXT: Record<ScreenplayElement, ScreenplayElement | null> = {
  scene_heading: null,
  action: null,
  character: 'action',
  dialogue: null,
  parenthetical: 'character',
  transition: null,
  shot: null,
  section_heading: null,
}

/** Merging rules for Backspace at start of a NON-EMPTY block:
 *  key = current type, value = previous block type required to merge.
 *  Merging joins the two blocks into one node of the PREVIOUS type. */
export const BACKSPACE_MERGE: Partial<Record<ScreenplayElement, ScreenplayElement[]>> = {
  action: ['action'],
  dialogue: ['character'],
  parenthetical: ['dialogue'],
  character: [],          // never merges
  scene_heading: [],      // never merges
  transition: [],
  shot: [],
  section_heading: [],
}
```

### Helper functions (same module)

```typescript
import type { Editor } from '@tiptap/core'

export function currentElement(editor: Editor): ScreenplayElement | null {
  return (editor.state.selection.$from.parent.type.name as ScreenplayElement) ?? null
}

export function blockIsEmpty(editor: Editor): boolean {
  return editor.state.selection.$from.parent.content.size === 0
}

/** Caret is at the very end of the block's text content. */
export function caretAtBlockEnd(editor: Editor): boolean {
  const { $from, parent } = editor.state.selection
  return $from.parentOffset === parent.content.size
}

/** Caret is at offset 0 of the block. */
export function caretAtBlockStart(editor: Editor): boolean {
  return editor.state.selection.$from.parentOffset === 0
}

/** True when the block is the FIRST block of the document. */
export function isFirstBlock(editor: Editor): boolean {
  return editor.state.selection.$from.depth === 1 && editor.state.selection.$from.index(0) === 0
}

/** Type of the block immediately before the caret's block (null if none). */
export function previousBlockType(editor: Editor): ScreenplayElement | null {
  const { $from } = editor.state.selection
  if ($from.index(0) === 0) return null
  const index = $from.index(0) - 1
  const node = editor.state.doc.child(index)
  return node.type.name as ScreenplayElement
}
```

### Unified `handleEnter` (formal specification)

**Preconditions**: `currentElement(e) ≠ null`; the selection is a caret (empty
selection) — for range selections Enter first deletes the range, then applies
caret logic.

```pascal
ALGORITHM handleEnter(editor) → boolean
  PRECONDITION: currentElement(editor) ≠ null
  POSTCONDITION: returns true iff the key was fully handled (no default PM behavior)

  IF selection is a range THEN
    delete selection contents first (editor.commands.deleteSelection())
  END IF

  node ← currentElement(editor)

  IF blockIsEmpty(editor) THEN
    // Predictable exit: empty block + Enter → convert to action, do not insert
    RETURN editor.chain().focus().clearNodes().setNode('action').run()
    -- clearNodes removes the empty node; setNode('action') re-creates it as action.
    -- (For node = action this is a no-op conversion → stays action, caret stays.)
    -- For node = character/dialogue/parenthetical/transition/shot/section_heading:
    --   the empty block becomes an empty action the writer can keep typing in.
  END IF

  IF caretAtBlockEnd(editor) THEN
    next ← ENTER_NEXT[node]
    RETURN editor.chain().focus()
      .splitBlock()            -- split, second half inherits node type
      .setNode(next)           -- set the NEW (second) block to the target type
      .run()
    -- Special case: node = dialogue, next = character: after splitBlock the
    -- caret sits in the second dialogue block; setNode('character') converts it.
    -- Special case: node = scene_heading: splitBlock then setNode('action');
    --   the new action inherits NO id/sceneId (correct — action has no attrs).
    -- Special case: next = scene_heading (from transition): the new
    --   scene_heading's id/sceneId attrs are auto-generated by its
    --   addAttributes defaults — verified by test.
  ELSE
    // Mid-block split: preserve the element type on both halves
    IF node = dialogue THEN
      RETURN editor.commands.splitBlock()   -- both halves stay dialogue
    END IF
    RETURN editor.commands.splitBlock()     -- default split, type preserved
  END IF
END ALGORITHM
```

**Mid-block nuance**: For `character`, mid-block Enter (rare — a name is one
line) also does a plain `splitBlock` producing two character blocks; the writer
converts the second with Tab. This is deliberate: never auto-guess.

### Unified `handleShiftEnter`

Add `HardBreak` from `@tiptap/extension-hard-break` to `EXTENSIONS` in
`ScreenplayEditor.tsx`. Configure it to handle `Shift-Enter` (its default) and
disable its `Mod-Enter` binding (conflicts with nothing today, but keep the
map explicit):

```typescript
import HardBreak from '@tiptap/extension-hard-break'

// in EXTENSIONS:
HardBreak.configure({ keepMarks: false }),
```

Per-element rule: **every element** allows a soft line break within the same
block (multi-line action, multi-line dialogue). No element-specific handling is
needed; the extension's default `Shift-Enter → insertHardBreak` suffices.
Do NOT intercept `Shift-Enter` in element extensions (remove any future
handlers; current extensions have none).

### Unified `handleTab` / `handleShiftTab`

```pascal
ALGORITHM handleTab(editor, shift) → boolean
  PRECONDITION: editor is focused
  POSTCONDITION: returns true iff handled; NEVER calls blur()/focus() on
                 external elements; when returning false the key is NOT
                 prevented (focus stays in editor because there is no
                 tabbable element inside the editor DOM and ProseMirror
                 consumes it — see Focus Trap below)

  node ← currentElement(editor)
  target ← shift ? SHIFT_TAB_NEXT[node] : TAB_NEXT[node]

  IF target = null THEN
    RETURN true   -- consumed as a no-op: prevents focus escape
  END IF

  RETURN convertBlockTo(editor, target)
END ALGORITHM
```

**Focus trap**: To guarantee Tab never leaves the editor, the conversion
extension also registers `Tab` and `Shift-Tab` at the *document* level (an
extension whose `addKeyboardShortcuts` returns handlers for `Tab`/`Shift-Tab`
that always return `true` after delegating). Since Tiptap keymap handlers
run before the browser default, returning `true` (handled) for every Tab
press while the editor owns focus means focus never escapes. (This is a
behavioral requirement from `docs/05` §3.)

**Conversion must not lose text**: `convertBlockTo` (Part 4) uses
`setNodeMarkup`-style update via `setNode` which preserves inline content.
Exception — converting a non-empty `section_heading` (needs `level` attr) and
`scene_heading` (needs `id`/`sceneId` attrs): `convertBlockTo` supplies
defaults for missing attrs.

### Unified `handleBackspace`

```pascal
ALGORITHM handleBackspace(editor) → boolean
  PRECONDITION: caret at block start (parentOffset = 0), block is not first block

  node ← currentElement(editor)
  prev ← previousBlockType(editor)

  IF prev = null THEN
    RETURN false   -- first block: default behavior (no merge possible)
  END IF

  IF blockIsEmpty(editor) THEN
    // Predictable exit: delete the empty block, caret moves to end of prev
    RETURN editor.commands.selectNodeBackward() ∨
           editor.chain().focus().deleteCurrentNode().run()
    -- Implementation: if the empty block is the only block, convert to action
    -- instead of deleting (document must always have ≥ 1 block).
  END IF

  mergeTargets ← BACKSPACE_MERGE[node]
  IF prev ∈ mergeTargets THEN
    // Merge: join blocks, result takes PREVIOUS node's type
    RETURN editor.commands.joinBackward()
  END IF

  // Non-mergeable pair and block non-empty: convert current to action
  -- (keeps text; next Backspace, now at start of an action, may merge with
  --  a preceding action via the action/action rule)
  RETURN convertBlockTo(editor, 'action')
END ALGORITHM
```

Edge cases (all testable):

- Empty block is the document's only block → `convertBlockTo('action')`, no deletion.
- `character` non-empty at start, prev = `action` → character converts to action
  (never merges), writer presses Backspace again → action/action merge.
- `dialogue` at start, prev = `dialogue` (no character between, unusual) →
  not in merge map → convert current to action.
- `scene_heading` at start → convert to action (never merge; preserves text).

### Extension rewrite pattern

Each of the eight extensions replaces its `addKeyboardShortcuts` body with
delegation (identical shape; shown for `CharacterExtension`):

```typescript
import {
  handleEnter, handleTab, handleShiftTab, handleBackspace,
} from '../keyboard/elementTransitions.js'

addKeyboardShortcuts() {
  return {
    Enter: () => handleEnter(this.editor),
    Tab: () => handleTab(this.editor, false),
    'Shift-Tab': () => handleTab(this.editor, true),
    Backspace: () => {
      // only intercept when caret at block start
      const { $from } = this.editor.state.selection
      if ($from.parentOffset !== 0) return false
      return handleBackspace(this.editor)
    },
  }
}
```

`Shift-Enter` is NOT handled per-extension (HardBreak owns it).

---

## Part 2 — Character Autocomplete (low-level)

### Design decision

Do NOT use `@tiptap/suggestion`. That utility is built for inline trigger
characters in text (mentions), while a screenplay character cue is a *block
node whose entire text is the query*. Instead: a custom ProseMirror plugin that
computes suggestion state on every transaction, plus a React popup that reads
state through a plugin view callback. This gives full control of Enter/Tab
interception priority (autocomplete must win over the element Enter/Tab rules
when a popup is open).

### Character name extraction — `packages/screenplay-editor/src/docScan.ts`

```typescript
import type { Node as PMNode } from 'prosemirror-model'

export interface CharacterEntry {
  /** Canonical base name, e.g. "MARA" — extension suffixes stripped. */
  base: string
  /** Normalized key: base name uppercased, whitespace collapsed. */
  key: string
  /** Occurrence count in document (for sort priority). */
  count: number
}

const EXT_SUFFIX_RE = /\s*(\((?:V\.O\.|O\.S\.|O\.C\.|CONT'D)\)|\(CONT'D\))\s*$/i

/** Extract canonical character names from a ProseMirror doc. */
export function extractCharacters(doc: PMNode): Map<string, CharacterEntry> {
  const map = new Map<string, CharacterEntry>()
  doc.forEach((node) => {
    if (node.type.name !== 'character') return
    const raw = node.textContent.trim()
    if (!raw) return
    const base = raw.replace(EXT_SUFFIX_RE, '').trim()
    if (!base) return
    const key = base.toUpperCase().replace(/\s+/g, ' ')
    const existing = map.get(key)
    if (existing) existing.count += 1
    else map.set(key, { base, key, count: 1 })
  })
  return map
}
```

### Suggestion computation

**File**: `packages/screenplay-editor/src/autocomplete/suggest.ts`

```typescript
export const CHARACTER_EXTENSIONS = ['(V.O.)', "(O.S.)", "(CONT'D)"] as const
export const TIME_OF_DAY = ['DAY', 'NIGHT', 'DUSK', 'DAWN', 'CONTINUOUS', 'LATER'] as const

export interface SuggestionItem {
  /** Full text to place in the node when accepted. */
  insertText: string
  /** Display label. */
  label: string
  /** 'character-base' | 'character-ext' | 'location' | 'timeofday' */
  kind: SuggestionKind
}

export function characterSuggestions(
  query: string,
  characters: Map<string, CharacterEntry>,
): SuggestionItem[] {
  const q = query.trim().toUpperCase().replace(/\s+/g, ' ')
  if (q.length === 0) return []

  // Strip any extension the writer already typed so we match base names
  const baseQuery = q.replace(EXT_SUFFIX_RE, '').trim()

  const items: SuggestionItem[] = []

  // 1. Base-name matches, ordered by count desc, then alphabetical
  const matches = [...characters.values()]
    .filter((c) => c.key.startsWith(baseQuery) && c.key !== q)
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key))
    .slice(0, 6)
  for (const m of matches) {
    items.push({ insertText: m.base, label: m.base, kind: 'character-base' })
    // 2. Extension variants for the top 3 matches only
    if (matches.indexOf(m) < 3) {
      for (const ext of CHARACTER_EXTENSIONS) {
        items.push({
          insertText: `${m.base.toUpperCase()} ${ext}`,
          label: `${m.base.toUpperCase()} ${ext}`,
          kind: 'character-ext',
        })
      }
    }
  }
  return items.slice(0, 8)
}
```

**Matching rules** (normative):
- Case-insensitive (query normalized to uppercase, keys uppercase).
- Prefix match on the base name.
- Exact current text (with extension stripped) equal to a known key is EXCLUDED
  (no self-suggestion).
- New names: if no suggestions match, the popup does not render. Typing a new
  name and pressing Enter accepts the *typed* text (the element Enter rule
  runs normally when no item is highlighted / no popup). No forced DB entry,
  no characterId assignment (identity = normalized base name).

### AutocompleteExtension — ProseMirror plugin

**File**: `packages/screenplay-editor/src/autocomplete/AutocompleteExtension.ts`

```typescript
import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from 'prosemirror-state'
import { Decoration } from 'prosemirror-view'

export interface AutocompleteState {
  active: boolean
  /** 'character' | 'scene_heading' */
  trigger: 'character' | 'scene_heading' | null
  query: string
  items: SuggestionItem[]
  activeIndex: number
  /** Screen coords (top/left) under which to render the popup. */
  coords: { top: number; left: number } | null
}

export const autocompleteKey = new PluginKey<AutocompleteState>('screenplayAutocomplete')

export const AutocompleteExtension = Extension.create({
  name: 'screenplayAutocomplete',

  addProseMirrorPlugins() {
    const self = this
    return [
      new Plugin<AutocompleteState>({
        key: autocompleteKey,
        state: {
          init: () => emptyAutocompleteState(),
          apply(tr, prev) {
            // (a) selection moved or doc changed → recompute
            if (!tr.selectionSet && !tr.docChanged) return prev
            const state = computeAutocompleteState(self.editor, tr)
            return state
          },
        },
        props: {
          handleKeyDown(view, event) {
            const state = autocompleteKey.getState(view.state)
            if (!state.active || state.items.length === 0) return false
            switch (event.key) {
              case 'ArrowDown':
                setActiveIndex(view, (state.activeIndex + 1) % state.items.length)
                return true
              case 'ArrowUp':
                setActiveIndex(view, (state.activeIndex - 1 + state.items.length) % state.items.length)
                return true
              case 'Enter':
              case 'Tab':
                acceptItem(view, state, state.activeIndex)
                return true   // CRITICAL: beats the element Enter/Tab rules
              case 'Escape':
                dismiss(view)
                return true
            }
            return false
          },
        },
        view(view) {
          return {
            update: (v, prev) => {
              const state = autocompleteKey.getState(v.state)
              const prevS = autocompleteKey.getState(prev)
              self.options.onStateChange?.(state)   // → React (via editor storage)
            },
            destroy: () => { self.options.onStateChange?.(emptyAutocompleteState()) },
          }
        },
      }),
    ]
  },
})
```

**Why `handleKeyDown` in the plugin wins**: ProseMirror plugin `handleKeyDown`
props run BEFORE keymap plugins (Tiptap keyboard shortcuts). So Arrow/Enter/
Tab/Escape are intercepted by the autocomplete before the element transition
rules only when a popup is active. When inactive, `return false` lets the
keymap run normally.

**State computation** (pure, in `suggest.ts`):

```typescript
function computeAutocompleteState(editor, tr): AutocompleteState {
  const { $from, empty } = tr.selection
  if (!empty) return emptyState()
  const parent = $from.parent
  const type = parent.type.name

  if (type === 'character') {
    const textBefore = parent.textContent.slice(0, $from.parentOffset)
    const query = textBefore
    if (query.trim().length === 0) return emptyState()
    // Coordinates: caret position
    const coords = editor.view.coordsAtPos($from.pos)
    const chars = extractCharacters(tr.doc)
    const items = characterSuggestions(query, chars)
    if (items.length === 0) return emptyState()
    return { active: true, trigger: 'character', query, items, activeIndex: 0,
             coords: { top: coords.bottom, left: coords.left } }
  }

  if (type === 'scene_heading') {
    return computeSceneHeadingState(editor, tr)   // Part 3
  }

  return emptyState()
}
```

**Acceptance** (`acceptItem`):

```typescript
function acceptItem(view, state, index) {
  const item = state.items[index]
  const { $from } = view.state.selection
  const nodeStart = $from.pos - $from.parentOffset   // start of the block
  const nodeEnd = nodeStart + $from.parent.content.size

  const tr = view.state.tr
  if (state.trigger === 'character') {
    // Replace the ENTIRE block text with the item's insertText
    tr.insertText(item.insertText, nodeStart, nodeEnd)
  } else {
    // scene_heading: item.insertText is a complete heading
    tr.insertText(item.insertText, nodeStart, nodeEnd)
  }
  // Move caret to end of inserted text
  tr.setSelection(TextSelection.near(tr.doc.resolve(nodeStart + item.insertText.length)))
  view.dispatch(tr)
}
```

**No duplicate identities**: acceptance never writes `characterId`; canonical
identity is the normalized base name computed on read (docScan). Two "MARA"
cues are the same character by definition; "MARA (V.O.)" strips to "MARA".

### React popup

**File**: `apps/desktop/src/features/screenplay/AutocompletePopup.tsx`

```typescript
import { useEffect, useRef } from 'react'
import { useEditorInstance } from './EditorContext'

interface Item { label: string; kind: string }

export function AutocompletePopup() {
  const editor = useEditorInstance()
  const [state, setState] = useState<AutocompleteState | null>(null)
  const listRef = useRef<HTMLUListElement>(null)

  useEffect(() => {
    if (!editor) return
    // Read plugin state on every transaction (cheap: compare refs)
    const onChange = () => setState(autocompleteKey.getState(editor.state))
    editor.on('transaction', onChange)
    return () => { editor.off('transaction', onChange) }
  }, [editor])

  if (!state?.active || state.items.length === 0) return null

  return (
    <ul
      className="autocomplete-popup"
      role="listbox"
      aria-label="Suggestions"
      style={{ position: 'fixed', top: state.coords.top + 4, left: state.coords.left, zIndex: 50 }}
    >
      {state.items.map((item, i) => (
        <li
          key={item.label}
          role="option"
          aria-selected={i === state.activeIndex}
          ref={i === state.activeIndex ? activeItemRef : undefined}
          className={i === state.activeIndex ? 'selected' : ''}
        >
          {item.label}
          {item.kind === 'character-ext' && <span className="ext-tag">extension</span>}
        </li>
      ))}
    </ul>
  )
}
```

Keydown (Arrow/Enter/Escape) is handled by the plugin, not React — the popup
is display-only. This avoids double-handling and keeps keyboard flow entirely
inside ProseMirror. The `role="listbox"`/`role="option"` markup satisfies the
screen-reader structure requirement; `aria-live` is unnecessary because
selection follows focus via plugin state.

**Blur dismissal**: when the editor loses focus, plugin state must clear.
Wire `editor.view.dom` `blur` → `dismiss(view)` inside the plugin's `view.init`.

---

## Part 3 — Scene Heading Assistance

Same popup machinery, different query parser.

### Heading parser — `docScan.ts` additions

```typescript
export interface SceneHeadingParts {
  /** "INT." | "EXT." | "INT./EXT." | "" (not yet typed) */
  prefix: string
  /** Location text without prefix/time, e.g. "ABANDONED HOUSE" */
  location: string
  /** Time of day if present, e.g. "NIGHT" */
  time: string | null
  /** True when the parser found the full INT./EXT. - LOCATION - TIME shape */
  complete: boolean
}

const HEADING_RE = /^\s*(INT\.|EXT\.|INT\./EXT\.|I/E\.|INT\/EXT\.?)?\s*(.*?)\s*(?:-\s*([A-Z]+\.?))?\s*$/

export function parseSceneHeading(text: string): SceneHeadingParts {
  const m = text.match(HEADING_RE)
  return { prefix: m?.[1] ?? '', location: m?.[2] ?? '', time: m?.[3] ?? null,
           complete: Boolean(m?.[1] && m?.[2] && m?.[3]) }
}

/** All locations used in this document, most-frequent first. */
export function extractLocations(doc: PMNode): string[] {
  const counts = new Map<string, number>()
  doc.forEach((node) => {
    if (node.type.name !== 'scene_heading') return
    const { location } = parseSceneHeading(node.textContent)
    const key = location.trim().toUpperCase()
    if (!key) return
    counts.set(key, (counts.get(key) ?? 0) + 1)
  })
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([, v]) => v)  // see note below — returns canonical location strings
}
```

(Note: store the canonical — most common original-cased — form for display;
implementation may keep a `Map<string, { display: string; count: number }>`.)

### Suggestion rules

In a `scene_heading` node, compute `parts = parseSceneHeading(textBeforeCaret)`:

| Document state | Suggestions |
|---|---|
| No prefix typed, node empty | Prefix completions: `INT.`, `EXT.`, `INT./EXT.` (kind `location`) |
| Prefix typed, location empty/partial | Previously used locations that prefix-match, offered as **full headings**: `INT. ABANDONED HOUSE` — plus, if the typed location is new, no location items; instead show time-of-day template `INT. <typed> - DAY` etc. as `timeofday` items |
| Location complete (prefix + words) and no `-` yet | Time-of-day completions: `<prefix> <LOCATION> - DAY`, `… NIGHT`, `… CONTINUOUS` … |

```typescript
export function sceneHeadingSuggestions(
  query: string, locations: { display: string; key: string }[],
): SuggestionItem[] {
  const parts = parseSceneHeading(query)
  const items: SuggestionItem[] = []

  if (!parts.prefix) {
    return ['INT.', 'EXT.', 'INT./EXT.'].map((p) => ({
      insertText: p + ' ', label: p, kind: 'location' as const,
    }))
  }

  if (!parts.location || parts.location.length < 2) {
    // offer previously used locations as complete prefixes
    for (const loc of locations.slice(0, 6)) {
      const prefix = parts.prefix || 'INT.'
      items.push({
        insertText: `${prefix} ${loc.display.toUpperCase()}`,
        label: `${prefix} ${loc.display.toUpperCase()}`,
        kind: 'location',
      })
    }
    return items.slice(0, 8)
  }

  // location present → offer time-of-day completions
  const head = `${parts.prefix} ${parts.location.toUpperCase()}`
  const timeQuery = (parts.time ?? '').toUpperCase()
  const times = TIME_OF_DAY.filter(
    (t) => !timeQuery || t.startsWith(timeQuery),
  )
  return times.map((t) => ({
    insertText: `${head} - ${t}`, label: `${head} - ${t}`, kind: 'timeofday' as const,
  }))
}
```

**Never rewrite user text without explicit selection**: acceptance only fires
on Enter/Tab with a highlighted item; the plugin never mutates text on its own.
Tolerant parsing: `parseSceneHeading` returns whatever it can match; unusual
headings simply produce no location/time extraction (display as-is).

---

## Part 4 — Element Conversion Shortcuts and Menu

### `convertBlockTo` command

**File**: `packages/screenplay-editor/src/conversion/ElementConversionExtension.ts`

```typescript
import { Extension } from '@tiptap/core'
import type { ScreenplayElement } from '../keyboard/elementTransitions.js'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    screenplayConversion: {
      convertBlockTo: (target: ScreenplayElement) => ReturnType
    }
  }
}

const CONVERSION_SHORTCUTS: Record<string, ScreenplayElement> = {
  'Alt-1': 'scene_heading',
  'Alt-2': 'action',
  'Alt-3': 'character',
  'Alt-4': 'dialogue',
  'Alt-5': 'parenthetical',
  'Alt-6': 'transition',
  'Alt-7': 'shot',
  'Alt-8': 'section_heading',
}

export const ElementConversionExtension = Extension.create({
  name: 'screenplayConversion',

  addCommands() {
    return {
      convertBlockTo:
        (target) =>
        ({ commands, editor }) => {
          const current = editor.state.selection.$from.parent.type.name
          if (current === 'doc') return false
          // setNode preserves inline content; attrs get defaults
          return commands.setNode(target)
        },
    }
  },

  addKeyboardShortcuts() {
    const handlers: Record<string, () => boolean> = {}
    for (const [keys, target] of Object.entries(CONVERSION_SHORTCUTS)) {
      handlers[keys] = () => this.editor.commands.convertBlockTo(target)
    }
    // Also support Cmd/Ctrl+1..8 on platforms where Alt+digit is taken:
    for (const [keys, target] of Object.entries(CONVERSION_SHORTCUTS)) {
      handlers[keys.replace('Alt', 'Mod')] = () => this.editor.commands.convertBlockTo(target)
    }
    return handlers
  },
})
```

**Attribute defaults on conversion** (in the target node extensions, extend
`addAttributes` defaults — verify each):

- → `scene_heading`: `id`/`sceneId` already default to `crypto.randomUUID()`.
- → `section_heading`: `level` defaults to `1` (add to SectionHeading attrs).
- Conversions must keep node `id`/`sceneId` when converting scene_heading →
  other → back? **Decision**: conversion via `setNode` replaces node attrs
  wholesale; `sceneId` is lost on round-trip. This is acceptable (a heading
  converted away and back is a new scene); the scene navigator reindexes.
  Document this in code comments.

**No digit shortcut collision**: `Mod-1..8` in the web view normally switches
browser tabs; in Tauri (WKWebView/webview) there are no browser tabs, so safe.
The menu also shows both bindings.

### Menu component

**File**: `apps/desktop/src/features/screenplay/ElementMenu.tsx`

- Topbar dropdown button labeled with the **current element type** (e.g.
  "Action ▾"), reading current type via a 300ms-throttled subscription to
  `editor.on('transaction')` through the registry editor (or a
  `currentElement` mirror in `projectStore` updated by
  `ScreenplayEditor`'s transaction listener).
- Items: 8 entries with labels and shortcuts
  (`Scene Heading (Alt+1)` … `Section Heading (Alt+8)`).
- Each item: `getActiveEditor()?.chain().focus().convertBlockTo(t).run()`.
- Keyboard accessible: native `<button>` + `aria-haspopup="menu"`, arrow-key
  navigation, Escape closes, focus restored to button (then editor on Escape).

---

## Part 5 — Find and Replace (low-level)

### Decision

No `prosemirror-search` (not in the dependency tree, differs across PM
versions). Custom plugin, ~200 lines, fully testable.

### `FindReplaceExtension`

**File**: `packages/screenplay-editor/src/findReplace/FindReplaceExtension.ts`

```typescript
import { Extension } from '@tiptap/core'
import { Plugin, PluginKey, TextSelection } from 'prosemirror-state'
import { Decoration, DecorationSet } from 'prosemirror-view'

export interface MatchRange { from: number; to: number }
export interface FindReplaceState {
  query: string
  replacement: string
  caseSensitive: boolean
  matches: MatchRange[]
  activeIndex: number   // -1 = none
  visible: boolean
}

export const findReplaceKey = new PluginKey<FindReplaceState>('findReplace')

// ── Match scanning ──────────────────────────────────────────────────────────

export function scanMatches(doc: PMNode, query: string, caseSensitive: boolean): MatchRange[] {
  const matches: MatchRange[] = []
  if (query.length === 0) return matches
  const needle = caseSensitive ? query : query.toLowerCase()

  doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return true
    const hay = caseSensitive ? node.text : node.text.toLowerCase()
    let idx = 0
    while ((idx = hay.indexOf(needle, idx)) !== -1) {
      matches.push({ from: pos + idx, to: pos + idx + needle.length })
      idx += needle.length   // non-overlapping
    }
    return true
  })
  return matches
}
```

**Scoping rule**: matches never cross block boundaries (each text node scanned
independently — matches within a block with hard breaks still work because
hard breaks are separate nodes; a phrase spanning a hard break is NOT found.
Documented, matches `docs/05` find scope.)

### Plugin with decorations

```typescript
export const FindReplaceExtension = Extension.create({
  name: 'findReplace',

  addCommands() {
    return {
      setFindQuery: (q: string) => ({ dispatch, state }) =>
        dispatchMeta(state, dispatch, { type: 'query', value: q }),
      setFindReplacement: (r: string) => ({ dispatch, state }) =>
        dispatchMeta(state, dispatch, { type: 'replacement', value: r }),
      findNext: () => ({ dispatch, state, tr, view }) => {
        const s = findReplaceKey.getState(state)
        const next = s.matches.length
          ? (s.activeIndex + 1) % s.matches.length
          : -1
        dispatchMeta(state, dispatch, { type: 'index', value: next })
        // select & scroll AFTER meta dispatch
        const m = s.matches[next]
        if (m) {
          const sel = TextSelection.create(tr.doc, m.from, m.to)
          view.dispatch(view.state.tr.setSelection(sel).scrollIntoView())
        }
        return true
      },
      findPrev: () => ({ dispatch, state, tr, view }) => { /* activeIndex - 1 mod len */ },
      replaceCurrentMatch: () => ({ state, dispatch, tr }) => {
        const s = findReplaceKey.getState(state)
        if (s.activeIndex < 0 || !s.matches[s.activeIndex]) return false
        const m = s.matches[s.activeIndex]
        tr.insertText(s.replacement, m.from, m.to)
        dispatch(tr)   // doc change → apply() recomputes matches
        return true
      },
      replaceAllMatches: () => ({ state, dispatch }) => {
        const s = findReplaceKey.getState(state)
        if (s.matches.length === 0) return false
        const tr = state.tr
        // Replace from LAST match to first so positions stay valid
        const ordered = [...s.matches].sort((a, b) => b.from - a.from)
        for (const m of ordered) tr.insertText(s.replacement, m.from, m.to)
        tr.addStep? /* no-op */ 0
        dispatch(tr)
        return true
      },
      closeFind: () => ({ dispatch, state }) =>
        dispatchMeta(state, dispatch, { type: 'close' }),
    }
  },

  addProseMirrorPlugins() {
    const self = this
    return [
      new Plugin<FindReplaceState>({
        key: findReplaceKey,
        state: {
          init: () => ({ query: '', replacement: '', caseSensitive: false,
                         matches: [], activeIndex: -1, visible: false }),
          apply(tr, prev) {
            // 1. read meta
            const meta = tr.getMeta(findReplaceKey)
            let next = prev
            if (meta) next = applyMeta(prev, meta)

            // 2. recompute on doc change, or when query changed
            if (tr.docChanged || (meta && meta.type === 'query')) {
              const matches = scanMatches(tr.doc, next.query, next.caseSensitive)
              const activeIndex = matches.length ? Math.min(next.activeIndex, matches.length - 1) : -1
              next = { ...next, matches, activeIndex }
            }
            return next
          },
        },
        props: {
          decorations(state) {
            const s = findReplaceKey.getState(state)
            if (s.query.length === 0 || s.matches.length === 0) return DecorationSet.empty
            return DecorationSet.create(state.doc, s.matches.map((m, i) =>
              Decoration.inline(m.from, m.to, {
                class: i === s.activeIndex ? 'find-match find-match-active' : 'find-match',
              }),
            ))
          },
        },
      }),
    ]
  },
})
```

`dispatchMeta` helper: `const tr = state.tr; tr.setMeta(findReplaceKey, meta); dispatch(tr)`.
`applyMeta` folds the meta into the state per `meta.type` (`query`,
`replacement`, `index`, `caseSensitive`, `open`, `close`).

**Commands declared in the `Commands` interface** (same declare-module pattern
as conversion): `setFindQuery`, `setFindReplacement`, `findNext`, `findPrev`,
`replaceCurrentMatch`, `replaceAllMatches`, `closeFind`.

**Undo**: replacements go through normal transactions → the History extension
covers them; Ctrl/Cmd+Z after Replace All restores all matches at once.

### React bar

**File**: `apps/desktop/src/features/screenplay/FindReplaceBar.tsx`

- Rendered by `WorkspaceShell` directly above the editor `<main>` when
  `projectStore.findReplace.visible === true`.
- `find` mode (single input) vs `find+replace` (two inputs + Replace/Replace
  All buttons); mode toggled by the invoking shortcut.
- Global shortcuts — in `WorkspaceShell`:

```typescript
useEffect(() => {
  const onKeyDown = (e: KeyboardEvent) => {
    const mod = e.ctrlKey || e.metaKey
    if (mod && e.key.toLowerCase() === 'f') {
      e.preventDefault()
      openFind('find')      // store: findReplace = { visible: true, mode: 'find' }
    }
    if (mod && e.key.toLowerCase() === 'h') {
      e.preventDefault()
      openFind('replace')
    }
    if (e.key === 'Escape' && findVisible) closeFindAndRefocus()
  }
  window.addEventListener('keydown', onKeyDown, true)  // capture: beats editor
  return () => window.removeEventListener('keydown', onKeyDown, true)
}, [])
```

- Inside the bar: `Enter` → `findNext()`, `Shift+Enter` → `findPrev()`,
  `Escape` → close + `getActiveEditor()?.commands.focus()`.
- Input `onChange` → `editor.commands.setFindQuery(value)` (debounce 100ms).
- Match counter: `12 / 34` read from plugin state via the same
  transaction-listener pattern as the autocomplete popup.
- `aria-live="polite"` match counter; role="search".

CSS (globals.css): `.find-match { background: var(--color-find-match); }`
`.find-match-active { background: var(--color-find-match-active); outline: 1px solid var(--color-accent); }`
— colors must differ in BOTH themes and not rely on color alone for the
active match (outline + bold).

---

## Part 6 — Scene Navigator

### Extraction

**File**: `apps/desktop/src/features/screenplay/useScenes.ts`

```typescript
export interface SceneEntry {
  sceneId: string
  nodePos: number        // position of the scene_heading node start
  headingText: string
  index: number          // 1-based
}

export function useScenes(editor: Editor | null): SceneEntry[] {
  const [scenes, setScenes] = useState<SceneEntry[]>([])
  useEffect(() => {
    if (!editor) return
    const recompute = () => {
      const result: SceneEntry[] = []
      let i = 1
      editor.state.doc.forEach((node, offset) => {
        if (node.type.name === 'scene_heading') {
          result.push({
            sceneId: (node.attrs.sceneId as string) ?? crypto.randomUUID(),
            nodePos: offset,
            headingText: node.textContent || '(untitled scene)',
            index: i++,
          })
        }
      })
      setScenes(result)
    }
    recompute()
    editor.on('update', recompute)
    return () => { editor.off('update', recompute) }
  }, [editor])
  return scenes
}
```

`doc.forEach` with offset gives absolute positions — jumping:

```typescript
editor
  .chain()
  .focus()
  .setTextSelection(scene.nodePos + 1)   // inside the heading
  .scrollIntoView()
  .run()
```

### Panel

**File**: `apps/desktop/src/features/workspace/SceneNavigatorPanel.tsx`

- Refactor `DocumentListPanel`'s `<aside>` into a `SidebarPanel` shell with a
  two-tab header: **Screenplays** | **Scenes (N)**. Tab state local
  (`useState<'documents' | 'scenes'>`), default 'documents'.
- Scenes tab renders `SceneNavigatorPanel` (needs the editor — get it from
  `getActiveEditor()` and re-render on `editor.on('transaction')` via a
  `useSyncExternalStore`-style subscription or a force-update listener).
- Each row: `#`, heading text (truncated), active scene highlighted.
- Active scene tracking: on editor transaction, find the `scene_heading`
  before the caret (iterate `doc.children` accumulating positions vs
  `selection.from`) → `activeSceneId`.
- Click row → jump (above) and set `activeSceneId`.
- Empty state: "No scenes yet — start a line with a scene heading."
- Full keyboard access: rows are `<button>`s; Tab moves between them (sidebar
  is outside the editor so Tab is not trapped there).

**Sidebar refactor scope**: keep `DocumentListPanel`'s internals; extract its
`<aside>` wrapper into `SidebarPanel.tsx` (width 240px, tabs, children). No
behavior changes to document CRUD.

---

## Part 7 — Word Count and Estimated Runtime

**File**: `apps/desktop/src/features/screenplay/useDocumentStats.ts`

```typescript
export interface DocStats { words: number; estimatedMinutes: number }

/** words / 200 ≈ pages ≈ minutes (1 page ≈ 1 minute) — replaced by real
 *  pagination in Milestone 4. */
export const WORDS_PER_PAGE_ESTIMATE = 200

export function useDocumentStats(editor: Editor | null): DocStats {
  const [stats, setStats] = useState<DocStats>({ words: 0, estimatedMinutes: 0 })
  useEffect(() => {
    if (!editor) return
    let timer: ReturnType<typeof setTimeout> | null = null
    const schedule = () => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        const doc = serializeToScreenplay(editor.getJSON())
        const words = wordCount(doc)
        setStats({
          words,
          estimatedMinutes: Math.round((words / WORDS_PER_PAGE_ESTIMATE) * 10) / 10,
        })
      }, 500)
    }
    schedule()
    editor.on('update', schedule)
    return () => {
      editor.off('update', schedule)
      if (timer) clearTimeout(timer)
    }
  }, [editor])
  return stats
}
```

**Display** — `StatsBadge` in `WorkspaceTopBar` right side:
`{words.toLocaleString()} words · ≈{estimatedMinutes} min`
with `aria-live="off"` (updates too frequent for polite), plus a tooltip:
"Estimated. Accurate page counts arrive with pagination (Milestone 4)."

---

## Part 8 — Focus Mode

### Store additions (`projectStore.ts`)

```typescript
focusMode: boolean
toggleFocusMode: () => void
findReplace: { visible: boolean; mode: 'find' | 'replace' }
setFindReplace: (next: { visible: boolean; mode: 'find' | 'replace' }) => void
```

### Behavior

- Toggle: topbar button (icon: maximize/minimize, Lucide, aria-label
  "Toggle focus mode") + `Ctrl/Cmd+Shift+F` (global capture listener in
  `WorkspaceShell`, `preventDefault`).
- When ON: `DocumentListPanel`/`SidebarPanel` and any right panels hidden
  (`display: none` via `.app-shell.focus-mode .workspace-sidebar { display: none }`),
  topbar collapses to a 32px strip (project name + exit-focus button only;
  stats badge and save indicator retained), editor page centered with
  `margin: 0 auto` and full height (`min-height: 100%`).
- Exit: same shortcut, the topbar button, or `Escape` — **only when no other
  transient UI is open** (find bar and autocomplete handle their own Escape
  first; since both are earlier in the capture chain, focus mode's Escape
  handler checks `!findReplace.visible` and the autocomplete state is empty
  before exiting).
- Persisted for the session only (not across restarts) — no storage change.

---

## Part 9 — File Layout (all new/modified files)

```
packages/screenplay-editor/src/
  keyboard/elementTransitions.ts        [NEW] rule tables + helpers + handlers
  autocomplete/AutocompleteExtension.ts [NEW] PM plugin, state, key handling
  autocomplete/suggest.ts               [NEW] character + scene heading suggestion fns
  docScan.ts                            [NEW] extractCharacters, extractLocations, parseSceneHeading
  conversion/ElementConversionExtension.ts [NEW] Alt/Mod+1..8 + convertBlockTo
  findReplace/FindReplaceExtension.ts   [NEW] scan, decorations, commands
  extensions/*.ts                       [MOD] delegate keyboard to elementTransitions
  extensions/SectionHeadingExtension.ts [MOD] add level attr
  index.ts                              [MOD] export all new modules

apps/desktop/src/features/screenplay/
  EditorContext.tsx                     [NEW] context + hook
  editorRegistry.ts                     [NEW] module-level active editor registry
  AutocompletePopup.tsx                 [NEW]
  ElementMenu.tsx                       [NEW]
  FindReplaceBar.tsx                    [NEW]
  useScenes.ts                          [NEW]
  useDocumentStats.ts                   [NEW]
  ScreenplayEditor.tsx                  [MOD] add HardBreak, AutocompleteExtension,
                                             ElementConversionExtension, FindReplaceExtension;
                                             register editor; wrap in EditorContext;
                                             render AutocompletePopup
apps/desktop/src/features/workspace/
  SidebarPanel.tsx                      [NEW] tabs shell (extracted from DocumentListPanel)
  SceneNavigatorPanel.tsx               [NEW]
  DocumentListPanel.tsx                 [MOD] strip aside wrapper, become tab content
  WorkspaceTopBar.tsx                   [MOD] ElementMenu, StatsBadge, focus toggle, find button
  WorkspaceShell.tsx                   [MOD] focus-mode class, FindReplaceBar slot, global keys
apps/desktop/src/stores/projectStore.ts [MOD] focusMode, findReplace
apps/desktop/src/styles/globals.css    [MOD] find-match, autocomplete-popup, focus-mode styles
```

`ScreenplayEditor.tsx` new EXTENSIONS list (complete):

```typescript
const EXTENSIONS = [
  ScreenplayDocExtension,
  Text, Bold, Italic, Underline, History,
  HardBreak.configure({ keepMarks: false }),
  SceneHeadingExtension, ActionExtension, CharacterExtension,
  DialogueExtension, ParentheticalExtension, TransitionExtension,
  ShotExtension, SectionHeadingExtension,
  AutocompleteExtension.configure({ onStateChange: noop }),  // popup reads state directly
  ElementConversionExtension,
  FindReplaceExtension,
]
```

---

## Components and Interfaces

Summary of every new component and its interface contract (details in the
Parts above).

### `AutocompleteExtension` (screenplay-editor package)

**Purpose**: compute character / scene-heading suggestions on every
transaction; intercept ArrowUp/Down/Enter/Tab/Escape while a popup is active.

**Interface (exports)**:
```typescript
autocompleteKey: PluginKey<AutocompleteState>
interface AutocompleteState {
  active: boolean
  trigger: 'character' | 'scene_heading' | null
  query: string
  items: SuggestionItem[]
  activeIndex: number
  coords: { top: number; left: number } | null
}
```

### `AutocompletePopup` (React)

**Props**: none — reads editor via `useEditorInstance()`, plugin state via
`autocompleteKey.getState(editor.state)` on every `transaction` event.
Display-only; all keyboard handling lives in the plugin.

### `ElementConversionExtension`

**Commands**: `convertBlockTo(target: ScreenplayElement)`.
**Shortcuts**: `Alt+1..8` and `Mod+1..8` per `CONVERSION_SHORTCUTS`.

### `ElementMenu` (React)

**Props**: `{ currentElement: ScreenplayElement | null }`. Renders dropdown;
invokes `getActiveEditor()?.chain().focus().convertBlockTo(t).run()`.

### `FindReplaceExtension`

**Commands**: `setFindQuery`, `setFindReplacement`, `findNext`, `findPrev`,
`replaceCurrentMatch`, `replaceAllMatches`, `closeFind`.
**State**: exported `FindReplaceState` via `findReplaceKey`.

### `FindReplaceBar` (React)

**Props**: none — visibility/mode from `projectStore.findReplace`, editor
from `getActiveEditor()`.

### `useScenes(editor)` → `SceneEntry[]`

`SceneEntry = { sceneId: string; nodePos: number; headingText: string; index: number }`

### `SceneNavigatorPanel` / `SidebarPanel` (React)

`SidebarPanel` renders the tabbed `<aside>`; `SceneNavigatorPanel` consumes
`useScenes(getActiveEditor())` and exposes jump-on-click.

### `useDocumentStats(editor)` → `DocStats`

`DocStats = { words: number; estimatedMinutes: number }`, debounced 500 ms.

### `EditorContext` / `editorRegistry`

`EditorContext` (React context) for components inside the editor tree;
`getActiveEditor()` for topbar/sidebar components outside it.

### projectStore additions

```typescript
focusMode: boolean
toggleFocusMode: () => void
findReplace: { visible: boolean; mode: 'find' | 'replace' }
setFindReplace: (next: { visible: boolean; mode: 'find' | 'replace' }) => void
```

## Data Models

### `AutocompleteState` / `SuggestionItem`

```typescript
interface SuggestionItem {
  insertText: string
  label: string
  kind: 'character-base' | 'character-ext' | 'location' | 'timeofday'
}
```
Validation: `insertText` non-empty; `kind` from the closed union;
`items.length <= 8`.

### `CharacterEntry` (docScan)

```typescript
interface CharacterEntry { base: string; key: string; count: number }
```
Validation: `key` is `base` uppercased with collapsed whitespace;
`count >= 1`; extracted entirely from the live document (no DB).

### `SceneHeadingParts` (docScan)

```typescript
interface SceneHeadingParts {
  prefix: string; location: string; time: string | null; complete: boolean
}
```

### `FindReplaceState`

```typescript
interface FindReplaceState {
  query: string
  replacement: string
  caseSensitive: boolean
  matches: MatchRange[]      // MatchRange = { from: number; to: number }
  activeIndex: number       // -1 when no active match
  visible: boolean
}
```
Validation: `matches` non-overlapping, ascending, never crossing block
boundaries; `0 <= activeIndex < matches.length` or `activeIndex === -1`.

### `SceneEntry` / `DocStats`

```typescript
interface SceneEntry { sceneId: string; nodePos: number; headingText: string; index: number }
interface DocStats { words: number; estimatedMinutes: number }
```

### Keyboard rule tables

`ENTER_NEXT`, `TAB_NEXT`, `SHIFT_TAB_NEXT`, `BACKSPACE_MERGE` are the
persisted behavioral contract (see Part 1 for the normative values).

## Error Handling

### Autocomplete failure modes
- `coordsAtPos` throwing on a detached selection: wrap in try/catch, return
  empty state (popup hides — never blocks typing).
- Suggestion scan is O(n) per transaction; guard: skip recompute when the
  transaction is only a selection change into a non-trigger node.

### Find/replace
- Replace with empty replacement string = deletion of match (valid, supported).
- Query with regex-special characters is treated literally (indexOf, never
  RegExp construction from user input — no ReDoS).
- `replaceAllMatches` when `matches.length === 0` returns false (no-op).

### Scene navigator
- Scene with empty text → "(untitled scene)" label; jump still works.

### Focus mode
- Toggling while find bar visible: keep find bar visible (it overlays editor
  content), only sidebar hides.

---

## Testing Strategy

### Unit — `keyboard/elementTransitions` (Vitest, headless editor via `new Editor` with jsdom)

For each element type × {empty, non-empty} × {caret at start, middle, end}:
- Enter produces `ENTER_NEXT` type at end; mid-block split preserves type;
  empty block converts to action.
- Tab/Shift-Tab conversions per tables; Tab in `scene_heading`/`transition`/
  `shot`/`section_heading` returns true (handled, no focus change).
- Backspace: merge pairs per `BACKSPACE_MERGE`; non-merge pairs convert to
  action; first-block returns false; only-block empty converts to action.
- Shift-Enter inserts hardBreak, node type unchanged (all 8 types).
- After `transition` + Enter: new block is `scene_heading` with valid
  `id`/`sceneId` UUIDs.

### Unit — `docScan` + `suggest`
- `extractCharacters`: dedupe, case-insensitive, extension stripping
  ("MARA (V.O.)" and "mara" both → MARA, count 2).
- `characterSuggestions`: prefix match, sort by count, self-exclusion,
  extension variants limited to top 3, max 8 items, empty on 0-char query.
- `parseSceneHeading`: full heading, no time, no prefix, garbage tolerant.
- `sceneHeadingSuggestions`: prefix offer, location offer, time offer per table.

### Unit — `findReplace`
- `scanMatches`: multiple per text node, across multiple nodes, case
  sensitivity, empty query → [], no cross-block match, overlapping pattern
  ("aa" in "aaa" → 1 match).
- Replace current: active match replaced, others intact, matches recomputed.
- Replace all: all replaced (reverse-order positions), undo restores all.
- Round trip through editor instance: `setFindQuery` → decorations count
  equals match count (inspect plugin state, not DOM).

### Unit — `useScenes`, `useDocumentStats`
- Scenes extracted with 1-based indices; heading text; auto-update on
  `update` event (simulate via `editor.commands.insertContent`).
- Stats: debounce (fake timers), words correct on mixed document, minutes =
  round(words/200, 1).

### Integration (jsdom, full editor)
- Type-through scenario: create empty doc → type scene heading with
  autocomplete accept → Enter → action → Tab → character → type 2 chars →
  autocomplete offers → Enter accept → Enter → dialogue. Assert final doc
  JSON node types.
- Focus-mode store toggling renders class on `.app-shell`.
- Find bar open/close cycles restore editor focus.

### Keyboard-first manual checklist (exit gate)
Documented in `docs/` or the PR: write a 3-scene screenplay, insert
parenthetical, transition, convert 5 blocks via Alt+n, find/replace a
character name, jump via scene navigator, enter/exit focus mode — mouse
never required.

---

## Performance Considerations

- `extractCharacters`/`extractLocations` run on every transaction while in a
  trigger node. For a 120-page doc (~2 000 blocks) this is a single
  `doc.forEach` — < 1 ms. Guard with the "skip when not in trigger node"
  check.
- `scanMatches` runs on query change and doc change while find bar is open —
  same cost class.
- Scene navigator recompute on `update` — one `doc.forEach`; acceptable.
- Stats recompute debounced 500 ms; `serializeToScreenplay` + `wordCount` on
  ~400 KB JSON ≈ few ms.
- All of the above run on the main thread; if profiling (future) shows jank
  on 120-page docs, move scans to a debounced idle callback — noted, not
  built now.

## Security Considerations

- Find/replace queries are matched with `String.indexOf`, never compiled into
  RegExp (no ReDoS from user input).
- Autocomplete insertText is plain text inserted via `tr.insertText` — no
  HTML, no marks, no script surface.
- No new Tauri IPC commands in this milestone; no new filesystem access.
- All new keyboard handlers `preventDefault` only for the specific keys they
  consume; OS shortcuts (Cmd+Q, Cmd+W) untouched.

## Dependencies

| Package | Purpose | Note |
|---|---|---|
| `@tiptap/extension-hard-break` | Shift+Enter soft breaks | **NEW** — pin `^3.0.0` to match siblings |

No new Rust dependencies. No new React dependencies (Lucide already
available per docs; if absent, use existing text glyphs and file an issue).

## Correctness Properties

### Property 1: Tab focus containment

∀ keystroke sequences in the editor, `document.activeElement` remains within
the editor DOM after any Tab/Shift-Tab unless the user clicks outside.

### Property 2: Autocomplete non-interference

When the autocomplete popup is inactive, Enter/Tab behave exactly per the
element transition tables (the plugin returns false and the keymap runs).

### Property 3: Conversion content preservation

∀ conversions via `convertBlockTo`, the block's text content is unchanged
(only node type/attrs change), except attrs legitimately reset (`sceneId`
on heading round-trips).

### Property 4: Match consistency

∀ docs and queries, `decorations.count === scanMatches(doc, query).length`.

### Property 5: Replace-all reversibility

Undo after `replaceAllMatches` restores the exact pre-replacement document.

### Property 6: Scene identity stability

A scene's `sceneId` never changes as a result of edits to its text,
navigation, or panel interaction.

### Property 7: Stats monotonicity

`useDocumentStats` never reports a word count derived from a document state
older than the last debounced update.
