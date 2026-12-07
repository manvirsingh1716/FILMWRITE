import { useState } from 'react'
import { getActiveEditor } from './editorRegistry'
import type { ScreenplayElementName } from '@framewright/screenplay-editor'

interface MenuItem {
  label: string
  element: ScreenplayElementName
  shortcut: string
}

const ITEMS: MenuItem[] = [
  { label: 'Scene Heading', element: 'scene_heading', shortcut: 'Alt+1' },
  { label: 'Action', element: 'action', shortcut: 'Alt+2' },
  { label: 'Character', element: 'character', shortcut: 'Alt+3' },
  { label: 'Dialogue', element: 'dialogue', shortcut: 'Alt+4' },
  { label: 'Parenthetical', element: 'parenthetical', shortcut: 'Alt+5' },
  { label: 'Transition', element: 'transition', shortcut: 'Alt+6' },
  { label: 'Shot', element: 'shot', shortcut: 'Alt+7' },
  { label: 'Section Heading', element: 'section_heading', shortcut: 'Alt+8' },
]

/**
 * Dropdown menu for converting the current block's element type.
 * Rendered in the workspace topbar.
 */
export function ElementMenu() {
  const [open, setOpen] = useState(false)

  const convert = (element: ScreenplayElementName) => {
    getActiveEditor()?.commands.convertBlockTo(element)
    setOpen(false)
  }

  const btnStyle: React.CSSProperties = {
    padding: '0.25rem 0.625rem',
    fontSize: '0.75rem',
    border: '1px solid var(--color-border-default)',
    borderRadius: 'var(--radius-md)',
    background: 'transparent',
    color: 'var(--color-text-secondary)',
    cursor: 'pointer',
  }

  const menuStyle: React.CSSProperties = {
    position: 'absolute',
    top: '100%',
    left: 0,
    marginTop: '0.25rem',
    backgroundColor: 'var(--color-bg-primary)',
    border: '1px solid var(--color-border-default)',
    borderRadius: 'var(--radius-md)',
    boxShadow: 'var(--shadow-lg)',
    minWidth: '200px',
    zIndex: 50,
    padding: '0.25rem',
  }

  return (
    <div style={{ position: 'relative' }}>
      <button
        onClick={() => {
          setOpen((o) => !o)
        }}
        style={btnStyle}
        aria-haspopup="menu"
        aria-expanded={open}
        title="Change element type"
      >
        Element ▾
      </button>
      {open && (
        <div style={menuStyle} role="menu">
          {ITEMS.map((item) => (
            <button
              key={item.element}
              role="menuitem"
              onClick={() => {
                convert(item.element)
              }}
              style={{
                display: 'flex',
                width: '100%',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '1rem',
                padding: '0.375rem 0.625rem',
                fontSize: '0.8125rem',
                background: 'transparent',
                border: 'none',
                borderRadius: 'var(--radius-sm)',
                cursor: 'pointer',
                color: 'var(--color-text-primary)',
              }}
            >
              <span>{item.label}</span>
              <span style={{ fontSize: '0.6875rem', color: 'var(--color-text-muted)' }}>
                {item.shortcut}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
