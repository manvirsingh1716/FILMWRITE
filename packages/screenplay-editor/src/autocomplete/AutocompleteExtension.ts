import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from 'prosemirror-state'
import type { EditorState, Transaction } from 'prosemirror-state'
import type { EditorView } from 'prosemirror-view'
import type { CharacterSuggestion } from './suggest.js'
import { parseSceneHeading } from '../docScan.js'

// ─── Types ───────────────────────────────────────────────────────────────────

export interface AutocompleteState {
  active: boolean
  kind: 'character' | 'scene_heading' | null
  query: string
  items: CharacterSuggestion[] | string[]
  /** character suggestions OR location/time strings */
  itemKind: 'character' | 'location' | 'time'
  index: number
}

const INACTIVE_STATE: AutocompleteState = {
  active: false,
  kind: null,
  query: '',
  items: [],
  itemKind: 'character',
  index: 0,
}

export interface AutocompleteOptions {
  getCharacterSuggestions: (query: string) => CharacterSuggestion[]
  getLocationSuggestions: (query: string) => string[]
  getTimeSuggestions: (query: string) => string[]
}

interface AutocompleteMeta {
  /** Force the popup closed (Escape / after accepting) */
  forceInactive?: boolean
  /** Update the highlighted index (ArrowUp / ArrowDown) */
  index?: number
}

// ─── Plugin key (exported so React popups can read plugin state) ─────────────

export const autocompletePluginKey = new PluginKey<AutocompleteState>(
  'framewrightAutocomplete',
)

/** Read the current autocomplete state from an EditorState. */
export function getAutocompleteState(state: EditorState): AutocompleteState {
  return autocompletePluginKey.getState(state) ?? INACTIVE_STATE
}

// ─── Query computation ───────────────────────────────────────────────────────

/** Text of the caret's block from its start up to the caret. */
function textBeforeCaret(tr: Transaction): string {
  const { $from } = tr.selection
  return $from.parent.textBetween(0, $from.parentOffset, '\n', ' ')
}

function computeState(
  tr: Transaction,
  options: AutocompleteOptions,
): AutocompleteState {
  const sel = tr.selection
  if (!sel.empty) return INACTIVE_STATE

  const parentName = sel.$from.parent.type.name
  const query = textBeforeCaret(tr)

  if (parentName === 'character') {
    if (query.trim().length === 0) return INACTIVE_STATE
    const items = options.getCharacterSuggestions(query)
    if (items.length === 0) return INACTIVE_STATE
    return {
      active: true,
      kind: 'character',
      query,
      items,
      itemKind: 'character',
      index: 0,
    }
  }

  if (parentName === 'scene_heading') {
    if (query.trim().length === 0) return INACTIVE_STATE
    const parts = parseSceneHeading(query)

    // Time-of-day mode: text already contains a " - " separator
    const dashIdx = query.toUpperCase().lastIndexOf(' - ')
    if (dashIdx !== -1) {
      const timeQuery = query.slice(dashIdx + 3)
      const times = options.getTimeSuggestions(timeQuery)
      if (times.length === 0) return INACTIVE_STATE
      return {
        active: true,
        kind: 'scene_heading',
        query,
        items: times,
        itemKind: 'time',
        index: 0,
      }
    }

    // Location mode
    const locQuery = parts.location
    const locations =
      locQuery.length > 0
        ? options.getLocationSuggestions(locQuery)
        : options.getLocationSuggestions('')
    if (locations.length === 0) return INACTIVE_STATE
    return {
      active: true,
      kind: 'scene_heading',
      query,
      items: locations,
      itemKind: 'location',
      index: 0,
    }
  }

  return INACTIVE_STATE
}

// ─── Acceptance ───────────────────────────────────────────────────────────────

/** Replace the whole inline content of the caret's block with `text`. */
function replaceBlockText(view: EditorView, text: string): void {
  const { state } = view
  const { $from } = state.selection
  const blockStart = $from.before(1)
  const parent = $from.parent
  const from = blockStart + 1
  const to = blockStart + 1 + parent.content.size
  const tr = state.tr
    .insertText(text, from, to)
    .setMeta(autocompletePluginKey, { forceInactive: true } satisfies AutocompleteMeta)
  view.dispatch(tr)
}

/** Build the completed string for the selected suggestion item. */
function completionText(state: AutocompleteState, item: string | CharacterSuggestion): string {
  if (state.itemKind === 'character') return (item as CharacterSuggestion).label

  const parts = parseSceneHeading(state.query)
  const prefix = parts.prefix ? `${parts.prefix} ` : ''
  const location = parts.location

  if (state.itemKind === 'location') {
    return `${prefix}${item as string}`
  }
  // time
  return `${prefix}${location} - ${item as string}`
}

// ─── Extension ────────────────────────────────────────────────────────────────

export const AutocompleteExtension = Extension.create<AutocompleteOptions>({
  name: 'framewrightAutocomplete',

  // Higher priority than the element extensions (default 100) so this
  // plugin's handleKeyDown runs BEFORE the Enter/Tab element transitions
  // consume those keys while suggestions are showing.
  priority: 1000,

  addOptions() {
    return {
      getCharacterSuggestions: () => [],
      getLocationSuggestions: () => [],
      getTimeSuggestions: () => [],
    }
  },

  addProseMirrorPlugins() {
    const options = this.options

    return [
      new Plugin<AutocompleteState>({
        key: autocompletePluginKey,

        state: {
          init(): AutocompleteState {
            return INACTIVE_STATE
          },

          apply(tr, prev): AutocompleteState {
            const meta = tr.getMeta(autocompletePluginKey) as
              | AutocompleteMeta
              | undefined

            if (meta?.forceInactive) return INACTIVE_STATE

            if (meta && typeof meta.index === 'number') {
              return { ...prev, index: meta.index }
            }

            // Recompute only when the doc or selection actually moved
            if (!tr.docChanged && !tr.selectionSet && !tr.storedMarksSet) {
              return prev
            }

            const next = computeState(tr, options)
            // Keep index in range when the item list shrank
            const index = next.index
            const maxIndex = Math.max(0, next.items.length - 1)
            return { ...next, index: Math.min(index, maxIndex) }
          },
        },

        props: {
          handleKeyDown(view, event): boolean {
            const state = autocompletePluginKey.getState(view.state)
            if (state == null || !state.active || state.items.length === 0) {
              return false
            }

            const length = state.items.length

            if (event.key === 'ArrowDown') {
              const next = (state.index + 1) % length
              view.dispatch(
                view.state.tr.setMeta(autocompletePluginKey, {
                  index: next,
                } satisfies AutocompleteMeta),
              )
              return true
            }

            if (event.key === 'ArrowUp') {
              const next = (state.index - 1 + length) % length
              view.dispatch(
                view.state.tr.setMeta(autocompletePluginKey, {
                  index: next,
                } satisfies AutocompleteMeta),
              )
              return true
            }

            if (event.key === 'Escape') {
              view.dispatch(
                view.state.tr.setMeta(autocompletePluginKey, {
                  forceInactive: true,
                } satisfies AutocompleteMeta),
              )
              return true
            }

            if (event.key === 'Enter' || event.key === 'Tab') {
              const item = state.items[state.index]
              if (item == null) return false
              replaceBlockText(view, completionText(state, item))
              return true
            }

            // Any other key: typing continues; the next transaction's
            // apply() recomputes (and likely deactivates). Don't consume.
            return false
          },
        },
      }),
    ]
  },
})
