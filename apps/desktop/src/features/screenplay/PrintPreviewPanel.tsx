import { useEffect, useState } from 'react'
import { previewPages } from '@/lib/tauri'
import { getActiveEditor } from './editorRegistry'
import type { PreviewPagesResult } from '@framewright/shared-contracts'

/**
 * Read-only print preview. Renders the paginated output with the same
 * geometry the PDF renderer uses.
 */
export function PrintPreviewPanel({ onClose }: { onClose: () => void }) {
  const [data, setData] = useState<PreviewPagesResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [zoom, setZoom] = useState(1)

  useEffect(() => {
    const editor = getActiveEditor()
    if (editor == null) {
      setError('Editor is not open.')
      return
    }
    previewPages({ content_json: JSON.stringify(editor.getJSON()) })
      .then(setData)
      .catch((e: unknown) => {
        setError(String(e))
      })
  }, [])

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'var(--color-canvas-bg)',
        zIndex: 55,
        overflow: 'auto',
        padding: '2rem 1rem 4rem',
      }}
      role="dialog"
      aria-label="Print preview"
    >
      <div
        style={{
          position: 'sticky',
          top: 0,
          display: 'flex',
          alignItems: 'center',
          gap: '0.75rem',
          padding: '0.5rem 1rem',
          backgroundColor: 'var(--color-bg-secondary)',
          borderBottom: '1px solid var(--color-border-default)',
        }}
      >
        <strong style={{ fontSize: '0.875rem' }}>Print Preview</strong>
        <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
          {data != null ? `${String(data.pages.length)} pages` : '…'}
        </span>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <button
            onClick={() => {
              setZoom((z) => Math.max(0.5, z - 0.15))
            }}
            aria-label="Zoom out"
            style={{ cursor: 'pointer' }}
          >
            −
          </button>
          <span style={{ fontSize: '0.75rem' }}>{Math.round(zoom * 100)}%</span>
          <button
            onClick={() => {
              setZoom((z) => Math.min(2, z + 0.15))
            }}
            aria-label="Zoom in"
            style={{ cursor: 'pointer' }}
          >
            +
          </button>
          <button
            onClick={onClose}
            style={{
              marginLeft: '1rem',
              padding: '0.3rem 0.8rem',
              cursor: 'pointer',
              border: '1px solid var(--color-border-default)',
              borderRadius: 'var(--radius-md)',
              background: 'transparent',
              color: 'var(--color-text-primary)',
            }}
          >
            Close
          </button>
        </div>
      </div>

      {error != null && (
        <p style={{ color: 'var(--color-error)', textAlign: 'center', marginTop: '2rem' }}>
          {error}
        </p>
      )}

      {data != null && (
        <div
          style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1.5rem' }}
        >
          {data.pages.map((page) => (
            <div
              key={page.number}
              style={{
                width: `${String(data.paper_w)}pt`,
                height: `${String(data.paper_h)}pt`,
                backgroundColor: 'var(--color-page-bg)',
                boxShadow: 'var(--shadow-page)',
                position: 'relative',
                transform: `scale(${String(zoom)})`,
                transformOrigin: 'top center',
                flexShrink: 0,
              }}
            >
              {page.lines.map((line, li) => (
                <span
                  key={li}
                  style={{
                    position: 'absolute',
                    left: `${String(line.x)}pt`,
                    top: `${String(line.y)}pt`,
                    fontFamily: 'var(--font-family-mono)',
                    fontSize: '12pt',
                    lineHeight: '12pt',
                    whiteSpace: 'pre',
                    color: '#1c1917',
                    transform: 'translateY(-11pt)',
                  }}
                >
                  {line.text}
                </span>
              ))}
              {page.has_number && (
                <span
                  style={{
                    position: 'absolute',
                    right: '36pt',
                    top: '48pt',
                    fontFamily: 'var(--font-family-mono)',
                    fontSize: '12pt',
                    color: '#1c1917',
                  }}
                >
                  {page.number}.
                </span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
