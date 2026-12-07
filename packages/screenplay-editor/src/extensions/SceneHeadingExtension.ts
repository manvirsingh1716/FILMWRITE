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
    sceneHeading: {
      setSceneHeading: () => ReturnType
    }
  }
}

export const SceneHeadingExtension = Node.create({
  name: 'scene_heading',
  group: 'block',
  content: 'inline*',

  addAttributes() {
    return {
      id: { default: () => crypto.randomUUID() },
      sceneId: { default: () => crypto.randomUUID() },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-type="scene_heading"]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'scene_heading',
        class: 'screenplay-scene-heading',
      }),
      0,
    ]
  },

  addCommands() {
    return {
      setSceneHeading:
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
