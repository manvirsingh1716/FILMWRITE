import type { Editor } from '@tiptap/core'

let activeEditor: Editor | null = null

export function registerActiveEditor(editor: Editor | null): void {
  activeEditor = editor
}

export function getActiveEditor(): Editor | null {
  return activeEditor
}
