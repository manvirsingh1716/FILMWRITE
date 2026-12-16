import { useCallback, useEffect, useRef, useState } from 'react'
import { EditorContent } from '@tiptap/react'
import { Editor } from '@tiptap/core'
import { Text } from '@tiptap/extension-text'
import { Bold } from '@tiptap/extension-bold'
import { Italic } from '@tiptap/extension-italic'
import { Underline } from '@tiptap/extension-underline'
import { History } from '@tiptap/extension-history'
import { HardBreak } from '@tiptap/extension-hard-break'
import {
  ScreenplayDocExtension,
  SceneHeadingExtension,
  ActionExtension,
  CharacterExtension,
  DialogueExtension,
  ParentheticalExtension,
  TransitionExtension,
  ShotExtension,
  SectionHeadingExtension,
  serializeToScreenplay,
  deserializeFromScreenplay,
  AutocompleteExtension,
  ElementConversionExtension,
  FindReplaceExtension,
  extractCharacters,
  extractLocations,
  filterCharacterSuggestions,
  filterLocationSuggestions,
  filterTimeOfDaySuggestions,
} from '@framewright/screenplay-editor'
import { EditorInstanceContext } from './EditorContext'
import { registerActiveEditor } from './editorRegistry'
import { createEmptyScreenplay, wordCount } from '@framewright/screenplay-model'
import type { ScreenplayDocument } from '@framewright/screenplay-model'
import { useProjectStore } from '@/stores'
import { usePageBreaks } from './PagedCanvas'

interface Props {
  projectId: string
  docId: string
  initialContent: ScreenplayDocument | null
  onSave: (content: string, wc: number) => Promise<void>
}

const AUTOSAVE_DEBOUNCE_MS = 1500
const AUTOSAVE_MAX_MS = 10000

const EXTENSIONS = [
  ScreenplayDocExtension,
  Text,
  HardBreak,
  Bold,
  Italic,
  Underline,
  History,
  SceneHeadingExtension,
  ActionExtension,
  CharacterExtension,
  DialogueExtension,
  ParentheticalExtension,
  TransitionExtension,
  ShotExtension,
  SectionHeadingExtension,
  ElementConversionExtension,
  FindReplaceExtension,
]

export function ScreenplayEditor({ projectId: _projectId, docId, initialContent, onSave }: Props) {
  const { setSaveStatus } = useProjectStore()
  const editorRef = useRef<Editor | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const [, forceUpdate] = useState(0)
  usePageBreaks(containerRef)

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const maxTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingContentRef = useRef<string | null>(null)
  const isSavingRef = useRef(false)

  const performSave = useCallback(
    async (contentJson: string) => {
      if (isSavingRef.current) return
      isSavingRef.current = true
      setSaveStatus('saving')
      try {
        const doc = JSON.parse(contentJson) as Record<string, unknown>
        const screenplay = serializeToScreenplay(doc)
        const wc = wordCount(screenplay)
        await onSave(contentJson, wc)
        pendingContentRef.current = null
        setSaveStatus('saved')
        setTimeout(() => {
          setSaveStatus('idle')
        }, 3000)
      } catch (err) {
        setSaveStatus('error', err instanceof Error ? err.message : String(err))
      } finally {
        isSavingRef.current = false
      }
    },
    [onSave, setSaveStatus],
  )

  const scheduleSave = useCallback(
    (contentJson: string) => {
      pendingContentRef.current = contentJson
      if (saveTimerRef.current != null) clearTimeout(saveTimerRef.current)
      saveTimerRef.current = setTimeout(() => {
        if (maxTimerRef.current != null) {
          clearTimeout(maxTimerRef.current)
          maxTimerRef.current = null
        }
        void performSave(contentJson)
      }, AUTOSAVE_DEBOUNCE_MS)
      if (maxTimerRef.current == null) {
        maxTimerRef.current = setTimeout(() => {
          maxTimerRef.current = null
          if (saveTimerRef.current != null) {
            clearTimeout(saveTimerRef.current)
            saveTimerRef.current = null
          }
          if (pendingContentRef.current != null) void performSave(pendingContentRef.current)
        }, AUTOSAVE_MAX_MS)
      }
    },
    [performSave],
  )

  // Create editor imperatively — bypasses Tiptap 3's useEditor destroy-on-1ms bug
  useEffect(() => {
    const startContent = deserializeFromScreenplay(initialContent ?? createEmptyScreenplay())

    const editor = new Editor({
      extensions: [
        ...EXTENSIONS,
        AutocompleteExtension.configure({
          getCharacterSuggestions: (query) => {
            const doc = editorRef.current?.state.doc
            if (doc == null) return []
            return filterCharacterSuggestions(query, extractCharacters(doc))
          },
          getLocationSuggestions: (query) => {
            const doc = editorRef.current?.state.doc
            if (doc == null) return []
            return filterLocationSuggestions(query, extractLocations(doc))
          },
          getTimeSuggestions: (query) => filterTimeOfDaySuggestions(query),
        }),
      ],
      content: startContent,
      onUpdate: ({ editor: e }) => {
        scheduleSave(JSON.stringify(e.getJSON()))
      },
    })

    editorRef.current = editor
    registerActiveEditor(editor)
    // Force a re-render so EditorContent gets the editor instance
    forceUpdate((n) => n + 1)

    return () => {
      if (saveTimerRef.current != null) clearTimeout(saveTimerRef.current)
      if (maxTimerRef.current != null) clearTimeout(maxTimerRef.current)
      if (pendingContentRef.current != null) void performSave(pendingContentRef.current)
      editor.destroy()
      editorRef.current = null
      registerActiveEditor(null)
    }
    // Create a fresh editor when the document changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docId])

  const editor = editorRef.current

  if (editor == null) {
    return (
      <div style={{ color: 'var(--color-text-muted)', fontSize: '0.875rem', padding: '1rem 0' }}>
        Initializing…
      </div>
    )
  }

  return (
    <EditorInstanceContext.Provider value={editor}>
      <div
        ref={containerRef}
        className="screenplay-editor"
        style={{ width: '100%' }}
        onClick={() => {
          editor.commands.focus()
        }}
      >
        <EditorContent editor={editor} />
      </div>
    </EditorInstanceContext.Provider>
  )
}
