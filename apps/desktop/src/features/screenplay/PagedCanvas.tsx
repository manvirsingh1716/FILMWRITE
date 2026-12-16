import { useEffect, useRef } from 'react'
import type { Editor } from '@tiptap/core'

/**
 * Wraps the Tiptap editor DOM with visual page breaks.
 * We inject CSS page-break dividers into the editor's container
 * based on scroll height vs. page height.
 */
const PAGE_HEIGHT_PX = 1056 // 11in at 96dpi

export function usePageBreaks(editorRef: React.RefObject<HTMLDivElement | null>) {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    const container = editorRef.current
    if (container == null) return

    const inject = () => {
      // Remove existing injected breaks
      container.querySelectorAll('.injected-page-break').forEach((el) => el.remove())

      const tiptap = container.querySelector('.tiptap')
      if (tiptap == null) return

      const blocks = tiptap.children
      let accHeight = 0
      let pageNum = 1

      for (let i = 0; i < blocks.length; i++) {
        const block = blocks[i] as HTMLElement
        const rect = block.getBoundingClientRect()
        const blockTop = block.offsetTop

        if (blockTop > pageNum * PAGE_HEIGHT_PX) {
          // Insert a page break before this block
          const br = document.createElement('div')
          br.className = 'injected-page-break'
          br.setAttribute('data-page', String(pageNum + 1))
          br.style.cssText = `
            margin: 1rem -1.5in 1rem -1in;
            padding: 0.5rem 1in;
            border-top: 2px dashed var(--color-border-default);
            font-family: var(--font-family-ui);
            font-size: 10px;
            color: var(--color-text-muted);
            text-align: right;
            letter-spacing: 0.05em;
            user-select: none;
            pointer-events: none;
          `
          br.textContent = `— Page ${pageNum + 1} —`
          block.before(br)
          pageNum++
        }
        accHeight = blockTop + (rect.height || 24)
      }
      void accHeight
    }

    // Run on mount and after any mutation
    const observer = new MutationObserver(() => {
      if (timerRef.current) clearTimeout(timerRef.current)
      timerRef.current = setTimeout(inject, 300)
    })

    observer.observe(container, { childList: true, subtree: true, characterData: true })
    inject()

    return () => {
      observer.disconnect()
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [editorRef])
}
