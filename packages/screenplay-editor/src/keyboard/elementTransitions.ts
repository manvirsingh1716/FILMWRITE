import type { Editor } from '@tiptap/core'
import '@tiptap/extension-hard-break'

/**
 * Pure keyboard rule tables and transition helpers for screenplay elements.
 *
 * All Enter/Tab/Shift+Tab/Backspace behavior lives here (Requirement 9.4);
 * the eight element extensions delegate to this module. No React, Tauri,
 * or Zustand imports allowed in this package.
 */

export type ScreenplayElement =
  | 'scene_heading'
  | 'action'
  | 'character'
  | 'dialogue'
  | 'parenthetical'
  | 'transition'
  | 'shot'
  | 'section_heading'

const ELEMENT_NAMES: readonly ScreenplayElement[] = [
  'scene_heading',
  'action',
  'character',
  'dialogue',
  'parenthetical',
  'transition',
  'shot',
  'section_heading',
]

function isScreenplayElement(name: string): name is ScreenplayElement {
  return (ELEMENT_NAMES as readonly string[]).includes(name)
}

/**
 * Node created when Enter is pressed at the END of a non-empty block.
 * (Requirement 1.1)
 */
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

/**
 * Tab conversion target (null = no-op; the key is consumed so focus never
 * leaves the editor). (Requirement 1.4)
 */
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

/**
 * Shift+Tab conversion target (null = no-op, key consumed).
 * (Requirement 1.4)
 */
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

/**
 * Merging rules for Backspace at the start of a NON-EMPTY block:
 * key = current element type, value = previous block types that may merge.
 * Merging joins the two blocks into one node of the PREVIOUS type.
 * (Requirement 1.6)
 */
export const BACKSPACE_MERGE: Partial<Record<ScreenplayElement, ScreenplayElement[]>> = {
  action: ['action'],
  dialogue: ['character'],
  parenthetical: ['dialogue'],
  character: [], // never merges
  scene_heading: [], // never merges
  transition: [],
  shot: [],
  section_heading: [],
}

/**
 * Backspace on an empty block converts it to action when deletion is not
 * possible; Enter on an empty block converts it to a fresh empty action.
 * (Requirements 1.2, 1.7)
 */
export const EMPTY_BLOCK_EXIT: ScreenplayElement = 'action'

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** The screenplay element type of the block containing the caret, if any. */
export function currentElement(editor: Editor): ScreenplayElement | null {
  const name = editor.state.selection.$from.parent.type.name
  if (isScreenplayElement(name)) return name
  return null
}

/** True when the current block contains no content. */
export function blockIsEmpty(editor: Editor): boolean {
  return editor.state.selection.$from.parent.content.size === 0
}

/** Caret is at the very end of the block's content. */
export function caretAtBlockEnd(editor: Editor): boolean {
  const { $from } = editor.state.selection
  return $from.parentOffset === $from.parent.content.size
}

/** Caret is at offset 0 of the block. */
export function caretAtBlockStart(editor: Editor): boolean {
  return editor.state.selection.$from.parentOffset === 0
}

/** True when the caret's block is the first block of the document. */
export function isFirstBlock(editor: Editor): boolean {
  const { $from } = editor.state.selection
  return $from.depth === 1 && $from.index(1) === 0
}

/**
 * The element type of the block immediately before the caret's block,
 * or null when the caret's block is the first block (or the sibling is not
 * a screenplay element).
 */
export function previousBlockType(editor: Editor): ScreenplayElement | null {
  const { $from } = editor.state.selection
  const depth = $from.depth
  if (depth < 1) return null
  const index = $from.index(depth)
  if (index === 0) return null
  const prevNode = $from.node(depth - 1).child(index - 1)
  const name = prevNode.type.name
  return isScreenplayElement(name) ? name : null
}

// ─── Key handlers ────────────────────────────────────────────────────────────

