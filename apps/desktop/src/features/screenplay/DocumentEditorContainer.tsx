import { useEffect, useState } from 'react'
import type { DocumentMetadata, ProjectMetadata } from '@framewright/shared-contracts'
import type { ScreenplayDocument } from '@framewright/screenplay-model'
import { loadDocument, openProject, saveDocument } from '@/lib/tauri'
import { ScreenplayEditor } from './ScreenplayEditor'

interface Props {
  project: ProjectMetadata
  document: DocumentMetadata
}

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; content: ScreenplayDocument | null }
  | { status: 'error'; message: string }

export function DocumentEditorContainer({ project, document }: Props) {
  const [loadState, setLoadState] = useState<LoadState>({ status: 'loading' })

  useEffect(() => {
    setLoadState({ status: 'loading' })

    console.log('[load] starting', document.id)

    let alive = true

    openProject({ path: project.path })
      .catch((e: unknown) => {
        console.warn('[load] open_project (non-fatal):', e)
      })
      .then(() => {
        if (!alive) return
        console.log('[load] calling load_document', document.id)
        return loadDocument({ project_id: project.id, doc_id: document.id })
      })
      .then((result) => {
        if (!alive || result == null) return
        console.log('[load] load_document result:', result)
        if (result.content_json != null) {
          try {
            setLoadState({
              status: 'ready',
              content: JSON.parse(result.content_json) as ScreenplayDocument,
            })
          } catch {
            setLoadState({ status: 'ready', content: null })
          }
        } else {
          setLoadState({ status: 'ready', content: null })
        }
      })
      .catch((e: unknown) => {
        if (!alive) return
        console.error('[load] load_document error:', e)
        const msg =
          e != null && typeof e === 'object' && 'message' in e ? String(e.message) : String(e)
        setLoadState({ status: 'error', message: msg })
      })

    return () => {
      alive = false
    }
    // Re-run only when the document changes
  }, [document.id, project.id, project.path])

  if (loadState.status === 'loading') {
    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          height: '200px',
          color: 'var(--color-text-muted)',
          fontSize: '0.875rem',
          gap: '0.5rem',
        }}
      >
        <span>Loading…</span>
      </div>
    )
  }

  if (loadState.status === 'error') {
    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          height: '200px',
          gap: '0.75rem',
          textAlign: 'center',
        }}
      >
        <p style={{ margin: 0, color: 'var(--color-error)', fontSize: '0.875rem' }}>
          Failed to load document.
        </p>
        <p
          style={{
            margin: 0,
            color: 'var(--color-text-muted)',
            fontSize: '0.75rem',
            maxWidth: '400px',
          }}
        >
          {loadState.message}
        </p>
        <button
          onClick={() => {
            setLoadState({ status: 'loading' })
          }}
          style={{
            padding: '0.375rem 1rem',
            backgroundColor: 'var(--color-accent)',
            color: 'var(--color-text-on-accent)',
            border: 'none',
            borderRadius: 'var(--radius-md)',
            cursor: 'pointer',
            fontSize: '0.875rem',
          }}
        >
          Retry
        </button>
      </div>
    )
  }

  const handleSave = async (contentJson: string, wc: number) => {
    await saveDocument({
      project_id: project.id,
      doc_id: document.id,
      content_json: contentJson,
      word_count: wc,
      page_count: 0,
    })
  }

  return (
    <ScreenplayEditor
      projectId={project.id}
      docId={document.id}
      initialContent={loadState.content}
      onSave={handleSave}
    />
  )
}
