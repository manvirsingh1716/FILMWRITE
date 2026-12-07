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
    parenthetical: {
      setParenthetical: () => ReturnType
    }
  }
}

export const ParentheticalExtension = Node.create({
  name: 'parenthetical',
  group: 'block',
  content: 'inline*',

  parseHTML() {
    return [{ tag: 'div[data-type="parenthetical"]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'parenthetical',
        class: 'screenplay-parenthetical',
      }),
      0,
    ]
  },

  addCommands() {
    return {
      setParenthetical:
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
