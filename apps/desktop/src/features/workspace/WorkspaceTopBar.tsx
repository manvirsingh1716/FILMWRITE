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
      {String(stats.words)} words · {stats.exact ? '' : '≈'}
      {String(stats.pages)}p · ≈{String(stats.approxRuntimeMin)} min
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

  const btnStyle = (accent = false): React.CSSProperties => ({
    padding: '0.25rem 0.625rem',
    fontSize: '0.75rem',
    border: accent ? 'none' : '1px solid var(--color-border-default)',
    borderRadius: 'var(--radius-md)',
    background: accent ? 'var(--color-accent)' : 'transparent',
    color: accent ? 'var(--color-text-on-accent)' : 'var(--color-text-secondary)',
    cursor: 'pointer',
    fontWeight: accent ? 600 : 400,
  })

  return (
    <>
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
          overflow: 'hidden',
        }}
      >
        {/* Left: back + project/document breadcrumb */}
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
              flexShrink: 0,
            }}
            aria-label="Back to project library"
            title="Back to library"
          >
            ←
          </button>
        )}
        {!focusMode && (
          <span
            style={{
              fontWeight: 600,
              color: 'var(--color-text-primary)',
              fontSize: '0.9375rem',
              flexShrink: 0,
            }}
          >
            {project.name}
          </span>
        )}
        {activeDocument != null && !focusMode && (
          <>
            <span style={{ color: 'var(--color-text-muted)', flexShrink: 0 }}>/</span>
            <span
              style={{
                color: 'var(--color-text-secondary)',
                fontSize: '0.9375rem',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {activeDocument.name}
            </span>
          </>
        )}

        {/* Right: action buttons */}
        <div
          style={{
            marginLeft: 'auto',
            display: 'flex',
            alignItems: 'center',
            gap: '0.375rem',
            flexShrink: 0,
          }}
        >
          {activeDocument != null && <ElementMenu />}
          {activeDocument != null && (
            <button
              onClick={() => {
                setFindReplaceMode('find')
                setFindReplaceVisible(true)
              }}
              style={btnStyle()}
              title={`Find (${modKey}F)`}
              aria-label="Find in screenplay"
            >
              🔍
            </button>
          )}
          <button
            onClick={() => {
              setShowImport(true)
            }}
            style={btnStyle()}
            title="Import Fountain or text"
            aria-label="Import screenplay"
          >
            Import
          </button>
          {activeDocument != null && (
            <>
              <button
                onClick={() => {
                  setShowPreview(true)
                }}
                style={btnStyle()}
                title="Print preview"
                aria-label="Print preview"
              >
                Preview
              </button>
              <button
                onClick={() => {
                  setShowExport(true)
                }}
                style={btnStyle(true)}
                title="Export as PDF"
                aria-label="Export as PDF"
              >
                Export PDF
              </button>
            </>
          )}
          <button
            onClick={() => {
              setShowBackup(true)
            }}
            style={btnStyle()}
            title="Backup project"
            aria-label="Backup project"
          >
            ⋯
          </button>
          <button
            onClick={toggleFocusMode}
            style={{
              ...btnStyle(),
              background: focusMode ? 'var(--color-accent)' : 'transparent',
              color: focusMode ? 'var(--color-text-on-accent)' : 'var(--color-text-secondary)',
            }}
            title={`Focus mode (${modKey}Shift+F)`}
            aria-label="Toggle focus mode"
            aria-pressed={focusMode}
          >
            {focusMode ? '⤢' : 'Focus'}
          </button>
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
          {activeDocument != null && <StatsBadge />}
          <SaveIndicator status={saveStatus} error={saveError} />
        </div>
      </header>

      {/* Modals — rendered outside the header so they can cover the full screen */}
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
    </>
  )
}
