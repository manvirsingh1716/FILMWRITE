import { useState } from 'react'
import { open as openDir, save as saveFile } from '@tauri-apps/plugin-dialog'
import { backupProject, exportProjectArchive } from '@/lib/tauri'
import { useProjectStore } from '@/stores'

export function BackupPanel({ onClose }: { onClose: () => void }) {
  const { activeProject } = useProjectStore()
  const [status, setStatus] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (activeProject == null) return null

  const run = async (fn: () => Promise<string>) => {
    setBusy(true)
    setStatus(null)
    setError(null)
    try {
      setStatus(await fn())
    } catch (e) {
      const msg =
        e != null && typeof e === 'object' && 'message' in e
          ? String((e as { message: unknown }).message)
          : String(e)
      setError(msg)
    } finally {
      setBusy(false)
    }
  }

  const doBackup = async () => {
    const dest = await openDir({ directory: true, title: 'Choose backup destination' })
    if (typeof dest !== 'string') return
    await run(async () => {
      const r = await backupProject(activeProject.id, dest)
      return `Backed up to: ${r.backup_dir}${r.rotated.length > 0 ? ` (removed ${String(r.rotated.length)} old)` : ''}`
    })
  }

  const doArchive = async () => {
    const path = await saveFile({
      defaultPath: `${activeProject.name}.zip`,
      filters: [{ name: 'ZIP archive', extensions: ['zip'] }],
      title: 'Export project archive',
    })
    if (typeof path !== 'string') return
    await run(async () => {
      const r = await exportProjectArchive(activeProject.id, path)
      return `Archive saved: ${r.output_path}`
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
  const actionBtn: React.CSSProperties = {
    width: '100%',
    padding: '0.6rem 1rem',
    marginBottom: '0.5rem',
    textAlign: 'left',
    borderRadius: 'var(--radius-md)',
    cursor: busy ? 'not-allowed' : 'pointer',
    fontSize: '0.875rem',
    border: '1px solid var(--color-border-default)',
    background: 'transparent',
    color: busy ? 'var(--color-text-muted)' : 'var(--color-text-primary)',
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
          Backup &amp; Export
        </h2>

        <button
          style={actionBtn}
          disabled={busy}
          onClick={() => {
            void doBackup()
          }}
        >
          💾 Back Up Project Now…
        </button>
        <button
          style={actionBtn}
          disabled={busy}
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
              margin: '0.75rem 0 0',
              wordBreak: 'break-word',
            }}
          >
            ✓ {status}
          </p>
        )}
        {error != null && (
          <p
            role="alert"
            style={{ fontSize: '0.8125rem', color: 'var(--color-error)', margin: '0.75rem 0 0' }}
          >
            {error}
          </p>
        )}

        <div style={{ marginTop: '1.25rem', textAlign: 'right' }}>
          <button
            onClick={onClose}
            style={{
              padding: '0.4rem 1rem',
              borderRadius: 'var(--radius-md)',
              cursor: 'pointer',
              fontSize: '0.875rem',
              border: '1px solid var(--color-border-default)',
              background: 'transparent',
              color: 'var(--color-text-primary)',
            }}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  )
}
