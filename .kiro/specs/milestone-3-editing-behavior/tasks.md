# Implementation Plan: Milestone 3 — Professional Screenplay Editing Behavior

## Overview

This milestone turns the working M2 editor into a professional keyboard-first
writing environment. The implementation proceeds bottom-up: first the pure
keyboard rule tables and document-scanning modules in
`packages/screenplay-editor` (fully unit-testable without React), then the
ProseMirror plugins (autocomplete, conversion, find/replace), then the React
UI layer (popup, menus, bars, panels, store), and finally integration wiring
plus an end-to-end test. All editor-instance access in React goes through the
imperative `new Editor` instance exposed via `EditorContext` /
`editorRegistry` — never `useEditor` from `@tiptap/react` (known Tiptap 3 bug
in this environment).

## Tasks

- [x] 1. Keyboard rule tables and transition helpers
  - [x] 1.1 Create `packages/screenplay-editor/src/keyboard/elementTransitions.ts`
    - Define `ScreenplayElement` type, the rule tables `ENTER_NEXT`, `TAB_NEXT`, `SHIFT_TAB_NEXT`, `BACKSPACE_MERGE` exactly per design Part 1
    - Implement pure helpers: `currentElement`, `blockIsEmpty`, `caretAtBlockEnd`, `caretAtBlockStart`, `isFirstBlock`, `previousBlockType`
    - Implement `handleEnter`, `handleTab`, `handleShiftTab`, `handleBackspace` per the design's formal algorithms (empty-block exit, mid-block split, merge rules, only-block guard, range-selection delete first)
    - Export all from `packages/screenplay-editor/src/index.ts`
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.6, 1.7, 1.8, 1.11, 9.4_
  - [x] 1.2 Add `@tiptap/extension-hard-break` dependency (pin `^3.0.0`)
    - Add to `packages/screenplay-editor/package.json` dependencies
    - Run install to update lockfile
    - _Requirements: 1.9_

- [ ] 2. Rewrite the eight element extensions to delegate keyboard handling
  - [ ] 2.1 Replace each extension's `addKeyboardShortcuts` body with delegation to `elementTransitions`
    - Enter → `handleEnter`, Tab → `handleTab(editor, false)`, Shift+Tab → `handleTab(editor, true)`
    - Backspace intercepts only when `parentOffset === 0`, then `handleBackspace`
    - Do NOT handle Shift+Enter (HardBreak owns it)
    - Add `level` attribute (default 1) to `SectionHeadingExtension`
    - Keep node schemas/attributes otherwise unchanged
    - _Requirements: 1.1–1.4, 1.6–1.8, 1.11, 9.4_
  - [ ] 2.2 Wire HardBreak and Tab focus containment into the editor setup
    - In `ScreenplayEditor.tsx` add `HardBreak.configure({ keepMarks: false })` to EXTENSIONS (after History, before element extensions)
    - Add a document-level extension registering `Tab`/`Shift-Tab` handlers that delegate to `handleTab` and always return `true` so focus never escapes
    - _Requirements: 1.5, 1.9_
  - [ ]* 2.3 Write unit tests for element transitions
    - Vitest + jsdom headless `new Editor`: per element type × {empty, non-empty} × {start, middle, end} assert Enter/Tab/Shift+Tab/Backspace outcomes per tables
    - Shift+Enter inserts hardBreak, type unchanged, all 8 types
    - Transition + Enter yields scene_heading with valid UUID `id`/`sceneId`
    - _Requirements: 1.1–1.11_
  - [ ]* 2.4 Write property test for Tab focus containment
    - **Property 1: Tab focus containment**
    - **Validates: Requirements 1.5, 1.4**
    - Generate random element-type sequences; for each Tab/Shift+Tab press assert `document.activeElement` stays within editor DOM

- [ ] 3. Checkpoint - Keyboard behavior suite
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 4. Document scanning module (characters, locations, headings)
  - [ ] 4.1 Create `packages/screenplay-editor/src/docScan.ts`
    - `CharacterEntry` interface, `EXT_SUFFIX_RE`, `extractCharacters(doc)` with dedupe/uppercase-normalized keys and counts
    - `SceneHeadingParts` interface, `HEADING_RE`, `parseSceneHeading(text)` tolerant parser
    - `extractLocations(doc)` returning `{ display, key, count }` entries, most frequent first, canonical display form
    - Export from package index
    - _Requirements: 2.5, 3.4, 3.5_
  - [ ]* 4.2 Write unit tests for docScan
    - Dedupe/case-insensitivity/extension stripping ("MARA (V.O.)" + "mara" → MARA count 2)
    - `parseSceneHeading`: full heading, no time, no prefix, garbage tolerant
    - `extractLocations` frequency ordering and display form
    - _Requirements: 2.5, 3.5_

