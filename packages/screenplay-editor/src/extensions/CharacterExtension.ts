import { Node, mergeAttributes } from '@tiptap/core'
import type { Editor } from '@tiptap/core'
import {
  handleEnter,
  handleShiftEnter,
  handleTab,
  handleShiftTab,
  handleBackspace,
} from '../keyboard/elementTransitions.js'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    character: {
      setCharacter: () => ReturnType
    }
  }
}

export const CharacterExtension = Node.create({
  name: 'character',
  group: 'block',
  content: 'inline*',

  addAttributes() {
    return {
      characterId: { default: null },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-type="character"]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, { 'data-type': 'character', class: 'screenplay-character' }),
      0,
    ]
  },

  addCommands() {
    return {
      setCharacter:
        () =>
        ({ commands }) =>
          commands.setNode(this.name),
    }
  },

  addKeyboardShortcuts() {
    return {
      Enter: ({ editor }: { editor: Editor }) => handleEnter(editor),
      'Shift-Enter': ({ editor }: { editor: Editor }) => handleShiftEnter(editor),
      Tab: ({ editor }: { editor: Editor }) => handleTab(editor),
      'Shift-Tab': ({ editor }: { editor: Editor }) => handleShiftTab(editor),
      Backspace: ({ editor }: { editor: Editor }) => handleBackspace(editor),
    }
  },
})
