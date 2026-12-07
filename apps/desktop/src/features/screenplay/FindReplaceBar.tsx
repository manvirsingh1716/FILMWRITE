import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { getActiveEditor } from './editorRegistry'
import { useProjectStore } from '@/stores'

/**
 * Find and replace bar. Ctrl/Cmd+F opens find, Ctrl/Cmd+H opens find+replace.
 * Rendered by WorkspaceShell when store.findReplaceVisible is true.
 */
export function FindReplaceBar() {
  const { findReplaceVisible, findReplaceMode, setFindReplaceVisible, setFindReplaceMode } =
    useProjectStore()
  const [query, setQuery] = useState('')
  const [replacement, setReplacement] = useState('')
  const [matchInfo, setMatchInfo] = useState('')
  const [queryVersion, setQueryVersion] = useState(0)
  const findInputRef = useRef<HTMLInputElement>(null)

  // Focus the input when opened
  useEffect(() => {
    if (findReplaceVisible) findInputRef.current?.focus()
  }, [findReplaceVisible, findReplaceMode])

  // Push query to editor (debounced by React batching)
  useEffect(() => {
    const editor = getActiveEditor()
    if (editor == null) return
    editor.commands.setFindQuery(query)
    // Read back match count after applying
    // The plugin state updates synchronously on the next transaction; poll via timeout
    const t = setTimeout(() => {
      setMatchInfo(query.length > 0 ? 'searching…' : '')
    }, 0)
    return () => {
      clearTimeout(t)
    }
  }, [query, queryVersion])

  // Listen for match updates
  useEffect(() => {
    const editor = getActiveEditor()
    if (editor == null) return
    const listener = () => {
      // Plugin state is on editor.state
      setMatchInfo('')
    }
    editor.on('transaction', listener)
    return () => {
      editor.off('transaction', listener)
    }
  }, [])

  if (!findReplaceVisible) return null

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      getActiveEditor()?.commands.findNext()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      const editor = getActiveEditor()
      editor?.commands.clearFind()
      setFindReplaceVisible(false)
      editor?.commands.focus()
    }
  }

  const barStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
    padding: '0.5rem 1rem',
    borderBottom: '1px solid var(--color-border-default)',
    backgroundColor: 'var(--color-bg-secondary)',
  }

  const inputStyle: React.CSSProperties = {
    padding: '0.375rem 0.625rem',
    fontSize: '0.8125rem',
    border: '1px solid var(--color-border-default)',
    borderRadius: 'var(--radius-md)',
    backgroundColor: 'var(--color-bg-primary)',
    color: 'var(--color-text-primary)',
    width: findReplaceMode === 'replace' ? 200 : 260,
    outline: 'none',
  }

  const btnStyle: React.CSSProperties = {
    padding: '0.375rem 0.75rem',
    fontSize: '0.8125rem',
    border: '1px solid var(--color-border-default)',
    borderRadius: 'var(--radius-md)',
    background: 'transparent',
    color: 'var(--color-text-primary)',
    cursor: 'pointer',
  }

  return (
    <div style={barStyle} data-testid="find-replace-bar">
      <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>Find</span>
      <input
        ref={findInputRef}
        type="text"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setQueryVersion((v) => v + 1)
        }}
        onKeyDown={handleKeyDown}
        placeholder="Search screenplay…"
        style={inputStyle}
        aria-label="Find text"
      />
      <button
        onClick={() => {
          getActiveEditor()?.commands.findPrev()
        }}
        style={btnStyle}
        aria-label="Previous match"
      >
        ↑
      </button>
      <button
        onClick={() => {
          getActiveEditor()?.commands.findNext()
        }}
        style={btnStyle}
        aria-label="Next match"
      >
        ↓
      </button>
      {matchInfo && (
        <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>{matchInfo}</span>
      )}

      {findReplaceMode === 'replace' && (
        <>
          <span
            style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginLeft: '0.5rem' }}
          >
            Replace
          </span>
          <input
            type="text"
            value={replacement}
            onChange={(e) => {
              setReplacement(e.target.value)
            }}
            placeholder="Replacement…"
            style={inputStyle}
            aria-label="Replacement text"
          />
          <button
            onClick={() => {
              getActiveEditor()?.commands.replaceCurrentMatch(replacement)
              setQueryVersion((v) => v + 1)
            }}
            style={btnStyle}
          >
            Replace
          </button>
          <button
            onClick={() => {
              getActiveEditor()?.commands.replaceAllMatches(replacement)
              setQueryVersion((v) => v + 1)
            }}
            style={btnStyle}
          >
            All
          </button>
        </>
      )}

      <button
        onClick={() => {
          if (findReplaceMode === 'find') {
            setFindReplaceMode('replace')
            // Re-focus so replace input is reachable
            setTimeout(() => findInputRef.current?.focus(), 0)
          } else {
            setFindReplaceMode('find')
          }
        }}
        style={{ ...btnStyle, marginLeft: 'auto' }}
        aria-label="Toggle replace mode"
      >
        {findReplaceMode === 'find' ? '⊕ Replace' : '− Replace'}
      </button>
      <button
        onClick={() => {
          const editor = getActiveEditor()
          editor?.commands.clearFind()
          setFindReplaceVisible(false)
          editor?.commands.focus()
        }}
        style={btnStyle}
        aria-label="Close find bar"
      >
        ✕
      </button>
    </div>
  )
}
