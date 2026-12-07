import { useProjectStore } from '@/stores'
import { WorkspaceTopBar } from './WorkspaceTopBar'
import { DocumentListPanel } from './DocumentListPanel'
import { DocumentEditorContainer } from '@/features/screenplay'

export function WorkspaceShell() {
  const { activeProject, activeDocument } = useProjectStore()
  if (activeProject == null) return null
  return (
    <div className="app-shell" style={{ display: 'flex', flexDirection: 'column' }}>
      <WorkspaceTopBar project={activeProject} activeDocument={activeDocument} />
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
        <DocumentListPanel project={activeProject} />
        <main
          style={{
            flex: 1,
            display: 'flex',
            overflow: 'auto',
            backgroundColor: 'var(--color-canvas-bg)',
          }}
        >
          {activeDocument != null ? (
            <div
              style={{
                margin: '2rem auto',
                width: '8.5in',
                minHeight: '11in',
                backgroundColor: 'var(--color-page-bg)',
                boxShadow: 'var(--shadow-page)',
                padding: '1in 1in 1in 1.5in',
                boxSizing: 'border-box',
              }}
            >
              <DocumentEditorContainer project={activeProject} document={activeDocument} />
            </div>
          ) : (
            <div
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <p style={{ color: 'var(--color-text-muted)', fontSize: '0.875rem' }}>
                Select a screenplay from the sidebar, or create a new one.
              </p>
            </div>
          )}
        </main>
      </div>
    </div>
  )
}
