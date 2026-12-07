import { useState } from 'react'
import type { DocumentMetadata, ProjectMetadata } from '@framewright/shared-contracts'
import { useProjectStore } from '@/stores'
import {
  useCreateDocument,
  useDeleteDocument,
  useDocuments,
  useRenameDocument,
} from '@/features/projects/hooks'

interface Props {
  project: ProjectMetadata
  /** When true, render without the outer aside/border (embedded in the sidebar) */
  flat?: boolean
}

export function DocumentListPanel({ project, flat = false }: Props) {
  const { activeDocument, setActiveDocument } = useProjectStore()
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)

  const { data: documents, isLoading } = useDocuments(project.id)
  const createMutation = useCreateDocument(project.id)
  const renameMutation = useRenameDocument(project.id)
  const deleteMutation = useDeleteDocument(project.id)

  const handleCreate = () => {
    createMutation.mutate({ project_id: project.id, name: 'Untitled Screenplay' })
  }

  const handleStartRename = (doc: DocumentMetadata) => {
    setRenamingId(doc.id)
    setRenameValue(doc.name)
  }

  const handleConfirmRename = (docId: string) => {
    if (renameValue.trim()) {
      renameMutation.mutate(
        { project_id: project.id, doc_id: docId, new_name: renameValue.trim() },
        {
          onSuccess: () => {
            setRenamingId(null)
          },
        },
      )
    } else {
      setRenamingId(null)
    }
  }

  const handleDelete = (docId: string) => {
    deleteMutation.mutate(
      { project_id: project.id, doc_id: docId },
      {
        onSuccess: () => {
          if (activeDocument?.id === docId) setActiveDocument(null)
        },
      },
    )
    setConfirmDeleteId(null)
  }

  return (
    <div
      style={
        flat
          ? { flex: 1, display: 'flex', flexDirection: 'column', overflowY: 'auto' }
          : {
              width: '240px',
              display: 'flex',
              flexDirection: 'column',
              borderRight: '1px solid var(--color-border-default)',
              backgroundColor: 'var(--color-bg-secondary)',
              flexShrink: 0,
              overflowY: 'auto',
            }
      }
    >
      <div
        style={{
          padding: '0.75rem 1rem',
          borderBottom: '1px solid var(--color-border-default)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <span
          style={{
            fontSize: '0.6875rem',
            fontWeight: 600,
            textTransform: 'uppercase',
            letterSpacing: '0.06em',
            color: 'var(--color-text-muted)',
          }}
        >
          Screenplays
        </span>
        <button
          onClick={handleCreate}
          disabled={createMutation.isPending}
          style={{
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            color: 'var(--color-accent)',
            fontSize: '1.25rem',
            lineHeight: 1,
            padding: '0 0.25rem',
          }}
          aria-label="New screenplay"
        >
          +
        </button>
      </div>

      <div style={{ flex: 1, padding: '0.5rem' }}>
        {isLoading && (
          <p style={{ padding: '0.5rem', fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
            Loading…
          </p>
        )}

        {!isLoading && (documents == null || documents.length === 0) && (
          <p
            style={{
              padding: '0.5rem',
              fontSize: '0.75rem',
              color: 'var(--color-text-muted)',
              textAlign: 'center',
              marginTop: '1rem',
            }}
          >
            No screenplays yet.{' '}
            <button
              onClick={handleCreate}
              style={{
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                color: 'var(--color-accent)',
                fontSize: '0.75rem',
                padding: 0,
              }}
            >
              Create one
            </button>
          </p>
        )}

        {documents?.map((doc) => (
          <div
            key={doc.id}
            style={{
              display: 'flex',
              alignItems: 'center',
              padding: '0.5rem 0.625rem',
              borderRadius: 'var(--radius-md)',
              backgroundColor:
                activeDocument?.id === doc.id ? 'var(--color-accent-subtle)' : 'transparent',
              cursor: 'pointer',
              gap: '0.5rem',
            }}
            onClick={() => {
              setActiveDocument(doc)
            }}
          >
            {renamingId === doc.id ? (
              <input
                autoFocus
                value={renameValue}
                onChange={(e) => {
                  setRenameValue(e.target.value)
                }}
                onBlur={() => {
                  handleConfirmRename(doc.id)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleConfirmRename(doc.id)
                  if (e.key === 'Escape') setRenamingId(null)
                }}
                onClick={(e) => {
                  e.stopPropagation()
                }}
                style={{
                  flex: 1,
                  fontSize: '0.875rem',
                  padding: '0.125rem 0.25rem',
                  border: '1px solid var(--color-border-focus)',
                  borderRadius: 'var(--radius-sm)',
                  backgroundColor: 'var(--color-bg-primary)',
                  color: 'var(--color-text-primary)',
                  outline: 'none',
                }}
              />
            ) : (
              <span
                style={{
                  flex: 1,
                  fontSize: '0.875rem',
                  color: 'var(--color-text-primary)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation()
                  handleStartRename(doc)
                }}
              >
                {doc.name}
              </span>
            )}

            {confirmDeleteId === doc.id ? (
              <div
                style={{ display: 'flex', gap: '0.25rem' }}
                onClick={(e) => {
                  e.stopPropagation()
                }}
              >
                <button
                  onClick={() => {
                    handleDelete(doc.id)
                  }}
                  style={{
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    color: 'var(--color-error)',
                    fontSize: '0.6875rem',
                    padding: '0.125rem 0.25rem',
                  }}
                  aria-label="Confirm delete"
                >
                  Delete
                </button>
                <button
                  onClick={() => {
                    setConfirmDeleteId(null)
                  }}
                  style={{
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    color: 'var(--color-text-muted)',
                    fontSize: '0.6875rem',
                    padding: '0.125rem 0.25rem',
                  }}
                  aria-label="Cancel delete"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  setConfirmDeleteId(doc.id)
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  color: 'var(--color-text-muted)',
                  fontSize: '0.6875rem',
                  padding: '0.125rem',
                }}
                aria-label={`Delete ${doc.name}`}
              >
                ✕
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