- [ ] 5. Suggestion computation (characters + scene headings)
  - [ ] 5.1 Create `packages/screenplay-editor/src/autocomplete/suggest.ts`
    - `SuggestionItem`/`SuggestionKind` types, `CHARACTER_EXTENSIONS`, `TIME_OF_DAY` constants
    - `characterSuggestions(query, characters)`: prefix match, count-desc then alphabetical, self-exclusion, extension variants for top 3, cap 8, empty on blank query
    - `sceneHeadingSuggestions(query, locations)` per the three-phase table (prefix offer / location offer / time-of-day offer)
    - `computeAutocompleteState(editor, tr)`: character and scene_heading triggers, coords via `coordsAtPos` wrapped in try/catch, empty state otherwise
    - Export from package index
    - _Requirements: 2.1–2.3, 2.6, 2.8, 3.1–3.3_
  - [ ]* 5.2 Write unit tests for suggestion functions
    - Prefix match, sort, self-exclusion, cap, extension variants
    - Scene heading phases: empty node, prefix typed, location complete
    - _Requirements: 2.1–2.3, 3.1–3.3_

- [ ] 6. Autocomplete ProseMirror plugin
  - [ ] 6.1 Create `packages/screenplay-editor/src/autocomplete/AutocompleteExtension.ts`
    - `AutocompleteState` interface + `autocompleteKey` PluginKey
    - Plugin: state recompute on selection/doc change; `handleKeyDown` intercepts Arrow/Up/Down/Enter/Tab/Escape only when active, returns false otherwise
    - `acceptItem` replaces whole block text via `tr.insertText`, sets caret at end, no characterId/DB writes
    - `dismiss` and blur-wiring (`view.dom` blur listener clears state)
    - `onStateChange` option callback invoked from plugin view update
    - _Requirements: 2.4, 2.5, 2.6, 2.8_
  - [ ]* 6.2 Write property test for autocomplete non-interference
    - **Property 2: Autocomplete non-interference**
    - **Validates: Requirements 2.6, 1.1, 1.4**
    - For generated docs with no matching cues, Enter/Tab must follow element tables exactly (plugin returns false)

- [ ] 7. Editor access layer for React
  - [ ] 7.1 Create `apps/desktop/src/features/screenplay/EditorContext.tsx` and `editorRegistry.ts`
    - `EditorContext` + `useEditorInstance()` hook
    - Module-level registry: `registerActiveEditor(editor)` / `getActiveEditor()`
    - _Requirements: 9.2_
  - [ ] 7.2 Wire registry and context into `ScreenplayEditor.tsx`
    - Call `registerActiveEditor(editor)` on setup, `registerActiveEditor(null)` on cleanup
    - Wrap render output in `<EditorContext.Provider value={editor}>`
    - Keep imperative `new Editor` + `forceUpdate` pattern (no `useEditor`)
    - _Requirements: 9.2_

- [ ] 8. Element conversion extension
  - [ ] 8.1 Create `packages/screenplay-editor/src/conversion/ElementConversionExtension.ts`
    - `CONVERSION_SHORTCUTS` map (Alt+1..8 plus Mod+1..8), `convertBlockTo` command via `setNode` preserving inline content, declare-module Commands typing
    - Verify attribute defaults on conversion: scene_heading `id`/`sceneId` UUIDs, section_heading `level` 1; document the sceneId round-trip loss in code comments
    - Export from package index
    - _Requirements: 4.1, 4.2_
  - [ ]* 8.2 Write property test for conversion content preservation
    - **Property 3: Conversion content preservation**
    - **Validates: Requirements 4.2**
    - For generated text contents and all 8×8 conversion pairs, block text unchanged after `convertBlockTo`

- [ ] 9. Autocomplete React popup
  - [ ] 9.1 Create `apps/desktop/src/features/screenplay/AutocompletePopup.tsx` and styles
    - Read plugin state via `editor.on('transaction')` + `autocompleteKey.getState`; render `<ul role="listbox">` with selected `<li role="option">`
    - Position `fixed` under caret from `state.coords`; display-only (no key handlers)
    - `.autocomplete-popup` CSS in `globals.css` (both themes)
    - Render inside `ScreenplayEditor`'s context tree
    - _Requirements: 2.7, 2.8_
  - [ ] 9.2 Register new extensions in `ScreenplayEditor.tsx`
    - Add `AutocompleteExtension`, `ElementConversionExtension` to EXTENSIONS per the design's complete list
    - _Requirements: 2.4, 4.1, 9.2_

