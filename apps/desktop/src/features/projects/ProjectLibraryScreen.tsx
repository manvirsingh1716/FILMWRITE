import { useState as _useState } from 'react'
import { useState } from 'react'
import { SettingsScreen } from '@/features/settings/SettingsScreen'
import { open as openDialog } from '@tauri-apps/plugin-dialog'
import { useRecentProjects, useOpenProject } from './hooks'
import { RecentProjectsList } from './RecentProjectsList'
import { CreateProjectModal } from './CreateProjectModal'

export function ProjectLibraryScreen() {
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const { data: recentProjects, isLoading, error } = useRecentProjects()
  const openMutation = useOpenProject()

  const handleOpenFolder = async () => {
    const selected = await openDialog({
      directory: true,
      multiple: false,
      title: 'Open FRAMEWRIGHT Project',
    })
    if (typeof selected === 'string') {
      openMutation.mutate({ path: selected })
    }
  }

  return (
    <div className="app-shell" style={{ display: 'flex', flexDirection: 'column' }}>
      <header
        style={{
          padding: '2rem 2.5rem 1.5rem',
          borderBottom: '1px solid var(--color-border-default)',
          backgroundColor: 'var(--color-bg-secondary)',
        }}
      >
        <h1
          style={{
            margin: 0,
            fontSize: '1.5rem',
            fontWeight: 700,
            letterSpacing: '0.08em',
            color: 'var(--color-text-primary)',
          }}
        >
          FRAMEWRIGHT
        </h1>
        <p
          style={{ margin: '0.375rem 0 0', fontSize: '0.875rem', color: 'var(--color-text-muted)' }}
        >
          Professional Screenplay Writer
        </p>
      </header>
      <main style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
        <aside
          style={{
            width: '220px',
            padding: '1.5rem 1rem',
            borderRight: '1px solid var(--color-border-default)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.5rem',
          }}
        >
          <button
            onClick={() => {
              setShowCreateModal(true)
            }}
            style={{
              padding: '0.625rem 1rem',
              backgroundColor: 'var(--color-accent)',
              color: 'var(--color-text-on-accent)',
              border: 'none',
              borderRadius: 'var(--radius-md)',
              cursor: 'pointer',
              fontWeight: 600,
              fontSize: '0.875rem',
              textAlign: 'left',
            }}
          >
            + New Project
          </button>
          <button
            onClick={() => {
              void handleOpenFolder()
            }}
            disabled={openMutation.isPending}
            style={{
              padding: '0.625rem 1rem',
              backgroundColor: 'transparent',
              color: 'var(--color-text-primary)',
              border: '1px solid var(--color-border-default)',
              borderRadius: 'var(--radius-md)',
              cursor: 'pointer',
              fontSize: '0.875rem',
              textAlign: 'left',
            }}
          >
            Open Project…
          </button>
          <button
            onClick={() => {
              setShowSettings(true)
            }}
            style={{
              padding: '0.625rem 1rem',
              backgroundColor: 'transparent',
              color: 'var(--color-text-muted)',
              border: '1px solid transparent',
              borderRadius: 'var(--radius-md)',
              cursor: 'pointer',
              fontSize: '0.875rem',
              textAlign: 'left',
              marginTop: 'auto',
            }}
          >
            ⚙ Settings
          </button>
        </aside>
        <section style={{ flex: 1, padding: '1.5rem 2rem', overflowY: 'auto' }}>
          <h2
            style={{
              margin: '0 0 1rem',
              fontSize: '0.75rem',
              fontWeight: 600,
              color: 'var(--color-text-muted)',
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
            }}
          >
            Recent Projects
          </h2>
          {isLoading && (
            <p style={{ color: 'var(--color-text-muted)', fontSize: '0.875rem' }}>Loading…</p>
          )}
          {error != null && (
            <p style={{ color: 'var(--color-error)', fontSize: '0.875rem' }} role="alert">
              Failed to load recent projects.
            </p>
          )}
          {openMutation.error != null && (
            <p
              style={{ color: 'var(--color-error)', fontSize: '0.875rem', marginBottom: '1rem' }}
              role="alert"
            >
              {String(openMutation.error)}
            </p>
          )}
          {!isLoading && error == null && <RecentProjectsList projects={recentProjects ?? []} />}
        </section>
      </main>
      {showCreateModal && (
        <CreateProjectModal
          onClose={() => {
            setShowCreateModal(false)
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
    </div>
  )
}
