import { useEffect, useState } from 'react'
import type { Editor } from '@tiptap/core'


export interface DocumentStats {
  words: number
  /** Approximate pages (words / 200). Replaced by real pagination in M4. */
  approxPages: number
  /** Approximate runtime minutes (1 page ≈ 1 minute). */
  approxRuntimeMin: number
}

/**
 * Live word count / page estimate, debounced 500ms.
 */
export function useDocumentStats(editor: Editor | null): DocumentStats {
  const [stats, setStats] = useState<DocumentStats>({ words: 0, approxPages: 1, approxRuntimeMin: 1 })

  useEffect(() => {
    if (editor == null) return
    let timer: ReturnType<typeof setTimeout> | null = null

    const schedule = () => {
      if (timer != null) clearTimeout(timer)
      timer = setTimeout(() => {
        // Compute word count from editor text directly (cheaper than full JSON)
        let text = ''
        editor.state.doc.descendants((node) => {
          if (node.isText && node.text != null) text += node.text + ' '
          return true
        })
        const words = text.trim().split(/\s+/).filter((w) => w.length > 0).length
        const approxPages = Math.max(1, Math.round(words / 200))
        setStats({ words, approxPages, approxRuntimeMin: approxPages })
      }, 500)
    }

    schedule()
    editor.on('transaction', schedule)
    return () => {
      editor.off('transaction', schedule)
      if (timer != null) clearTimeout(timer)
    }
  }, [editor])

  return stats
}
