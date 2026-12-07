import { useEffect, useState } from 'react'
import type { Editor } from '@tiptap/core'
import { getAutocompleteState } from '@framewright/screenplay-editor'

/**
 * Renders the autocomplete popup below the caret when the
 * autocomplete plugin has active suggestions.
 * Reads plugin state on every editor transaction (cheap).
 */
export function AutocompletePopup({ editor }: { editor: Editor }) {
  const [, setTick] = useState(0)

  useEffect(() => {
    const r = () => { setTick((t) => t + 1); }
    editor.on('transaction', r)
    return () => {
      editor.off('transaction', r)
    }
  }, [editor])

  const state = getAutocompleteState(editor.state)

  if (!state.active || state.items.length === 0) return null

  // Position under the caret
  let top = 100
  let left = 100
  try {
    const coords = editor.view.coordsAtPos(editor.state.selection.from)
    top = coords.bottom + 4
    left = coords.left
  } catch {
    return null
  }

  const items = state.items

  return (
    <div className="fr-autocomplete-popup" style={{ top, left }} role="listbox">
      <div className="fr-autocomplete-hint">
        {state.itemKind === 'character'
          ? 'Characters'
          : state.itemKind === 'location'
            ? 'Locations'
            : 'Time'}
      </div>
      {items.map((item, i) => {
        const label =
          typeof item === 'string' ? item : (item).label
        return (
          <div
            key={`${label}-${String(i)}`}
            className="fr-autocomplete-item"
            data-selected={i === state.index}
            role="option"
            aria-selected={i === state.index}
          >
            {label}
          </div>
        )
      })}
      <div className="fr-autocomplete-hint">↑↓ navigate · Enter select · Esc close</div>
    </div>
  )
}
