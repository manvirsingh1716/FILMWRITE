import { useEffect, useState } from 'react'
import type { Editor } from '@tiptap/core'
import { countPages } from '@/lib/tauri'

export interface DocumentStats {
  words: number
  /** Real page count from the Rust paginator; falls back to an estimate. */
  pages: number
  /** True when the value is the real paginated count. */
  exact: boolean
  /** Approximate runtime minutes (1 page ≈ 1 minute). */
  approxRuntimeMin: number
}

/**
 * Live word count + page count. Word count is computed locally (debounced
 * 500ms); the page count calls the Rust `count_pages` command (debounced
 * 1000ms) so it matches PDF output exactly. On IPC failure it falls back
 * to the words/200 estimate and marks it approximate.
 */
export function useDocumentStats(editor: Editor | null): DocumentStats {
  const [stats, setStats] = useState<DocumentStats>({
    words: 0,
    pages: 1,
    exact: false,
    approxRuntimeMin: 1,
  })

  useEffect(() => {
    if (editor == null) return
    let wordTimer: ReturnType<typeof setTimeout> | null = null
    let pageTimer: ReturnType<typeof setTimeout> | null = null
    const state = { disposed: false }

    const computeWords = () => {
      if (wordTimer != null) clearTimeout(wordTimer)
      wordTimer = setTimeout(() => {
        if (state.disposed) return
        let text = ''
        editor.state.doc.descendants((node) => {
          if (node.isText && node.text != null) text += node.text + ' '
          return true
        })
        const words = text
          .trim()
          .split(/\s+/)
          .filter((w) => w.length > 0).length
        setStats((s) => ({
          ...s,
          words,
          pages: s.exact ? s.pages : Math.max(1, Math.round(words / 200)),
          approxRuntimeMin: s.exact ? s.pages : Math.max(1, Math.round(words / 200)),
        }))
      }, 500)
    }

    const computePages = () => {
      if (pageTimer != null) clearTimeout(pageTimer)
      pageTimer = setTimeout(() => {
        void (async () => {
          if (state.disposed) return
          try {
            const result = await countPages({
              content_json: JSON.stringify(editor.getJSON()),
            })
            if (!state.disposed) {
              setStats((s) => ({
                ...s,
                pages: Math.max(1, result.pages),
                exact: true,
                approxRuntimeMin: Math.max(1, result.pages),
              }))
            }
          } catch {
            if (!state.disposed) {
              setStats((s) => ({ ...s, exact: false }))
            }
          }
        })()
      }, 1000)
    }

    const schedule = () => {
      computeWords()
      computePages()
    }

    schedule()
    editor.on('transaction', schedule)
    return () => {
      state.disposed = true
      editor.off('transaction', schedule)
      if (wordTimer != null) clearTimeout(wordTimer)
      if (pageTimer != null) clearTimeout(pageTimer)
    }
  }, [editor])

  return stats
}
