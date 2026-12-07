import { create } from 'zustand'
import type { DocumentMetadata, ProjectMetadata } from '@framewright/shared-contracts'

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error'

interface ProjectState {
  /** The currently open project, or null if on the library screen. */
  activeProject: ProjectMetadata | null
  /** The currently selected/active document, or null. */
  activeDocument: DocumentMetadata | null
  /** View state: 'library' shows the project list; 'workspace' shows the editor shell. */
  view: 'library' | 'workspace'
  /** Save status of the active document. */
  saveStatus: SaveStatus
  /** Error message when saveStatus is 'error'. */
  saveError: string | null

  // Actions
  openProject: (project: ProjectMetadata) => void
  closeProject: () => void
  setActiveDocument: (doc: DocumentMetadata | null) => void
  setSaveStatus: (status: SaveStatus, error?: string) => void
}

export const useProjectStore = create<ProjectState>()((set) => ({
  activeProject: null,
  activeDocument: null,
  view: 'library',
  saveStatus: 'idle',
  saveError: null,

  openProject: (project) => {
    set({ activeProject: project, activeDocument: null, view: 'workspace' })
  },

  closeProject: () => {
    set({
      activeProject: null,
      activeDocument: null,
      view: 'library',
      saveStatus: 'idle',
      saveError: null,
    })
  },

  setActiveDocument: (doc) => {
    set({ activeDocument: doc })
  },

  setSaveStatus: (status, error) => {
    set({ saveStatus: status, saveError: error ?? null })
  },
}))
