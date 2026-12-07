# Requirements Document

## Introduction

Milestone 3 — Professional Screenplay Editing Behavior — polishes those transitions to the full rules, adds soft breaks, safe merging, character
autocomplete, scene heading assistance, element conversion shortcuts, find/replace,
a scene navigator, live word count / estimated runtime, and focus mode. The exit gate
is a keyboard-first representative writing workflow. Out of scope (M4+): pagination,
page count, PDF export, Fountain import/export, project-wide search, character
navigator panel, customizable shortcuts.

## Glossary

- **Element type**: one of the eight screenplay block types (scene_heading, action, character, dialogue, parenthetical, transition, shot, section_heading).
- **Cue**: a character block's text naming the speaker.
- **Extension suffix**: `(V.O.)`, `(O.S.)`, `(O.C.)`, `(CONT'D)` after a character name.
- **Soft break**: a hard break node inserted by Shift+Enter within a block.
- **Focus mode**: distraction-free layout hiding sidebar and collapsing the topbar.

## Requirements

### 1. Keyboard Behavior Refinement

- **1.1** Enter at the end of a non-empty block creates a new block whose type follows `ENTER_NEXT` (scene_heading→action, action→action, character→dialogue, dialogue→character, parenthetical→dialogue, transition→scene_heading, shot→action, section_heading→action).
- **1.2** Enter on an empty block converts that block to an empty `action` block instead of inserting a new block.
- **1.3** Enter mid-block splits the block, preserving the element type on both halves (notably dialogue stays dialogue).
- **1.4** Tab converts the current block per `TAB_NEXT` (action→character, character→parenthetical, dialogue→action, parenthetical→dialogue); Shift+Tab per `SHIFT_TAB_NEXT` (character→action, parenthetical→character); null targets consume the key as a no-op.
- **1.5** Tab and Shift+Tab never move focus out of the editor while it is focused.
- **1.6** Backspace at the start of a non-empty block: if the previous block type is listed in `BACKSPACE_MERGE` for the current type, the blocks merge into one node of the previous type; otherwise the current block converts to `action` (text preserved).
- **1.7** Backspace on an empty block deletes it and moves the caret to the end of the previous block; if it is the document's only block, it converts to `action` instead of deleting.
- **1.8** Backspace at the start of the first block falls through to default behavior (no merge).
- **1.9** Shift+Enter inserts a soft line break (hard break) within the current block for all eight element types, without changing the block's type.
- **1.10** Enter after a `transition` block inserts a `scene_heading` whose `id`/`sceneId` attributes are auto-generated valid UUIDs.
- **1.11** Range selection + Enter deletes the selection first, then applies caret logic.

### 2. Character Autocomplete

- **2.1** Typing in a `character` block shows a popup of suggestions derived from character cues already present in the document, prefix-matched case-insensitively, sorted by occurrence count then alphabetically, capped at 8 items.
- **2.2** Suggestions exclude the cue currently being typed (no self-suggestion).
- **2.3** The top 3 base-name matches also offer extension variants (`(V.O.)`, `(O.S.)`, `(CONT'D)`).
- **2.4** While the popup is active, ArrowUp/ArrowDown cycle the highlighted item, Enter/Tab accept it, and Escape dismisses it; these keys do not trigger element transition rules.
- **2.5** Accepting a suggestion replaces the entire character block text with the item's insert text; no `characterId` or DB entry is written; canonical identity is the normalized (uppercased, whitespace-collapsed) base name with extension suffixes stripped.
- **2.6** When no suggestion matches, no popup renders and Enter/Tab behave per the element transition rules.
- **2.7** The popup renders positioned under the caret and is display-only (keyboard handling lives in the ProseMirror plugin), with ARIA listbox/option semantics.
- **2.8** Editor blur dismisses the popup. Coordinate computation failures hide the popup and never block typing.
- **2.9** A new name typed without accepting a suggestion remains exactly as typed.

### 3. Scene Heading Assistance

- **3.1** In an empty or prefix-less `scene_heading`, suggestions offer the prefixes `INT.`, `EXT.`, `INT./EXT.`.
- **3.2** Once a prefix is typed, previously used locations that prefix-match are offered as complete headings; a new/unknown location yields no location items but offers time-of-day templates.
- **3.3** Once prefix and location are present, time-of-day completions (`DAY`, `NIGHT`, `DUSK`, `DAWN`, `CONTINUOUS`, `LATER`) are offered as full headings, filtered by any typed time.
- **3.4** Heading suggestions never rewrite the writer's text except on explicit Enter/Tab acceptance; parsing is tolerant of unusual headings.
- **3.5** Location extraction aggregates by normalized key, most frequent first, and keeps a canonical display form.

