import { useEffect } from 'react'

/** Full-screen settings overlay with theme toggle and shortcut reference. */
export function SettingsScreen({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', h)
    return () => {
      window.removeEventListener('keydown', h)
    }
  }, [onClose])

  const overlay: React.CSSProperties = {
    position: 'fixed',
    inset: 0,
    backgroundColor: 'var(--color-bg-primary)',
    zIndex: 70,
    overflow: 'auto',
    padding: '2rem',
  }
  const section: React.CSSProperties = { maxWidth: '560px', margin: '0 auto' }
  const h2style: React.CSSProperties = {
    fontSize: '1rem',
    fontWeight: 700,
    margin: '1.5rem 0 0.5rem',
    color: 'var(--color-text-primary)',
    borderBottom: '1px solid var(--color-border-default)',
    paddingBottom: '0.4rem',
  }
  const row: React.CSSProperties = {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '0.4rem 0',
    fontSize: '0.875rem',
    color: 'var(--color-text-primary)',
  }
  const kbd: React.CSSProperties = {
    fontFamily: 'var(--font-family-mono)',
    fontSize: '0.75rem',
    backgroundColor: 'var(--color-bg-secondary)',
    border: '1px solid var(--color-border-default)',
    borderRadius: 'var(--radius-sm)',
    padding: '0.1rem 0.4rem',
    color: 'var(--color-text-muted)',
  }

  const currentTheme = (): 'light' | 'dark' =>
    document.documentElement.classList.contains('dark') ? 'dark' : 'light'

  const setTheme = (t: 'light' | 'dark') => {
    document.documentElement.classList.toggle('dark', t === 'dark')
    localStorage.setItem('fw-theme', t)
  }

  const shortcuts = [
    ['Ctrl/Cmd + F', 'Find in document'],
    ['Ctrl/Cmd + H', 'Find and replace'],
    ['Ctrl/Cmd + Shift + F', 'Toggle focus mode'],
    ['Ctrl/Cmd + Z', 'Undo'],
    ['Ctrl/Cmd + Shift + Z', 'Redo'],
    ['Tab', 'Convert element type'],
    ['Shift + Enter', 'Soft break within element'],
    ['Alt + 1–8', 'Set element type (Heading→Section)'],
  ]

  const transitions = [
    ['Scene Heading → Enter', 'Action'],
    ['Action → Tab', 'Character'],
    ['Character → Enter', 'Dialogue'],
    ['Dialogue → Enter', 'Character'],
    ['Dialogue → Tab', 'Action'],
    ['Parenthetical → Enter', 'Dialogue'],
    ['Transition → Enter', 'Scene Heading'],
  ]

  return (
    <div style={overlay} role="dialog" aria-modal="true" aria-labelledby="settings-title">
      <div style={section}>
        <div style={{ display: 'flex', alignItems: 'center', marginBottom: '1.5rem' }}>
          <h1 id="settings-title" style={{ margin: 0, fontSize: '1.5rem', fontWeight: 700 }}>
            Settings
          </h1>
          <button
            onClick={onClose}
            style={{
              marginLeft: 'auto',
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              fontSize: '1.25rem',
              color: 'var(--color-text-muted)',
            }}
            aria-label="Close settings"
          >
            ✕
          </button>
        </div>

        <h2 style={h2style}>Appearance</h2>
        <div style={row}>
          <span>Theme</span>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            {(['light', 'dark'] as const).map((t) => (
              <button
                key={t}
                onClick={() => {
                  setTheme(t)
                }}
                style={{
                  padding: '0.3rem 0.75rem',
                  fontSize: '0.8125rem',
                  borderRadius: 'var(--radius-md)',
                  border: `1.5px solid ${currentTheme() === t ? 'var(--color-accent)' : 'var(--color-border-default)'}`,
                  background: currentTheme() === t ? 'var(--color-accent-subtle)' : 'transparent',
                  color:
                    currentTheme() === t ? 'var(--color-accent)' : 'var(--color-text-secondary)',
                  cursor: 'pointer',
                  fontWeight: currentTheme() === t ? 600 : 400,
                }}
                aria-pressed={currentTheme() === t}
              >
                {t === 'light' ? '☀ Light' : '☽ Dark'}
              </button>
            ))}
          </div>
        </div>

        <h2 style={h2style}>Keyboard Shortcuts</h2>
        {shortcuts.map(([k, v]) => (
          <div key={k} style={row}>
            <span style={{ color: 'var(--color-text-secondary)' }}>{v}</span>
            <span style={kbd}>{k}</span>
          </div>
        ))}

        <h2 style={h2style}>Element Keyboard Flow</h2>
        {transitions.map(([from, to]) => (
          <div key={from} style={row}>
            <span style={{ color: 'var(--color-text-secondary)' }}>{from}</span>
            <span style={{ ...kbd, color: 'var(--color-accent)' }}>→ {to}</span>
          </div>
        ))}

        <h2 style={h2style}>About</h2>
        <div
          style={{ fontSize: '0.875rem', color: 'var(--color-text-secondary)', lineHeight: 1.7 }}
        >
          <p style={{ margin: '0 0 0.25rem' }}>
            <strong style={{ color: 'var(--color-text-primary)' }}>FRAMEWRIGHT</strong> —
            Professional Screenplay Writer
          </p>
          <p style={{ margin: '0 0 0.25rem' }}>Version 0.1.0 · Phase 1</p>
          <p style={{ margin: 0 }}>
            Tauri 2 · React 19 · Rust · SQLite · Courier Prime (SIL OFL 1.1)
          </p>
        </div>
      </div>
    </div>
  )
}
