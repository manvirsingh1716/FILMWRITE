import { create } from 'zustand'
import type { DocumentMetadata, ProjectMetadata } from '@framewright/shared-contracts'

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error'

interface ProjectState {
  activeProject: ProjectMetadata | null
  activeDocument: DocumentMetadata | null
  view: 'library' | 'workspace'
  saveStatus: SaveStatus
  saveError: string | null
  focusMode: boolean
  findReplaceVisible: boolean
  findReplaceMode: 'find' | 'replace'
  /** Active scene ID for the scene navigator highlight */
  activeSceneId: string | null

  openProject: (project: ProjectMetadata) => void
  closeProject: () => void
  setActiveDocument: (doc: DocumentMetadata | null) => void
  setSaveStatus: (status: SaveStatus, error?: string) => void
  toggleFocusMode: () => void
  setFocusMode: (on: boolean) => void
  setFindReplaceVisible: (v: boolean) => void
  setFindReplaceMode: (m: 'find' | 'replace') => void
  setActiveSceneId: (id: string | null) => void
}

export const useProjectStore = create<ProjectState>()((set) => ({
  activeProject: null,
  activeDocument: null,
  view: 'library',
  saveStatus: 'idle',
  saveError: null,
  focusMode: false,
  findReplaceVisible: false,
  findReplaceMode: 'find',
  activeSceneId: null,

  openProject: (project) => {
    set({
      activeProject: project,
      activeDocument: null,
      view: 'workspace',
      findReplaceVisible: false,
      focusMode: false,
    })
  },

  closeProject: () => {
    set({
      activeProject: null,
      activeDocument: null,
      view: 'library',
      saveStatus: 'idle',
      saveError: null,
      findReplaceVisible: false,
      focusMode: false,
      activeSceneId: null,
    })
  },

  setActiveDocument: (doc) => {
    set({ activeDocument: doc, findReplaceVisible: false, activeSceneId: null })
  },

  setSaveStatus: (status, error) => {
    set({ saveStatus: status, saveError: error ?? null })
  },

  toggleFocusMode: () => {
    set((s) => ({ focusMode: !s.focusMode }))
  },
  setFocusMode: (on) => {
    set({ focusMode: on })
  },
  setFindReplaceVisible: (v) => {
    set({ findReplaceVisible: v })
  },
  setFindReplaceMode: (m) => {
    set({ findReplaceMode: m })
  },
  setActiveSceneId: (id) => {
    set({ activeSceneId: id })
  },
}))