- [ ] 10. Checkpoint - Autocomplete and conversion
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 11. Find and replace plugin
  - [ ] 11.1 Create `packages/screenplay-editor/src/findReplace/FindReplaceExtension.ts`
    - `FindReplaceState`, `MatchRange`, `findReplaceKey`; `scanMatches` (literal indexOf, non-overlapping, per text node, case toggle)
    - Plugin state: meta application (`query`, `replacement`, `index`, `caseSensitive`, `open`, `close`), recompute on doc change, clamp activeIndex
    - Decoration prop: `.find-match` / `.find-match-active` inline decorations
    - Commands: `setFindQuery`, `setFindReplacement`, `findNext`, `findPrev` (select + scroll), `replaceCurrentMatch`, `replaceAllMatches` (reverse-order positions, single transaction), `closeFind`
    - Export from package index
    - _Requirements: 5.2, 5.3, 5.4, 5.5, 5.6_
  - [ ]* 11.2 Write property test for match consistency
    - **Property 4: Match consistency**
    - **Validates: Requirements 5.2, 5.3**
    - For generated docs and queries, decoration count equals `scanMatches` count; matches non-overlapping, ascending, within block boundaries
  - [ ]* 11.3 Write property test for replace-all reversibility
    - **Property 5: Replace-all reversibility**
    - **Validates: Requirements 5.5**
    - For generated docs, undo after `replaceAllMatches` restores the exact pre-replacement document
  - [ ]* 11.4 Write unit tests for find/replace commands
    - Multiple matches per node, case sensitivity, empty query, "aa" in "aaa" → 1, replace current/all, empty replacement deletes
    - _Requirements: 5.3, 5.5_

- [ ] 12. Store additions and find/replace UI
  - [ ] 12.1 Extend `projectStore.ts` with focus mode and find/replace state
    - `focusMode`, `toggleFocusMode()`, `findReplace: { visible, mode }`, `setFindReplace(next)`
    - _Requirements: 8.1, 8.4, 9.3, 5.1_
  - [ ] 12.2 Create `apps/desktop/src/features/screenplay/FindReplaceBar.tsx`
    - Find vs find+replace modes; input onChange → `setFindQuery` (debounce 100 ms); Enter/Shift+Enter → next/prev; Escape → close + refocus editor
    - Match counter `N / M` from plugin state (transaction listener), `aria-live="polite"`, `role="search"`
    - Replace / Replace All buttons → plugin commands
    - `Ctrl/Cmd+F` / `Ctrl/Cmd+H` global capture listeners and Escape close in `WorkspaceShell.tsx`
    - `.find-match` / `.find-match-active` CSS (outline + bold, both themes)
    - _Requirements: 5.1, 5.2, 5.4, 5.5_

- [ ] 13. Element conversion menu in the topbar
  - [ ] 13.1 Create `apps/desktop/src/features/screenplay/ElementMenu.tsx` and wire into `WorkspaceTopBar.tsx`
    - Dropdown button labeled with current element type (via 300 ms-throttled `editor.on('transaction')` mirror or store field)
    - 8 items with labels + Alt+n/Mod+n shortcut hints; invoke `getActiveEditor()?.chain().focus().convertBlockTo(t).run()`
    - Keyboard accessible: native button, `aria-haspopup="menu"`, arrow navigation, Escape closes and refocuses editor
    - _Requirements: 4.3, 4.4_

- [ ] 14. Sidebar refactor and scene navigator
  - [ ] 14.1 Extract `SidebarPanel.tsx` from `DocumentListPanel.tsx`
    - Tabbed `<aside>` shell (Screenplays | Scenes (N)), 240px width, tab state local, default 'documents'; DocumentListPanel becomes tab content with no CRUD behavior changes
    - _Requirements: 6.5_
  - [ ] 14.2 Create `apps/desktop/src/features/screenplay/useScenes.ts`
    - `SceneEntry` extraction from `doc.forEach` with offsets, 1-based indices, `editor.on('update')` recompute, fallback `crypto.randomUUID()` for missing sceneId
    - Jump: `chain().focus().setTextSelection(nodePos + 1).scrollIntoView().run()`
    - _Requirements: 6.1, 6.2_
  - [ ] 14.3 Create `apps/desktop/src/features/workspace/SceneNavigatorPanel.tsx`
    - Rows as `<button>`s with scene number + truncated heading; click/activate → jump; active scene highlighted via caret-position scan on transaction; "(untitled scene)" and empty-state text
    - Editor from `getActiveEditor()` with force-update on transaction
    - _Requirements: 6.1–6.4_
  - [ ]* 14.4 Write property test for scene identity stability
    - **Property 6: Scene identity stability**
    - **Validates: Requirements 6.3**
    - For generated edits (text changes, navigation, panel interaction), scene `sceneId`s are unchanged
  - [ ]* 14.5 Write unit tests for useScenes
    - Extraction with indices, heading text, auto-update on `editor.commands.insertContent`
    - _Requirements: 6.1_

