import { useEffect, useState } from 'react'
import { useProjectStore } from '@/stores'
import { WorkspaceTopBar } from './WorkspaceTopBar'
import { DocumentListPanel } from './DocumentListPanel'
import { SceneNavigatorPanel } from './SceneNavigatorPanel'
import {
  AutocompletePopup,
  DocumentEditorContainer,
  FindReplaceBar,
  useEditorInstance,
} from '@/features/screenplay'

type SidebarTab = 'screenplays' | 'scenes'

export function WorkspaceShell() {
  const {
    activeProject,
    activeDocument,
    focusMode,
    findReplaceVisible,
    setFindReplaceVisible,
    setFindReplaceMode,
    toggleFocusMode,
  } = useProjectStore()
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('screenplays')
  const editor = useEditorInstance()

  // Global keyboard shortcuts: Cmd/Ctrl+F (find), +H (replace), +Shift+F (focus)
  useEffect(() => {
    const handler = (e: globalThis.KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey
      if (!mod) return
      const key = e.key.toLowerCase()

      if (key === 'f' && !e.shiftKey) {
        e.preventDefault()
        setFindReplaceMode('find')
        setFindReplaceVisible(true)
      } else if (key === 'h' && !e.shiftKey) {
        e.preventDefault()
        setFindReplaceMode('replace')
        setFindReplaceVisible(true)
      } else if (key === 'f' && e.shiftKey) {
        e.preventDefault()
        toggleFocusMode()
      }
    }
    window.addEventListener('keydown', handler, true)
    return () => {
      window.removeEventListener('keydown', handler, true)
    }
  }, [setFindReplaceVisible, setFindReplaceMode, toggleFocusMode])

  if (activeProject == null) return null

  const tabBtnStyle = (active: boolean): React.CSSProperties => ({
    flex: 1,
    padding: '0.5rem 0.25rem',
    fontSize: '0.6875rem',
    fontWeight: 600,
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
    background: 'transparent',
    border: 'none',
    borderBottom: `2px solid ${active ? 'var(--color-accent)' : 'transparent'}`,
    color: active ? 'var(--color-accent)' : 'var(--color-text-muted)',
    cursor: 'pointer',
  })

  return (
    <div
      className="app-shell"
      data-focus-mode={focusMode}
      style={{ display: 'flex', flexDirection: 'column' }}
    >
      <WorkspaceTopBar project={activeProject} activeDocument={activeDocument} />
      {findReplaceVisible && <FindReplaceBar />}
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
        {!focusMode && (
          <aside
            className="collapsible-sidebar"
            style={{
              width: '240px',
              display: 'flex',
              flexDirection: 'column',
              borderRight: '1px solid var(--color-border-default)',
              backgroundColor: 'var(--color-bg-secondary)',
              flexShrink: 0,
            }}
          >
            <div style={{ display: 'flex', borderBottom: '1px solid var(--color-border-default)' }}>
              <button
                style={tabBtnStyle(sidebarTab === 'screenplays')}
                onClick={() => {
                  setSidebarTab('screenplays')
                }}
                aria-pressed={sidebarTab === 'screenplays'}
              >
                Screenplays
              </button>
              <button
                style={tabBtnStyle(sidebarTab === 'scenes')}
                onClick={() => {
                  setSidebarTab('scenes')
                }}
                aria-pressed={sidebarTab === 'scenes'}
              >
                Scenes
              </button>
            </div>
            {sidebarTab === 'screenplays' ? (
              <DocumentListPanel project={activeProject} flat />
            ) : (
              <SceneNavigatorPanel />
            )}
          </aside>
        )}

        <main
          className="main-canvas"
          style={{
            flex: 1,
            overflowY: 'auto',
            overflowX: 'auto',
            backgroundColor: 'var(--color-canvas-bg)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
          }}
        >
          {activeDocument != null ? (
            <div
              style={{
                margin: '2rem auto 4rem',
                width: '8.5in',
                minHeight: '11in',
                backgroundColor: 'var(--color-page-bg)',
                boxShadow: 'var(--shadow-page)',
                padding: '1in 1in 1in 1.5in',
                boxSizing: 'border-box',
                position: 'relative',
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

      {editor != null && activeDocument != null && <AutocompletePopup editor={editor} />}
    </div>
  )
}
