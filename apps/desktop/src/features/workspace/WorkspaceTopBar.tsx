import { useProjectStore } from '@/stores'
import type { SaveStatus } from '@/stores'
import type { DocumentMetadata, ProjectMetadata } from '@framewright/shared-contracts'

interface Props {
  project: ProjectMetadata
  activeDocument: DocumentMetadata | null
}

function SaveIndicator({ status, error }: { status: SaveStatus; error: string | null }) {
  const text =
    status === 'saving'
      ? 'Saving…'
      : status === 'saved'
        ? 'Saved'
        : status === 'error'
          ? `Save failed: ${error ?? 'unknown'}`
          : ''

  const color =
    status === 'saving'
      ? 'var(--color-save-saving)'
      : status === 'saved'
        ? 'var(--color-save-saved)'
        : status === 'error'
          ? 'var(--color-save-error)'
          : 'transparent'

  return (
    <span aria-live="polite" style={{ fontSize: '0.75rem', color, transition: 'color 200ms' }}>
      {text}
    </span>
  )
}

export function WorkspaceTopBar({ project, activeDocument }: Props) {
  const { closeProject, saveStatus, saveError } = useProjectStore()
  return (
    <header
      style={{
        height: '48px',
        display: 'flex',
        alignItems: 'center',
        padding: '0 1rem',
        gap: '0.75rem',
        borderBottom: '1px solid var(--color-border-default)',
        backgroundColor: 'var(--color-bg-secondary)',
        flexShrink: 0,
      }}
    >
      <button
        onClick={closeProject}
        style={{
          background: 'none',
          border: 'none',
          cursor: 'pointer',
          color: 'var(--color-text-muted)',
          fontSize: '0.875rem',
          padding: '0.25rem 0.5rem',
          borderRadius: 'var(--radius-sm)',
        }}
        aria-label="Back to project library"
      >
        ←
      </button>
      <span style={{ fontWeight: 600, color: 'var(--color-text-primary)', fontSize: '0.9375rem' }}>
        {project.name}
      </span>
      {activeDocument != null && (
        <>
          <span style={{ color: 'var(--color-text-muted)' }}>/</span>
          <span style={{ color: 'var(--color-text-secondary)', fontSize: '0.9375rem' }}>
            {activeDocument.name}
          </span>
        </>
      )}
      <div style={{ marginLeft: 'auto' }}>
        <SaveIndicator status={saveStatus} error={saveError} />
      </div>
    </header>
  )
}