/**
 * Handle Enter for the current element per the rule tables.
 *
 * - Range selection: contents are deleted first, then caret logic applies
 *   (Requirement 1.11).
 * - Empty block: converts the block to an empty `action` block instead of
 *   inserting a new block (Requirement 1.2).
 * - Caret at block end: splits, then sets the NEW block to `ENTER_NEXT`
 *   (Requirement 1.1). When the next type is `scene_heading` (after a
 *   transition), its `id`/`sceneId` attrs are auto-generated UUIDs via the
 *   node's attribute defaults (Requirement 1.10).
 * - Caret mid-block: plain split, the element type is preserved on both
 *   halves (Requirement 1.3).
 *
 * Returns true when fully handled (caller returns true to stop other handlers).
 */
export function handleEnter(editor: Editor): boolean {
  const element = currentElement(editor)
  if (element == null) return false

  // 1.11 — range selection: delete contents, then apply caret logic
  if (!editor.state.selection.empty) {
    editor.chain().focus().deleteSelection().run()
    // Re-read state after deletion
    const after = currentElement(editor)
    if (after == null) return true
  }

  // 1.2 — empty block exit: convert to an empty action, no new block
  if (blockIsEmpty(editor)) {
    return editor.chain().focus().setNode(EMPTY_BLOCK_EXIT).run()
  }

  if (caretAtBlockEnd(editor)) {
    // At end: split, then set the NEW (second) block to the target type
    const next = ENTER_NEXT[element]
    return editor.chain().focus().splitBlock().setNode(next).run()
  }

  // 1.3 — mid-block: plain split; both halves keep the element type
  return editor.chain().focus().splitBlock().run()
}

/**
 * Handle Shift+Enter: insert a hard break within the same element for
 * dialogue and action; no-op otherwise. (Requirement 1.9)
 */
export function handleShiftEnter(editor: Editor): boolean {
  const element = currentElement(editor)
  if (element == null) return false
  if (element === 'dialogue' || element === 'action') {
    return editor.commands.setHardBreak()
  }
  return false
}

/**
 * Handle Tab (element conversion). Never blurs the editor: when no
 * conversion is defined the key is consumed as a no-op (Requirement 1.5).
 * (Requirement 1.4)
 */
export function handleTab(editor: Editor): boolean {
  return convertViaTab(editor, false)
}

/** Handle Shift+Tab (element conversion). Same focus guarantee as Tab. */
export function handleShiftTab(editor: Editor): boolean {
  return convertViaTab(editor, true)
}

function convertViaTab(editor: Editor, shift: boolean): boolean {
  const element = currentElement(editor)
  if (element == null) return false
  const target = shift ? SHIFT_TAB_NEXT[element] : TAB_NEXT[element]
  if (target == null) {
    // No conversion defined — consume the key so focus never escapes
    return true
  }
  return editor.chain().focus().setNode(target).run()
}

/**
 * Handle Backspace (assumes caret at block start; the caller only invokes
 * this when `parentOffset === 0`).
 *
 * - First block: falls through to default behavior (Requirement 1.8).
 * - Empty block: deletes it and moves the caret to the end of the previous
 *   block (Requirement 1.7). The first-block guard above already covers the
 *   "document's only block" case (default no-op) — the document is left with
 *   at least one block.
 * - Non-empty block: merges into the previous block (result takes the
 *   PREVIOUS type) when the pair is listed in `BACKSPACE_MERGE`; otherwise
 *   the current block converts to `action` with text preserved
 *   (Requirement 1.6).
 *
 * Returns true when fully handled.
 */
export function handleBackspace(editor: Editor): boolean {
  const element = currentElement(editor)
  if (element == null) return false
  if (!caretAtBlockStart(editor)) return false

  // 1.8 — first block: default behavior (no merge possible)
  if (isFirstBlock(editor)) return false

  // 1.7 — empty block: delete it, caret to end of previous block
  if (blockIsEmpty(editor)) {
    return editor.chain().focus().joinBackward().run()
  }

  // 1.6 — merge when the previous type is allowed (result: previous type)
  const mergeable = BACKSPACE_MERGE[element] ?? []
  const prev = previousBlockType(editor)
  if (prev != null && mergeable.includes(prev)) {
    return editor.chain().focus().joinBackward().run()
  }

  // 1.6 — non-mergeable pair: convert to action, text preserved
  return editor.chain().focus().setNode(EMPTY_BLOCK_EXIT).run()
}
