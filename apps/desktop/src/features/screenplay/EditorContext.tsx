import { createContext, useContext } from 'react'
import type { Editor } from '@tiptap/core'

export const EditorInstanceContext = createContext<Editor | null>(null)

export function useEditorInstance(): Editor | null {
  return useContext(EditorInstanceContext)
}
