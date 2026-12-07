import { BackupPanel } from './BackupPanel'
import { SettingsScreen } from '@/features/settings/SettingsScreen'
import { useState } from 'react'
import { useProjectStore } from '@/stores'
import type { SaveStatus } from '@/stores'
import type { DocumentMetadata, ProjectMetadata } from '@framewright/shared-contracts'
import {
  ElementMenu,
  ExportDialog,
  ImportDialog,
  PrintPreviewPanel,
  useDocumentStats,
  useEditorInstance,
} from '@/features/screenplay'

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

function StatsBadge() {
  const editor = useEditorInstance()
  const stats = useDocumentStats(editor)
  return (
    <span
      style={{
        fontSize: '0.6875rem',
        color: 'var(--color-text-muted)',
        whiteSpace: 'nowrap',
        userSelect: 'none',
      }}
      title={`${String(stats.words)} words · ${stats.exact ? '' : '≈'}${String(stats.pages)} pages · ≈${String(stats.approxRuntimeMin)} min runtime`}
    >
      {stats.words} words · {stats.exact ? '' : '≈'}
      {stats.pages}p · ≈{stats.approxRuntimeMin} min
    </span>
  )
}

export function WorkspaceTopBar({ project, activeDocument }: Props) {
  const {
    closeProject,
    saveStatus,
    saveError,
    focusMode,
    toggleFocusMode,
    setFindReplaceVisible,
    setFindReplaceMode,
    activeProject,
  } = useProjectStore()
  const [showExport, setShowExport] = useState(false)
  const [showPreview, setShowPreview] = useState(false)
  const [showImport, setShowImport] = useState(false)
  const [showBackup, setShowBackup] = useState(false)
  const [showSettings, setShowSettings] = useState(false)

  const isMac = typeof navigator !== 'undefined' && /mac/i.test(navigator.userAgent)
  const modKey = isMac ? '⌘' : 'Ctrl+'

  return (
    <header
      style={{
        height: '48px',
        display: 'flex',
        alignItems: 'center',
        padding: '0 1rem',
        gap: '0.5rem',
        borderBottom: '1px solid var(--color-border-default)',
        backgroundColor: 'var(--color-bg-secondary)',
        flexShrink: 0,
      }}
    >
      {!focusMode && (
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
          title="Back to library"
        >
          ←
        </button>
      )}
      {!focusMode && (
        <span
          style={{ fontWeight: 600, color: 'var(--color-text-primary)', fontSize: '0.9375rem' }}
        >
          {project.name}
        </span>
      )}
      {activeDocument != null && !focusMode && (
        <>
          <span style={{ color: 'var(--color-text-muted)' }}>/</span>
          <span style={{ color: 'var(--color-text-secondary)', fontSize: '0.9375rem' }}>
            {activeDocument.name}
          </span>
        </>
      )}

      {activeDocument != null && (
        <div
          className="topbar-secondary"
          style={{ display: 'flex', alignItems: 'center', gap: '0.375rem', marginLeft: '0.75rem' }}
        >
          <ElementMenu />
          <button
            onClick={() => {
              setFindReplaceMode('find')
              setFindReplaceVisible(true)
            }}
            style={{
              padding: '0.25rem 0.625rem',
              fontSize: '0.75rem',
              border: '1px solid var(--color-border-default)',
              borderRadius: 'var(--radius-md)',
              background: 'transparent',
              color: 'var(--color-text-secondary)',
              cursor: 'pointer',
            }}
            title={`Find (${modKey}F)`}
            aria-label="Find in screenplay"
          >
            🔍
          </button>
          <button
            onClick={toggleFocusMode}
            style={{
              padding: '0.25rem 0.625rem',
              fontSize: '0.75rem',
              border: '1px solid var(--color-border-default)',
              borderRadius: 'var(--radius-md)',
              background: focusMode ? 'var(--color-accent)' : 'transparent',
              color: focusMode ? 'var(--color-text-on-accent)' : 'var(--color-text-secondary)',
              cursor: 'pointer',
            }}
            title={`Focus mode (${modKey}Shift+F)`}
            aria-label="Toggle focus mode"
            aria-pressed={focusMode}
          >
            {focusMode ? '⤢ Exit Focus' : 'Focus'}
          </button>
          <button
            onClick={() => {
              setShowImport(true)
            }}
            style={{
              padding: '0.25rem 0.625rem',
              fontSize: '0.75rem',
              border: '1px solid var(--color-border-default)',
              borderRadius: 'var(--radius-md)',
              background: 'transparent',
              color: 'var(--color-text-secondary)',
              cursor: 'pointer',
            }}
            title="Import Fountain or text file"
            aria-label="Import screenplay"
          >
            Import
          </button>
          <button
            onClick={() => {
              setShowBackup(true)
            }}
            style={{
              padding: '0.25rem 0.625rem',
              fontSize: '0.75rem',
              border: '1px solid var(--color-border-default)',
              borderRadius: 'var(--radius-md)',
              background: 'transparent',
              color: 'var(--color-text-secondary)',
              cursor: 'pointer',
            }}
            title="Backup project"
            aria-label="Backup project"
          >
            ⋯
          </button>
          <button
            onClick={() => {
              setShowPreview(true)
            }}
            style={{
              padding: '0.25rem 0.625rem',
              fontSize: '0.75rem',
              border: '1px solid var(--color-border-default)',
              borderRadius: 'var(--radius-md)',
              background: 'transparent',
              color: 'var(--color-text-secondary)',
              cursor: 'pointer',
            }}
            title="Print preview"
            aria-label="Print preview"
          >
            Preview
          </button>
          <button
            onClick={() => {
              setShowExport(true)
            }}
            style={{
              padding: '0.25rem 0.75rem',
              fontSize: '0.75rem',
              border: 'none',
              borderRadius: 'var(--radius-md)',
              background: 'var(--color-accent)',
              color: 'var(--color-text-on-accent)',
              cursor: 'pointer',
              fontWeight: 600,
            }}
            title="Export as PDF"
            aria-label="Export as PDF"
          >
            Export PDF
          </button>
        </div>
      )}

      {showExport && activeProject != null && activeDocument != null && (
        <ExportDialog
          project={activeProject}
          document={activeDocument}
          onClose={() => {
            setShowExport(false)
          }}
        />
      )}
      {showPreview && (
        <PrintPreviewPanel
          onClose={() => {
            setShowPreview(false)
          }}
        />
      )}
      {showImport && activeProject != null && (
        <ImportDialog
          project={activeProject}
          onClose={() => {
            setShowImport(false)
          }}
        />
      )}
      {showBackup && (
        <BackupPanel
          onClose={() => {
            setShowBackup(false)
          }}
        />
      )}

      {showSettings && (
        <SettingsScreen
          onClose={() => {
            setShowSettings(false)
          }}
        />
      )}
      <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
        {activeDocument != null && <StatsBadge />}
        <button
          onClick={() => {
            setShowSettings(true)
          }}
          style={{
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            color: 'var(--color-text-muted)',
            fontSize: '1rem',
            padding: '0.25rem 0.375rem',
            borderRadius: 'var(--radius-sm)',
          }}
          aria-label="Settings"
          title="Settings"
        >
          ⚙
        </button>
        <SaveIndicator status={saveStatus} error={saveError} />
      </div>
    </header>
  )
}
