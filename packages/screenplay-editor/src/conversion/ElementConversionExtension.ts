import { Extension } from '@tiptap/core'
import type { ChainedCommands } from '@tiptap/core'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    elementConversion: {
      /**
       * Convert the block at the caret to the given element type,
       * preserving the text content.
       */
      convertBlockTo: (element: ScreenplayElementName) => ReturnType
    }
  }
}

export type ScreenplayElementName =
  | 'scene_heading'
  | 'action'
  | 'character'
  | 'dialogue'
  | 'parenthetical'
  | 'transition'
  | 'shot'
  | 'section_heading'

/**
 * Element selected by each number key (1..8), shared by both
 * keyboard-shortcut families.
 */
const ELEMENT_BY_NUMBER: readonly ScreenplayElementName[] = [
  'scene_heading',
  'action',
  'character',
  'dialogue',
  'parenthetical',
  'transition',
  'shot',
  'section_heading',
] as const

export const ElementConversionExtension = Extension.create({
  name: 'elementConversion',

  addCommands() {
    return {
      convertBlockTo:
        (element: ScreenplayElementName) =>
        ({ chain }: { chain: () => ChainedCommands }) =>
          chain().focus().setNode(element).run(),
    }
  },

  addKeyboardShortcuts() {
    const editor = this.editor
    const shortcuts: Record<string, () => boolean> = {}

    // Primary: Alt+1..8 (some Linux window managers also use these).
    // Fallback: Mod-Shift+1..8 (Cmd/Ctrl+Shift+N), unambiguous everywhere.
    ELEMENT_BY_NUMBER.forEach((element, i) => {
      shortcuts[`Alt-${String(i + 1)}`] = () => editor.commands.convertBlockTo(element)
      shortcuts[`Mod-Shift-${String(i + 1)}`] = () => editor.commands.convertBlockTo(element)
    })

    return shortcuts
  },
})
