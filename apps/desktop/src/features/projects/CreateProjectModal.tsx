import { useRef, useState } from 'react'
import { open as openDialog } from '@tauri-apps/plugin-dialog'
import { useCreateProject } from './hooks'

interface Props {
  onClose: () => void
}

export function CreateProjectModal({ onClose }: Props) {
  const [name, setName] = useState('')
  const [location, setLocation] = useState('')
  const [nameError, setNameError] = useState<string | null>(null)
  const [locationError, setLocationError] = useState<string | null>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const createMutation = useCreateProject()

  const validate = (): boolean => {
    let valid = true
    if (!name.trim()) {
      setNameError('Project name is required')
      valid = false
    } else {
      setNameError(null)
    }
    if (!location.trim()) {
      setLocationError('Please choose a location')
      valid = false
    } else {
      setLocationError(null)
    }
    return valid
  }

  const handlePickLocation = async () => {
    const selected = await openDialog({
      directory: true,
      multiple: false,
      title: 'Choose project location',
    })
    if (typeof selected === 'string') {
      setLocation(selected)
      setLocationError(null)
    }
  }

  const handleSubmit = (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!validate()) return
    createMutation.mutate(
      { name: name.trim(), location_path: location.trim() },
      { onSuccess: onClose, onError: () => {} },
    )
  }

  const overlayStyle: React.CSSProperties = {
    position: 'fixed',
    inset: 0,
    backgroundColor: 'rgba(0,0,0,0.5)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 50,
  }

  const modalStyle: React.CSSProperties = {
    backgroundColor: 'var(--color-bg-primary)',
    border: '1px solid var(--color-border-default)',
    borderRadius: 'var(--radius-lg)',
    padding: '2rem',
    width: '100%',
    maxWidth: '480px',
    boxShadow: 'var(--shadow-lg)',
  }

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '0.5rem 0.75rem',
    backgroundColor: 'var(--color-bg-secondary)',
    border: '1px solid var(--color-border-default)',
    borderRadius: 'var(--radius-md)',
    color: 'var(--color-text-primary)',
    fontSize: '1rem',
    boxSizing: 'border-box',
  }

  const errorStyle: React.CSSProperties = {
    color: 'var(--color-error)',
    fontSize: '0.75rem',
    marginTop: '0.25rem',
  }

  return (
    <div style={overlayStyle} role="presentation" onClick={onClose}>
      <div
        style={modalStyle}
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-project-title"
        onClick={(e) => {
          e.stopPropagation()
        }}
        ref={dialogRef as unknown as React.RefObject<HTMLDivElement>}
      >
        <h2
          id="create-project-title"
          style={{ marginTop: 0, marginBottom: '1.5rem', fontSize: '1.25rem' }}
        >
          New Project
        </h2>

        <form onSubmit={handleSubmit} noValidate>
          <div style={{ marginBottom: '1rem' }}>
            <label
              htmlFor="project-name"
              style={{
                display: 'block',
                marginBottom: '0.375rem',
                fontSize: '0.875rem',
                fontWeight: 500,
              }}
            >
              Project Name
            </label>
            <input
              id="project-name"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value)
              }}
              placeholder="My Feature Film"
              style={inputStyle}
              autoFocus
              maxLength={200}
            />
            {nameError && (
              <p style={errorStyle} role="alert">
                {nameError}
              </p>
            )}
          </div>

          <div style={{ marginBottom: '1.5rem' }}>
            <label
              style={{
                display: 'block',
                marginBottom: '0.375rem',
                fontSize: '0.875rem',
                fontWeight: 500,
              }}
            >
              Location
            </label>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <input
                type="text"
                value={location}
                readOnly
                placeholder="Choose a folder…"
                style={{ ...inputStyle, flex: 1, cursor: 'default' }}
                aria-label="Selected location"
              />
              <button
                type="button"
                onClick={() => {
                  void handlePickLocation()
                }}
                style={{
                  padding: '0.5rem 1rem',
                  backgroundColor: 'var(--color-bg-tertiary)',
                  border: '1px solid var(--color-border-default)',
                  borderRadius: 'var(--radius-md)',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  color: 'var(--color-text-primary)',
                }}
              >
                Browse…
              </button>
            </div>
            {locationError && (
              <p style={errorStyle} role="alert">
                {locationError}
              </p>
            )}
          </div>

          {createMutation.error && (
            <p style={{ ...errorStyle, marginBottom: '1rem' }} role="alert">
              {String(createMutation.error)}
            </p>
          )}

          <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
            <button
              type="button"
              onClick={onClose}
              style={{
                padding: '0.5rem 1.25rem',
                backgroundColor: 'transparent',
                border: '1px solid var(--color-border-default)',
                borderRadius: 'var(--radius-md)',
                cursor: 'pointer',
                color: 'var(--color-text-primary)',
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={createMutation.isPending}
              style={{
                padding: '0.5rem 1.25rem',
                backgroundColor: 'var(--color-accent)',
                color: 'var(--color-text-on-accent)',
                border: 'none',
                borderRadius: 'var(--radius-md)',
                cursor: createMutation.isPending ? 'not-allowed' : 'pointer',
                fontWeight: 600,
              }}
            >
              {createMutation.isPending ? 'Creating…' : 'Create Project'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
