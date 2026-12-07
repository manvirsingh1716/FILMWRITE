# 05 — Screenplay Editing Behavior

## 1. Purpose

Define predictable, keyboard-first screenplay editing. The behavior should feel familiar to writers and be configurable where conventions differ.

## 2. Element semantics and default behavior

| Element | Purpose | Default visual behavior |
|---|---|---|
| Scene heading | INT./EXT. scene heading | Uppercase, full screenplay heading alignment |
| Action | Visual/action description | Left aligned, full action width |
| Character | Speaker cue | Uppercase, centered/indented |
| Dialogue | Spoken text | Narrower block, centered within screenplay dialogue margins |
| Parenthetical | Performance direction | Narrower and further indented than dialogue |
| Transition | CUT TO:, FADE OUT. etc. | Uppercase, right aligned |
| Shot | Camera/shot heading | Uppercase or configured convention, distinct from action |
| Section heading | Act/sequence marker | Distinct outline element; configurable print behavior |

Formatting is defined numerically in `06_FORMATTING_PAGINATION_EXPORT.md`, not by visual guesswork.

## 3. Default Enter/Tab behavior

Provide a conventional default flow, with settings to change it later.

Suggested defaults:

| Current element | Enter | Tab |
|---|---|---|
| Scene heading | New action | Cycle/convert to next valid element |
| Action | New action | Convert current/new block to character cue |
| Character | Dialogue | Parenthetical or next element according to shortcut map |
| Dialogue | New character cue | Convert/new action according to shortcut map |
| Parenthetical | Dialogue | Cycle to dialogue/action |
| Transition | New scene heading or action according to context | Cycle |
| Shot | New action | Cycle |

Important: Do not blindly implement a simplistic rule that every Enter after dialogue creates a character cue. Writers need a reliable way to continue dialogue, end a speech, or create action.

Required behavior:
- Enter at end of a block follows the configured transition.
- Shift+Enter inserts a line break within the same element where appropriate.
- Enter in the middle of a block splits the block while preserving element type unless the transition rules explicitly apply.
- Empty blocks have a predictable exit behavior.
- Backspace at the start of a block merges or converts only according to explicit, tested rules.
- Tab/Shift+Tab must not unexpectedly move focus out of the editor during ordinary element navigation.
- Provide an element-type menu/shortcut as a fallback for every element.

## 4. Keyboard shortcut baseline

Use familiar conventions and document the complete map in the application.

Suggested baseline:
- Ctrl/Cmd+Z: undo.
- Ctrl/Cmd+Shift+Z: redo.
- Ctrl/Cmd+F: find.
- Ctrl/Cmd+H: replace.
- Ctrl/Cmd+S: request save/flush pending save.
- Ctrl/Cmd+Plus / Minus: editor zoom, if not conflicting with OS conventions.
- Escape: close transient menu/dialog or exit focus mode according to context.
- Tab/Shift+Tab: screenplay element navigation while editor owns focus.
- Dedicated shortcuts for element conversion, with discoverable menu labels.

Do not intercept standard operating-system shortcuts unnecessarily. Support platform-specific modifier keys.

## 5. Autocomplete

Character autocomplete:
- Suggest characters already present in the current document.
- Match case-insensitively.
- Preserve canonical character identity where a selection is made.
- Allow new character names without forcing a database entry.
- Avoid accepting a suggestion merely because the user typed a partial match.
- Support aliases and extensions (e.g. V.O., O.S.) without creating duplicate character identities.

Scene heading assistance:
- Suggest previously used locations and time-of-day values.
- Do not rewrite user-entered heading text without explicit action.
- Keep parsing tolerant of unusual but valid headings.

## 6. Editing correctness

Must test:
- Typing at beginning, middle and end of each element.
- Enter and Shift+Enter.
- Tab and Shift+Tab.
- Backspace/Delete across element boundaries.
- Multi-block paste.
- Plain-text paste.
- Undo/redo after conversions.
- Selection spanning different element types.
- Replacing text across blocks.
- IME/composition input and Unicode.
- Very long paragraphs.
- Drag/drop or reorder if outline view is implemented.

## 7. Focus and accessibility

- Editor keyboard focus is visually apparent but not distracting.
- Autocomplete is keyboard accessible.
- Menus expose accessible names and focus management.
- Screen reader announcements for save status and relevant editor state.
- Shortcuts must have menu equivalents.
- Do not make color the only way to distinguish element types.
