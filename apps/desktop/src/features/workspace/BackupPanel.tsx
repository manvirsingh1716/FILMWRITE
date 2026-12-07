import { useState } from 'react'
import { open as openDialog, save as saveDialog } from '@tauri-apps/plugin-dialog'
import { backupProject, exportProjectArchive } from '@/lib/tauri'
import { useProjectStore } from '@/stores'

/** Simple backup controls accessible from the workspace topbar. */
export function BackupPanel({ onClose }: { onClose: () => void }) {
  const { activeProject } = useProjectStore()
  const [status, setStatus] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  if (activeProject == null) return null

  const run = async (fn: () => Promise<string>) => {
    setStatus(null)
    setError(null)
    try {
      setStatus(await fn())
    } catch (e) {
      setError(e != null && typeof e === 'object' && 'message' in e ? String(e.message) : String(e))
    }
  }

  const doBackup = async () => {
    const dest = await openDialog({ directory: true, title: 'Choose backup destination' })
    if (typeof dest !== 'string') return
    await run(async () => {
      const r = await backupProject(activeProject.id, dest)
      return `Backed up to: ${r.backup_dir}${r.rotated.length > 0 ? ` (removed ${String(r.rotated.length)} old)` : ''}`
    })
  }

  const doArchive = async () => {
    const path = await saveDialog({
      defaultPath: `${activeProject.name}.zip`,
      filters: [{ name: 'ZIP', extensions: ['zip'] }],
      title: 'Export project archive',
    })
    if (typeof path !== 'string') return
    await run(async () => {
      const r = await exportProjectArchive(activeProject.id, path)
      return `Archive saved to: ${r.output_path}`
    })
  }

  const overlay: React.CSSProperties = {
    position: 'fixed',
    inset: 0,
    backgroundColor: 'rgba(0,0,0,0.4)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 60,
  }
  const modal: React.CSSProperties = {
    backgroundColor: 'var(--color-bg-primary)',
    border: '1px solid var(--color-border-default)',
    borderRadius: 'var(--radius-lg)',
    padding: '1.5rem',
    width: '100%',
    maxWidth: '380px',
    boxShadow: 'var(--shadow-lg)',
  }
  const btn: React.CSSProperties = {
    width: '100%',
    padding: '0.6rem 1rem',
    marginBottom: '0.5rem',
    textAlign: 'left',
    borderRadius: 'var(--radius-md)',
    cursor: 'pointer',
    fontSize: '0.875rem',
    border: '1px solid var(--color-border-default)',
    background: 'transparent',
    color: 'var(--color-text-primary)',
  }

  return (
    <div style={overlay} role="presentation" onClick={onClose}>
      <div
        style={modal}
        role="dialog"
        aria-modal="true"
        aria-labelledby="backup-title"
        onClick={(e) => {
          e.stopPropagation()
        }}
      >
        <h2 id="backup-title" style={{ margin: '0 0 1rem', fontSize: '1.125rem' }}>
          Backup & Export
        </h2>
        <button
          style={btn}
          onClick={() => {
            void doBackup()
          }}
        >
          💾 Back Up Project Now…
        </button>
        <button
          style={btn}
          onClick={() => {
            void doArchive()
          }}
        >
          📦 Export Project Archive (.zip)…
        </button>
        {status != null && (
          <p
            style={{
              fontSize: '0.8125rem',
              color: 'var(--color-success)',
              margin: '0.5rem 0 0',
              wordBreak: 'break-word',
            }}
          >
            {status}
          </p>
        )}
        {error != null && (
          <p
            role="alert"
            style={{ fontSize: '0.8125rem', color: 'var(--color-error)', margin: '0.5rem 0 0' }}
          >
            {error}
          </p>
        )}
        <div style={{ marginTop: '1rem', textAlign: 'right' }}>
          <button onClick={onClose} style={{ ...btn, width: 'auto', marginBottom: 0 }}>
            Close
          </button>
        </div>
      </div>
    </div>
  )
}
