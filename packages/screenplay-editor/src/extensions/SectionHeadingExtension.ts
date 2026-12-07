import { Node, mergeAttributes } from '@tiptap/core'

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
      Enter: ({ editor }) => {
        if (!editor.isActive('section_heading')) return false
        return editor.chain().splitBlock().setNode('action').run()
      },
    }
  },
})
