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
    transition: {
      setTransition: () => ReturnType
    }
  }
}

export const TransitionExtension = Node.create({
  name: 'transition',
  group: 'block',
  content: 'inline*',

  parseHTML() {
    return [{ tag: 'div[data-type="transition"]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'transition',
        class: 'screenplay-transition',
      }),
      0,
    ]
  },

  addCommands() {
    return {
      setTransition:
        () =>
        ({ commands }) =>
          commands.setNode(this.name),
    }
  },

  addKeyboardShortcuts() {
    return {
      Enter: ({ editor }) => {
        if (!editor.isActive('transition')) return false
        return editor.chain().splitBlock().setNode('action').run()
      },
      Tab: ({ editor }) => {
        if (editor.isActive('transition')) {
          return editor.chain().setNode('scene_heading').run()
        }
        return false
      },
    }
  },
})