### 4. Element Conversion Shortcuts and Menu

- **4.1** `Alt+1..8` (and `Mod+1..8` as fallback) convert the current block to the eight element types respectively.
- **4.2** Conversion via `convertBlockTo` preserves the block's inline text content; only node type and attributes change (attribute defaults are supplied for `scene_heading` `id`/`sceneId` and `section_heading` `level`).
- **4.3** A topbar dropdown menu labeled with the current element type lists all eight element types with their shortcuts and triggers the same conversion; it is keyboard accessible (button + ARIA menu semantics, arrow keys, Escape) and restores focus to the editor.
- **4.4** The menu's current-element label updates as the caret moves between block types (throttled).

### 5. Find and Replace

- **5.1** Ctrl/Cmd+F opens a find bar in find mode; Ctrl/Cmd+H opens it in find+replace mode; Escape closes it and returns focus to the editor.
- **5.2** As the query is typed (debounced), all matches in the document are highlighted with inline decorations; the active match is visually distinct by outline/bold, not color alone, in both themes.
- **5.3** Matching is literal (never RegExp from user input), case-insensitive by default, non-overlapping, and never crosses block boundaries; an empty query yields zero matches.
- **5.4** Enter/Shift+Enter in the find input cycles the active match forward/backward, selecting and scrolling to it; a `N / M` counter is announced politely.
- **5.5** Replace substitutes the active match; Replace All substitutes every match; an empty replacement deletes matches; both are single undo steps that restore the exact prior document.
- **5.6** Match state (decorations, count) recomputes on any document change while the query is set, and the active index is clamped to the new match list.

### 6. Scene Navigator

- **6.1** A sidebar tab lists every `scene_heading` in the document with 1-based scene numbers and heading text, updating as the document changes.
- **6.2** Clicking (or keyboard-activating) a scene row moves the caret into that heading and scrolls it into view; the row is highlighted while its scene contains the caret (active scene tracking).
- **6.3** A scene's `sceneId` is stable across edits to its text, navigation, and panel interaction.
- **6.4** Empty heading text renders as "(untitled scene)"; the list shows an empty state when no scenes exist.
- **6.5** The existing documents list becomes one tab of a two-tab sidebar (Screenplays | Scenes) with no behavior changes to document CRUD.

### 7. Word Count and Estimated Runtime

- **7.1** A topbar badge shows the document word count and an estimated runtime (words / 200, 1-decimal minutes), recomputed debounced (500 ms) after edits, derived from the current document state only.
- **7.2** The badge indicates the estimate is provisional until pagination (Milestone 4).

### 8. Focus Mode

- **8.1** A topbar toggle and Ctrl/Cmd+Shift+F enter/exit focus mode.
- **8.2** In focus mode the sidebar is hidden, the topbar collapses to a strip (project name, exit button, stats, save indicator), and the editor page is centered at full height.
- **8.3** Escape exits focus mode only when no transient UI (find bar, autocomplete popup) is open; those handle their own Escape first.
- **8.4** Focus mode is session-scoped (not persisted across restarts); toggling it while the find bar is visible keeps the find bar visible.

### 9. Architecture Constraints

- **9.1** `packages/screenplay-editor` must not import React, Tauri, or Zustand; all React components live in `apps/desktop/src`.
- **9.2** The editor instance is created imperatively (`new Editor`, no `useEditor` from `@tiptap/react` — known Tiptap 3 bug) and exposed to React via `EditorContext` and a module-level editor registry.
- **9.3** `projectStore` holds only serializable UI state (booleans, enums, strings), never the editor instance.
- **9.4** Rule tables (`ENTER_NEXT`, `TAB_NEXT`, `SHIFT_TAB_NEXT`, `BACKSPACE_MERGE`) live in one pure module, `keyboard/elementTransitions.ts`, and the eight extensions delegate keyboard handling to it.

### 10. Exit Gate

- **10.1** A representative 3-scene writing workflow (scene headings, action, dialogue, parenthetical, transition, conversions, find/replace, scene jumps, focus mode) can be completed keyboard-first without manual formatting.
