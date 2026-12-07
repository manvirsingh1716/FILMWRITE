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
    sectionHeading: {
      setSectionHeading: (attrs?: { level?: number }) => ReturnType
    }
  }
}

export const SectionHeadingExtension = Node.create({
  name: 'section_heading',
  group: 'block',
  content: 'inline*',

  addAttributes() {
    return {
      level: { default: 1 },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-type="section_heading"]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'section_heading',
        class: 'screenplay-section-heading',
      }),
      0,
    ]
  },

  addCommands() {
    return {
      setSectionHeading:
        (attrs) =>
        ({ commands }) =>
          commands.setNode(this.name, attrs),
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
