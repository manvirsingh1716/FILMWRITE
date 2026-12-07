import { useEffect, useState } from 'react'
import type { Editor } from '@tiptap/core'
import { extractScenes, type SceneInfo } from '@framewright/screenplay-editor'

/**
 * Live scene list from the editor. Re-extracts on every transaction
 * (debounced via React state batching — cheap for typical doc sizes).
 */
export function useScenes(editor: Editor | null): SceneInfo[] {
  const [scenes, setScenes] = useState<SceneInfo[]>([])

  useEffect(() => {
    if (editor == null) {
      setScenes([])
      return
    }
    const refresh = () => {
      setScenes(extractScenes(editor.state.doc))
    }
    refresh()
    editor.on('transaction', refresh)
    return () => {
      editor.off('transaction', refresh)
    }
  }, [editor])

  return scenes
}
