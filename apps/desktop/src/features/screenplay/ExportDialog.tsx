import { useState, type SyntheticEvent } from 'react'
import { save as saveDialog } from '@tauri-apps/plugin-dialog'
import type { DocumentMetadata, ProjectMetadata } from '@framewright/shared-contracts'
import { exportFountainFile, exportPdf, exportTextFile } from '@/lib/tauri'
import { getActiveEditor } from './editorRegistry'

interface Props {
  project: ProjectMetadata
  document: DocumentMetadata
  onClose: () => void
}

type ExportFormat = 'pdf' | 'fountain' | 'text'

export function ExportDialog({ project, document: doc, onClose }: Props) {
  const [format, setFormat] = useState<ExportFormat>('pdf')
  const [title, setTitle] = useState(doc.name)
  const [writtenBy, setWrittenBy] = useState('Written by')
  const [author, setAuthor] = useState('')
  const [contact, setContact] = useState('')
  const [draftDate, setDraftDate] = useState('')
  const [outputPath, setOutputPath] = useState(`${doc.name}.pdf`)
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<{ pages: number; path: string } | null>(null)
  const [warnings, setWarnings] = useState<string[]>([])

  const pickPath = async () => {
    const ext = format === 'pdf' ? '.pdf' : format === 'fountain' ? '.fountain' : '.txt'
    const filters: { name: string; extensions: string[] }[] =
      format === 'pdf'
        ? [{ name: 'PDF', extensions: ['pdf'] }]
        : format === 'fountain'
          ? [{ name: 'Fountain', extensions: ['fountain', 'txt'] }]
          : [{ name: 'Text', extensions: ['txt'] }]
    const selected = await saveDialog({
      defaultPath: doc.name + ext,
      filters,
      title: 'Export screenplay',
    })
    if (typeof selected === 'string') {
      setOutputPath(selected)
    }
  }

  const handleSubmit = (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault()
    void doExport()
  }

  const doExport = async () => {
    const editor = getActiveEditor()
    if (editor == null) {
      setError('Editor is not open.')
      return
    }
    setExporting(true)
    setError(null)
    setSuccess(null)
    setWarnings([])
    try {
      if (format === 'pdf') {
        const result = await exportPdf({
          project_id: project.id,
          doc_id: doc.id,
          content_json: JSON.stringify(editor.getJSON()),
          title,
          written_by: writtenBy.trim() || 'Written by',
          author,
          contact,
          draft_date: draftDate,
          output_path: outputPath,
        })
        setSuccess({ pages: result.pages, path: result.output_path })
        if (result.warnings.length > 0) setWarnings(result.warnings)
      } else if (format === 'fountain') {
        const ext = '.fountain'
        const path = outputPath.endsWith(ext) ? outputPath : outputPath.replace(/\.\w+$/, '') + ext
        const result = await exportFountainFile({
          project_id: project.id,
          doc_id: doc.id,
          output_path: path,
          title,
          author,
          contact,
          draft_date: draftDate,
        })
        setSuccess({ pages: 0, path: result.output_path })
      } else {
        const ext = '.txt'
        const path = outputPath.endsWith(ext) ? outputPath : outputPath.replace(/\.\w+$/, '') + ext
        const result = await exportTextFile({
          project_id: project.id,
          doc_id: doc.id,
          output_path: path,
          title,
          author,
          contact,
          draft_date: draftDate,
        })
        setSuccess({ pages: 0, path: result.output_path })
      }
    } catch (err) {
      const msg =
        err != null && typeof err === 'object' && 'message' in err
          ? String(err.message)
          : String(err)
      setError(msg)
    } finally {
      setExporting(false)
    }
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
    maxWidth: '440px',
    boxShadow: 'var(--shadow-lg)',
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

  const formats: { id: ExportFormat; label: string }[] = [
    { id: 'pdf', label: 'PDF' },
    { id: 'fountain', label: 'Fountain' },
    { id: 'text', label: 'Plain Text' },
  ]

  return (
    <div style={overlay} role="presentation" onClick={onClose}>
      <div
        style={modal}
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-title"
        onClick={(e) => {
          e.stopPropagation()
        }}
      >
        <h2 id="export-title" style={{ margin: '0 0 1rem', fontSize: '1.125rem' }}>
          Export Screenplay
        </h2>

        {success != null ? (
          <div style={{ textAlign: 'center', padding: '1rem 0' }}>
            <p style={{ color: 'var(--color-success)', fontWeight: 600, margin: '0 0 0.5rem' }}>
              ✓ Exported{success.pages > 0 ? ` ${String(success.pages)} pages` : ''}
            </p>
            <p
              style={{
                fontSize: '0.75rem',
                color: 'var(--color-text-muted)',
                fontFamily: 'var(--font-family-mono)',
                wordBreak: 'break-all',
                margin: '0 0 1rem',
              }}
            >
              {success.path}
            </p>
            {warnings.map((w) => (
              <p
                key={w}
                style={{ fontSize: '0.75rem', color: 'var(--color-warning)', margin: '0.25rem 0' }}
              >
                {w}
              </p>
            ))}
            <button onClick={onClose} style={{ ...btn, marginTop: '0.5rem' }}>
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            {/* Format selector */}
            <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem' }}>
              {formats.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setFormat(f.id)
                  }}
                  style={{
                    flex: 1,
                    padding: '0.4rem',
                    fontSize: '0.8125rem',
                    border: `1.5px solid ${format === f.id ? 'var(--color-accent)' : 'var(--color-border-default)'}`,
                    borderRadius: 'var(--radius-md)',
                    background: format === f.id ? 'var(--color-accent-subtle)' : 'transparent',
                    color: format === f.id ? 'var(--color-accent)' : 'var(--color-text-secondary)',
                    cursor: 'pointer',
                    fontWeight: format === f.id ? 600 : 400,
                  }}
                  aria-pressed={format === f.id}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div style={{ marginBottom: '0.75rem' }}>
              <label htmlFor="exp-title" style={lbl}>
                Title
              </label>
              <input
                id="exp-title"
                style={inp}
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value)
                }}
                autoFocus
              />
            </div>
            {format === 'pdf' && (
              <div style={{ marginBottom: '0.75rem' }}>
                <label htmlFor="exp-by" style={lbl}>
                  Attribution line
                </label>
                <input
                  id="exp-by"
                  style={inp}
                  value={writtenBy}
                  onChange={(e) => {
                    setWrittenBy(e.target.value)
                  }}
                />
              </div>
            )}
            <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '0.75rem' }}>
              <div style={{ flex: 1 }}>
                <label htmlFor="exp-author" style={lbl}>
                  Author
                </label>
                <input
                  id="exp-author"
                  style={inp}
                  value={author}
                  onChange={(e) => {
                    setAuthor(e.target.value)
                  }}
                  placeholder="Your name"
                />
              </div>
              <div style={{ flex: 1 }}>
                <label htmlFor="exp-draft" style={lbl}>
                  Draft / Date
                </label>
                <input
                  id="exp-draft"
                  style={inp}
                  value={draftDate}
                  onChange={(e) => {
                    setDraftDate(e.target.value)
                  }}
                  placeholder="First draft · 2025"
                />
              </div>
            </div>
            {format === 'pdf' && (
              <div style={{ marginBottom: '0.75rem' }}>
                <label htmlFor="exp-contact" style={lbl}>
                  Contact (optional)
                </label>
                <textarea
                  id="exp-contact"
                  style={{ ...inp, minHeight: '3rem', resize: 'vertical' }}
                  value={contact}
                  onChange={(e) => {
                    setContact(e.target.value)
                  }}
                  placeholder={'email@example.com'}
                />
              </div>
            )}
            <div style={{ marginBottom: '1rem' }}>
              <label style={lbl}>Output</label>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <input
                  style={{ ...inp, flex: 1 }}
                  value={outputPath}
                  onChange={(e) => {
                    setOutputPath(e.target.value)
                  }}
                  aria-label="Output file path"
                />
                <button
                  type="button"
                  onClick={() => {
                    void pickPath()
                  }}
                  style={btn}
                >
                  Browse…
                </button>
              </div>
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
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
              <button type="button" onClick={onClose} style={btn}>
                Cancel
              </button>
              <button
                type="submit"
                disabled={exporting}
                style={{
                  ...btn,
                  backgroundColor: 'var(--color-accent)',
                  color: 'var(--color-text-on-accent)',
                  border: 'none',
                  fontWeight: 600,
                  cursor: exporting ? 'not-allowed' : 'pointer',
                }}
              >
                {exporting
                  ? 'Exporting…'
                  : `Export ${formats.find((f) => f.id === format)?.label ?? ''}`}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
