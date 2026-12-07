import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from 'prosemirror-state'
import { Decoration, DecorationSet } from 'prosemirror-view'
import type { EditorState, Transaction } from 'prosemirror-state'
import type { Node as PMNode } from 'prosemirror-model'

export interface FindMatch {
  from: number
  to: number
}

export interface FindReplacePluginState {
  query: string
  caseSensitive: boolean
  matches: FindMatch[]
  activeIndex: number
}

interface FindReplaceMeta {
  type: 'query' | 'next' | 'prev' | 'clear' | 'refresh'
  value?: string
}

export const findReplacePluginKey = new PluginKey<FindReplacePluginState>('framewrightFindReplace')

const EMPTY: FindReplacePluginState = {
  query: '',
  caseSensitive: false,
  matches: [],
  activeIndex: -1,
}

function scanMatches(state: EditorState, query: string, caseSensitive: boolean): FindMatch[] {
  const matches: FindMatch[] = []
  if (query.length === 0) return matches
  const needle = caseSensitive ? query : query.toLowerCase()

  state.doc.descendants((node: PMNode, pos: number) => {
    if (node.isText && node.text != null) {
      const haystack = caseSensitive ? node.text : node.text.toLowerCase()
      let idx = haystack.indexOf(needle)
      while (idx !== -1) {
        matches.push({ from: pos + idx, to: pos + idx + query.length })
        idx = haystack.indexOf(needle, idx + query.length)
      }
    }
    return true
  })
  return matches
}

function buildDecorations(state: EditorState, pluginState: FindReplacePluginState): DecorationSet {
  const decos: Decoration[] = []
  pluginState.matches.forEach((m: FindMatch, i: number) => {
    decos.push(
      Decoration.inline(m.from, m.to, {
        class:
          i === pluginState.activeIndex ? 'fr-find-match fr-find-match-active' : 'fr-find-match',
      }),
    )
  })
  return DecorationSet.create(state.doc, decos)
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    findReplace: {
      setFindQuery: (query: string) => ReturnType
      findNext: () => ReturnType
      findPrev: () => ReturnType
      clearFind: () => ReturnType
      replaceCurrentMatch: (replacement: string) => ReturnType
      replaceAllMatches: (replacement: string) => ReturnType
    }
  }
}

export const FindReplaceExtension = Extension.create({
  name: 'findReplace',

  addCommands() {
    return {
      setFindQuery:
        (query: string) =>
        ({
          tr,
          dispatch,
        }: {
          tr: Transaction
          dispatch: ((args: unknown) => void) | undefined
        }) => {
          if (dispatch != null) {
            tr.setMeta(findReplacePluginKey, { type: 'query', value: query })
          }
          return true
        },
      findNext:
        () =>
        ({
          tr,
          dispatch,
        }: {
          tr: Transaction
          dispatch: ((args: unknown) => void) | undefined
        }) => {
          if (dispatch != null) {
            tr.setMeta(findReplacePluginKey, { type: 'next' })
          }
          return true
        },
      findPrev:
        () =>
        ({
          tr,
          dispatch,
        }: {
          tr: Transaction
          dispatch: ((args: unknown) => void) | undefined
        }) => {
          if (dispatch != null) {
            tr.setMeta(findReplacePluginKey, { type: 'prev' })
          }
          return true
        },
      clearFind:
        () =>
        ({
          tr,
          dispatch,
        }: {
          tr: Transaction
          dispatch: ((args: unknown) => void) | undefined
        }) => {
          if (dispatch != null) {
            tr.setMeta(findReplacePluginKey, { type: 'clear' })
          }
          return true
        },
      replaceCurrentMatch:
        (replacement: string) =>
        ({
          state,
          tr,
          dispatch,
        }: {
          state: EditorState
          tr: Transaction
          dispatch: ((args: unknown) => void) | undefined
        }) => {
          const pluginState = findReplacePluginKey.getState(state)
          if (pluginState == null || pluginState.activeIndex < 0) return false
          const match = pluginState.matches[pluginState.activeIndex]
          if (match == null) return false
          if (dispatch != null) {
            tr.insertText(replacement, match.from, match.to)
            tr.setMeta(findReplacePluginKey, { type: 'refresh' })
          }
          return true
        },
      replaceAllMatches:
        (replacement: string) =>
        ({
          state,
          tr,
          dispatch,
        }: {
          state: EditorState
          tr: Transaction
          dispatch: ((args: unknown) => void) | undefined
        }) => {
          const pluginState = findReplacePluginKey.getState(state)
          if (pluginState == null || pluginState.matches.length === 0) return false
          if (dispatch != null) {
            for (let i = pluginState.matches.length - 1; i >= 0; i--) {
              const m = pluginState.matches[i]
              if (m != null) tr.insertText(replacement, m.from, m.to)
            }
            tr.setMeta(findReplacePluginKey, { type: 'refresh' })
          }
          return true
        },
    }
  },

  addProseMirrorPlugins() {
    return [
      new Plugin<FindReplacePluginState>({
        key: findReplacePluginKey,

        state: {
          init(): FindReplacePluginState {
            return EMPTY
          },

          apply(
            tr: Transaction,
            prev: FindReplacePluginState,
            _oldState: EditorState,
            newState: EditorState,
          ): FindReplacePluginState {
            const meta = tr.getMeta(findReplacePluginKey) as FindReplaceMeta | undefined

            if (meta?.type === 'clear') return EMPTY

            if (meta?.type === 'query') {
              const query = meta.value ?? ''
              const matches = scanMatches(newState, query, prev.caseSensitive)
              return { ...prev, query, matches, activeIndex: matches.length > 0 ? 0 : -1 }
            }

            if (meta?.type === 'next') {
              if (prev.matches.length === 0) return prev
              return { ...prev, activeIndex: (prev.activeIndex + 1) % prev.matches.length }
            }

            if (meta?.type === 'prev') {
              if (prev.matches.length === 0) return prev
              return {
                ...prev,
                activeIndex: (prev.activeIndex - 1 + prev.matches.length) % prev.matches.length,
              }
            }

            if (tr.docChanged || meta?.type === 'refresh') {
              if (prev.query.length === 0) return EMPTY
              const matches = scanMatches(newState, prev.query, prev.caseSensitive)
              const clamped =
                matches.length > 0
                  ? Math.min(prev.activeIndex < 0 ? 0 : prev.activeIndex, matches.length - 1)
                  : -1
              return { ...prev, matches, activeIndex: clamped }
            }

            return prev
          },
        },

        props: {
          decorations(state: EditorState) {
            const pluginState = findReplacePluginKey.getState(state)
            if (pluginState == null || pluginState.matches.length === 0) {
              return DecorationSet.empty
            }
            return buildDecorations(state, pluginState)
          },
        },
      }),
    ]
  },
})
