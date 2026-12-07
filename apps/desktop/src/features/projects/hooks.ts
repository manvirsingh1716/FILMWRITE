/**
 * TanStack Query hooks for all project and document async operations.
 *
 * All data fetching and mutations go through these hooks — components
 * never call lib/tauri directly.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  createDocument,
  createProject,
  deleteDocument,
  listDocuments,
  listRecentProjects,
  openProject,
  removeFromRecent,
  renameDocument,
} from '@/lib/tauri'
import { useProjectStore } from '@/stores'
import type {
  CreateDocumentRequest,
  CreateProjectRequest,
  DeleteDocumentRequest,
  OpenProjectRequest,
  RemoveFromRecentRequest,
  RenameDocumentRequest,
} from '@framewright/shared-contracts'

// ─── Query keys ──────────────────────────────────────────────────────────────

export const RECENT_PROJECTS_KEY = ['recentProjects'] as const
export const DOCUMENTS_KEY = (projectId: string) => ['documents', projectId] as const

// ─── Queries ─────────────────────────────────────────────────────────────────

/** Fetch the recent projects list. Stale after 5 s; refreshes on window focus. */
export function useRecentProjects() {
  return useQuery({
    queryKey: RECENT_PROJECTS_KEY,
    queryFn: listRecentProjects,
    staleTime: 5_000,
  })
}

/** Fetch all documents for a project. Only runs when projectId is non-empty. */
export function useDocuments(projectId: string) {
  return useQuery({
    queryKey: DOCUMENTS_KEY(projectId),
    queryFn: () => listDocuments({ project_id: projectId }),
    enabled: !!projectId,
  })
}

// ─── Mutations ───────────────────────────────────────────────────────────────

/** Create a new project and transition to the workspace view. */
export function useCreateProject() {
  const { openProject: storeOpenProject } = useProjectStore()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (request: CreateProjectRequest) => createProject(request),
    onSuccess: (project) => {
      storeOpenProject(project)
      void queryClient.invalidateQueries({ queryKey: RECENT_PROJECTS_KEY })
    },
  })
}

/** Open an existing project and transition to the workspace view. */
export function useOpenProject() {
  const { openProject: storeOpenProject } = useProjectStore()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (request: OpenProjectRequest) => openProject(request),
    onSuccess: (project) => {
      storeOpenProject(project)
      void queryClient.invalidateQueries({ queryKey: RECENT_PROJECTS_KEY })
    },
  })
}

/** Remove a project from the recent list. */
export function useRemoveFromRecent() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (request: RemoveFromRecentRequest) => removeFromRecent(request),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: RECENT_PROJECTS_KEY })
    },
  })
}

/** Create a new document in the given project. */
export function useCreateDocument(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (request: CreateDocumentRequest) => createDocument(request),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: DOCUMENTS_KEY(projectId) })
    },
  })
}

/** Rename a document. */
export function useRenameDocument(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (request: RenameDocumentRequest) => renameDocument(request),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: DOCUMENTS_KEY(projectId) })
    },
  })
}

/** Delete a document. */
export function useDeleteDocument(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (request: DeleteDocumentRequest) => deleteDocument(request),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: DOCUMENTS_KEY(projectId) })
    },
  })
}
