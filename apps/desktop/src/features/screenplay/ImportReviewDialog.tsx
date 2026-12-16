import type { ImportResult, ImportWarning } from '@framewright/shared-contracts'
import { deleteDocument } from '@/lib/tauri'
import { useProjectStore } from '@/stores'
import { useQueryClient } from '@tanstack/react-query'
import { DOCUMENTS_KEY } from '@/features/projects/hooks'

interface Props {
  result: ImportResult
  projectId: string
  onKeep: () => void
  onClose: () => void
}

function warningIcon(kind: ImportWarning['kind']): string {
  switch (kind) {
    case 'dropped':
      return '🗑️'
    case 'unsupported':
      return '⚠️'
    case 'heuristic_guess':
      return '🤔'
    case 'ambiguous':
      return '❓'
    case 'path_issue':
      return '🔒'
    default:
      return '⚠️'
  }
}

export function ImportReviewDialog({ result, projectId, onKeep, onClose }: Props) {
  const { setActiveDocument } = useProjectStore()
  const queryClient = useQueryClient()

  const handleKeep = () => {
    setActiveDocument(result.document)
    onKeep()
  }

  const handleDiscard = async () => {
    try {
      await deleteDocument({ project_id: projectId, doc_id: result.document.id })
      await queryClient.invalidateQueries({ queryKey: DOCUMENTS_KEY(projectId) })
    } catch {
      // best-effort
    }
    onClose()
  }

  const counts = result.element_counts
  const totalElements =
    counts.scene_headings +
    counts.actions +
    counts.characters +
    counts.dialogues +
    counts.parentheticals +
    counts.transitions +
    counts.shots +
    counts.section_headings

  const modal: React.CSSProperties = {
    position: 'fixed',
    inset: 0,
    backgroundColor: 'rgba(0,0,0,0.5)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 65,
  }
  const box: React.CSSProperties = {
    backgroundColor: 'var(--color-bg-primary)',
    border: '1px solid var(--color-border-default)',
    borderRadius: 'var(--radius-lg)',
    padding: '1.5rem',
    width: '100%',
    maxWidth: '520px',
    maxHeight: '80vh',
    display: 'flex',
    flexDirection: 'column',
    gap: '1rem',
    boxShadow: 'var(--shadow-lg)',
  }

  return (
    <div style={modal} role="dialog" aria-modal="true" aria-labelledby="review-title">
      <div style={box}>
        <h2 id="review-title" style={{ margin: 0, fontSize: '1.0625rem' }}>
          Import Review — {result.document.name}
        </h2>

        {/* Element counts */}
        <div>
          <p
            style={{
              margin: '0 0 0.5rem',
              fontSize: '0.75rem',
              fontWeight: 600,
              color: 'var(--color-text-muted)',
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
            }}
          >
            {totalElements} elements detected
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.375rem' }}>
            {counts.scene_headings > 0 && <Chip label="Scenes" count={counts.scene_headings} />}
            {counts.actions > 0 && <Chip label="Action" count={counts.actions} />}
            {counts.characters > 0 && <Chip label="Characters" count={counts.characters} />}
            {counts.dialogues > 0 && <Chip label="Dialogue" count={counts.dialogues} />}
            {counts.parentheticals > 0 && <Chip label="Paren." count={counts.parentheticals} />}
            {counts.transitions > 0 && <Chip label="Transitions" count={counts.transitions} />}
            {counts.shots > 0 && <Chip label="Shots" count={counts.shots} />}
            {counts.section_headings > 0 && (
              <Chip label="Sections" count={counts.section_headings} />
            )}
          </div>
        </div>

        {/* Warnings */}
        {result.warnings.length > 0 && (
          <div style={{ flex: 1, overflowY: 'auto', maxHeight: '240px' }}>
            <p
              style={{
                margin: '0 0 0.5rem',
                fontSize: '0.75rem',
                fontWeight: 600,
                color: 'var(--color-text-muted)',
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
              }}
            >
              {result.warnings.length} notice{result.warnings.length !== 1 ? 's' : ''}
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              {result.warnings.map((w, i) => (
                <div
                  key={i}
                  style={{
                    display: 'flex',
                    gap: '0.5rem',
                    padding: '0.375rem 0.5rem',
                    borderRadius: 'var(--radius-sm)',
                    backgroundColor: 'var(--color-bg-secondary)',
                    fontSize: '0.75rem',
                  }}
                >
                  <span>{warningIcon(w.kind)}</span>
                  <div>
                    <span style={{ color: 'var(--color-text-secondary)' }}>L{w.line}: </span>
                    <span style={{ color: 'var(--color-text-primary)' }}>{w.message}</span>
                    {w.excerpt && (
                      <code
                        style={{
                          display: 'block',
                          color: 'var(--color-text-muted)',
                          fontFamily: 'var(--font-family-mono)',
                          marginTop: '0.125rem',
                          fontSize: '0.6875rem',
                        }}
                      >
                        {w.excerpt}
                      </code>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div
          style={{
            display: 'flex',
            gap: '0.75rem',
            justifyContent: 'flex-end',
            borderTop: '1px solid var(--color-border-default)',
            paddingTop: '1rem',
          }}
        >
          <button
            onClick={() => {
              void handleDiscard()
            }}
            style={{
              padding: '0.45rem 1rem',
              borderRadius: 'var(--radius-md)',
              cursor: 'pointer',
              fontSize: '0.875rem',
              border: '1px solid var(--color-border-default)',
              background: 'transparent',
              color: 'var(--color-text-secondary)',
            }}
          >
            Discard Import
          </button>
          <button
            onClick={handleKeep}
            style={{
              padding: '0.45rem 1.25rem',
              borderRadius: 'var(--radius-md)',
              cursor: 'pointer',
              fontSize: '0.875rem',
              border: 'none',
              backgroundColor: 'var(--color-accent)',
              color: 'var(--color-text-on-accent)',
              fontWeight: 600,
            }}
            autoFocus
          >
            Keep Document
          </button>
        </div>
      </div>
    </div>
  )
}

function Chip({ label, count }: { label: string; count: number }) {
  return (
    <span
      style={{
        padding: '0.1875rem 0.5rem',
        borderRadius: '999px',
        backgroundColor: 'var(--color-bg-tertiary)',
        fontSize: '0.6875rem',
        color: 'var(--color-text-secondary)',
        whiteSpace: 'nowrap',
      }}
    >
      {label} {String(count)}
    </span>
  )
}
