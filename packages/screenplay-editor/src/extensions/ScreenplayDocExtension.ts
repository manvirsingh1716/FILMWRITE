import { Node, mergeAttributes } from '@tiptap/core'

/**
 * The root document node for screenplay documents.
 * Replaces Tiptap's built-in `document`/`doc` node.
 */
export const ScreenplayDocExtension = Node.create({
  name: 'doc',
  topNode: true,
  content: 'block+',

  parseHTML() {
    return [{ tag: 'div[data-type="screenplay"]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'screenplay' }), 0]
  },
})