- [ ] 15. Word count and estimated runtime
  - [ ] 15.1 Create `apps/desktop/src/features/screenplay/useDocumentStats.ts` and `StatsBadge` in `WorkspaceTopBar.tsx`
    - Debounced 500 ms recompute: `serializeToScreenplay(editor.getJSON())` + `wordCount`, minutes = round(words/200, 1)
    - Badge `{words} words · ≈{min} min` with provisional-estimate tooltip
    - _Requirements: 7.1, 7.2_
  - [ ]* 15.2 Write property test for stats monotonicity
    - **Property 7: Stats monotonicity**
    - **Validates: Requirements 7.1**
    - Word count never derives from a document state older than the last debounced update (fake timers, sequential edits)
  - [ ]* 15.3 Write unit tests for useDocumentStats
    - Debounce timing, mixed-document word count, minutes rounding
    - _Requirements: 7.1_

- [ ] 16. Focus mode
  - [ ] 16.1 Implement focus mode layout, shortcut, and styles
    - `Ctrl/Cmd+Shift+F` capture listener + topbar toggle (Lucide maximize/minimize icon, aria-label) in `WorkspaceShell.tsx`/`WorkspaceTopBar.tsx`
    - `.app-shell.focus-mode .workspace-sidebar { display: none }`, collapsed 32px topbar strip (project name, exit button, stats, save indicator), centered full-height editor page — CSS in `globals.css`
    - Escape exits only when find bar closed and autocomplete inactive (check `findReplace.visible` + plugin state)
    - Session-scoped only (no persistence)
    - _Requirements: 8.1–8.4_

- [ ] 17. Integration and end-to-end verification
  - [ ] 17.1 Write the keyboard-first integration test
    - jsdom full editor: empty doc → type scene heading with autocomplete accept → Enter → action → Tab → character → 2 chars → popup → Enter accept → Enter → dialogue; assert final doc JSON node types
    - Find bar open/close cycles restore editor focus; focus-mode store toggle applies `.focus-mode` class
    - _Requirements: 10.1, 2.1–2.5, 1.1, 1.4, 5.1, 8.1_
  - [ ] 17.2 Final wiring pass across `WorkspaceShell.tsx` and `ScreenplayEditor.tsx`
    - Verify FindReplaceBar slot above editor `<main>`, sidebar tabs, topbar (ElementMenu, StatsBadge, find button, focus toggle) all consume the registry/context correctly; remove dead code
    - _Requirements: 9.1, 9.2, 5.1, 6.5, 8.1_

- [ ] 18. Final checkpoint - All tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Property tests map 1:1 to the seven Correctness Properties in the design's "Correctness Properties" section
- Never use `useEditor` from `@tiptap/react` (Tiptap 3 bug destroys the editor after 1 ms in this environment); all access via `editorRef` / `EditorContext` / `editorRegistry`
- `packages/screenplay-editor` must not import React, Tauri, or Zustand
- Long-running commands (vitest watch, tauri dev) must not be run as background processes by the agent; use `vitest --run` for single-execution tests

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2"] },
    { "id": 1, "tasks": ["2.1", "4.1"] },
    { "id": 2, "tasks": ["2.2"] },
    { "id": 3, "tasks": ["2.3", "2.4", "4.2", "5.1"] },
    { "id": 4, "tasks": ["5.2", "7.1", "8.1", "11.1"] },
    { "id": 5, "tasks": ["6.1"] },
    { "id": 6, "tasks": ["3"] },
    { "id": 7, "tasks": ["6.2", "7.2", "8.2", "11.2"] },
    { "id": 8, "tasks": ["11.3", "11.4", "9.1"] },
    { "id": 9, "tasks": ["9.2"] },
    { "id": 10, "tasks": ["10"] },
    { "id": 11, "tasks": ["12.1"] },
    { "id": 12, "tasks": ["12.2", "13.1"] },
    { "id": 13, "tasks": ["14.1", "14.2", "15.1"] },
    { "id": 14, "tasks": ["14.3", "14.4", "14.5", "15.2", "15.3"] },
    { "id": 15, "tasks": ["16.1"] },
    { "id": 16, "tasks": ["17.1"] },
    { "id": 17, "tasks": ["17.2"] },
    { "id": 18, "tasks": ["18"] }
  ]
}
```
