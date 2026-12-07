import { Node, mergeAttributes } from '@tiptap/core'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    shot: {
      setShot: () => ReturnType
    }
  }
}

export const ShotExtension = Node.create({
  name: 'shot',
  group: 'block',
  content: 'inline*',

  parseHTML() {
    return [{ tag: 'div[data-type="shot"]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, { 'data-type': 'shot', class: 'screenplay-shot' }),
      0,
    ]
  },

  addCommands() {
    return {
      setShot:
        () =>
        ({ commands }) =>
          commands.setNode(this.name),
    }
  },

  addKeyboardShortcuts() {
    return {
      Enter: ({ editor }) => {
        if (!editor.isActive('shot')) return false
        return editor.chain().splitBlock().setNode('action').run()
      },
    }
  },
})
