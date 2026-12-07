import { useState } from 'react'
import { open as openDialog } from '@tauri-apps/plugin-dialog'
import type { ProjectMetadata, ImportResult } from '@framewright/shared-contracts'
import { importFountainFile, importTextFile } from '@/lib/tauri'
import { useProjectStore } from '@/stores'

interface Props {
  project: ProjectMetadata
  onClose: () => void
}

export function ImportDialog({ project, onClose }: Props) {
  const { setActiveDocument } = useProjectStore()
  const [filePath, setFilePath] = useState('')
  const [docName, setDocName] = useState('')
  const [importType, setImportType] = useState<'fountain' | 'text'>('fountain')
  const [importing, setImporting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<ImportResult | null>(null)

  const pickFile = async () => {
    const selected = await openDialog({
      multiple: false,
      title: 'Import screenplay file',
      filters:
        importType === 'fountain'
          ? [{ name: 'Fountain', extensions: ['fountain', 'txt'] }]
          : [{ name: 'Text', extensions: ['txt'] }],
    })
    if (typeof selected === 'string') {
      setFilePath(selected)
      if (docName === '') {
        const stem =
          selected
            .split('/')
            .pop()
            ?.replace(/\.\w+$/, '') ?? ''
        setDocName(stem)
      }
    }
  }

  const doImport = async () => {
    if (!filePath.trim()) {
      setError('Please select a file.')
      return
    }
    setImporting(true)
    setError(null)
    try {
      const fn = importType === 'fountain' ? importFountainFile : importTextFile
      const res = await fn({
        project_id: project.id,
        file_path: filePath,
        document_name: docName.trim(),
      })
      setResult(res)
    } catch (err) {
      const msg =
        err != null && typeof err === 'object' && 'message' in err
          ? String(err.message)
          : String(err)
      setError(msg)
    } finally {
      setImporting(false)
    }
  }

  const handleKeep = () => {
    if (result?.document != null) setActiveDocument(result.document)
    onClose()
  }

  const overlay: React.CSSProperties = {
    position: 'fixed',
    inset: 0,
    backgroundColor: 'rgba(0,0,0,0.5)',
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
    maxWidth: '480px',
    boxShadow: 'var(--shadow-lg)',
    maxHeight: '80vh',
    overflowY: 'auto',
  }
  const lbl: React.CSSProperties = {
    display: 'block',
    fontSize: '0.75rem',
    fontWeight: 500,
    marginBottom: '0.25rem',
    color: 'var(--color-text-secondary)',
  }
  const inp: React.CSSProperties = {
    width: '100%',
    padding: '0.4rem 0.6rem',
    backgroundColor: 'var(--color-bg-secondary)',
    border: '1px solid var(--color-border-default)',
    borderRadius: 'var(--radius-md)',
    color: 'var(--color-text-primary)',
    fontSize: '0.875rem',
    boxSizing: 'border-box',
  }
  const btn: React.CSSProperties = {
    padding: '0.45rem 1rem',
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
        aria-labelledby="import-title"
        onClick={(e) => {
          e.stopPropagation()
        }}
      >
        <h2 id="import-title" style={{ margin: '0 0 1rem', fontSize: '1.125rem' }}>
          Import Screenplay
        </h2>

        {result != null ? (
          <div>
            <p style={{ marginTop: 0, fontWeight: 600 }}>Import complete</p>
            <table
              style={{
                width: '100%',
                fontSize: '0.8125rem',
                borderCollapse: 'collapse',
                marginBottom: '1rem',
              }}
            >
              <tbody>
                {Object.entries(result.element_counts).map(([k, v]) =>
                  v > 0 ? (
                    <tr key={k}>
                      <td
                        style={{
                          padding: '0.2rem 0.5rem 0.2rem 0',
                          color: 'var(--color-text-muted)',
                          textTransform: 'capitalize',
                        }}
                      >
                        {k.replace(/_/g, ' ')}
                      </td>
                      <td style={{ padding: '0.2rem 0', fontWeight: 600 }}>{String(v)}</td>
                    </tr>
                  ) : null,
                )}
              </tbody>
            </table>
            {result.warnings.length > 0 && (
              <details style={{ marginBottom: '1rem' }}>
                <summary
                  style={{
                    fontSize: '0.8125rem',
                    cursor: 'pointer',
                    color: 'var(--color-warning)',
                  }}
                >
                  {String(result.warnings.length)} warning{result.warnings.length !== 1 ? 's' : ''}
                </summary>
                <ul style={{ margin: '0.5rem 0 0', padding: '0 0 0 1.25rem', fontSize: '0.75rem' }}>
                  {result.warnings.map((w, i) => (
                    <li
                      key={i}
                      style={{ marginBottom: '0.25rem', color: 'var(--color-text-secondary)' }}
                    >
                      <span
                        style={{
                          color: 'var(--color-text-muted)',
                          fontFamily: 'var(--font-family-mono)',
                        }}
                      >
                        L{String(w.line)}
                      </span>{' '}
                      {w.message}
                    </li>
                  ))}
                </ul>
              </details>
            )}
            <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
              <button onClick={onClose} style={btn}>
                Discard
              </button>
              <button
                onClick={handleKeep}
                style={{
                  ...btn,
                  backgroundColor: 'var(--color-accent)',
                  color: 'var(--color-text-on-accent)',
                  border: 'none',
                  fontWeight: 600,
                }}
              >
                Open Document
              </button>
            </div>
          </div>
        ) : (
          <div>
            <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem' }}>
              {(['fountain', 'text'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setImportType(t)
                  }}
                  style={{
                    flex: 1,
                    padding: '0.4rem',
                    fontSize: '0.8125rem',
                    border: `1.5px solid ${importType === t ? 'var(--color-accent)' : 'var(--color-border-default)'}`,
                    borderRadius: 'var(--radius-md)',
                    background: importType === t ? 'var(--color-accent-subtle)' : 'transparent',
                    color: importType === t ? 'var(--color-accent)' : 'var(--color-text-secondary)',
                    cursor: 'pointer',
                    fontWeight: importType === t ? 600 : 400,
                  }}
                  aria-pressed={importType === t}
                >
                  {t === 'fountain' ? 'Fountain (.fountain)' : 'Plain Text (.txt)'}
                </button>
              ))}
            </div>
            <div style={{ marginBottom: '0.75rem' }}>
              <label style={lbl}>File</label>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <input
                  style={{ ...inp, flex: 1 }}
                  value={filePath}
                  readOnly
                  placeholder="Select a file…"
                  aria-label="File path"
                />
                <button
                  type="button"
                  onClick={() => {
                    void pickFile()
                  }}
                  style={btn}
                >
                  Browse…
                </button>
              </div>
            </div>
            <div style={{ marginBottom: '1rem' }}>
              <label htmlFor="imp-name" style={lbl}>
                Document name
              </label>
              <input
                id="imp-name"
                style={inp}
                value={docName}
                onChange={(e) => {
                  setDocName(e.target.value)
                }}
                placeholder="Screenplay title"
              />
            </div>
            {error != null && (
              <p
                role="alert"
                style={{
                  color: 'var(--color-error)',
                  fontSize: '0.8125rem',
                  marginBottom: '0.75rem',
                }}
              >
                {error}
              </p>
            )}
            <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
              <button onClick={onClose} style={btn}>
                Cancel
              </button>
              <button
                onClick={() => {
                  void doImport()
                }}
                disabled={importing}
                style={{
                  ...btn,
                  backgroundColor: 'var(--color-accent)',
                  color: 'var(--color-text-on-accent)',
                  border: 'none',
                  fontWeight: 600,
                  cursor: importing ? 'not-allowed' : 'pointer',
                }}
              >
                {importing ? 'Importing…' : 'Import'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
