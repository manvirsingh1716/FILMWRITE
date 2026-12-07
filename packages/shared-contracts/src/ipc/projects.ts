import { z } from 'zod'

// ─── Project IPC types ────────────────────────────────────────────────────────

export const ProjectMetadataSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1),
  path: z.string().min(1),
  schema_version: z.number().int().nonnegative(),
  created_at: z.string(), // ISO 8601 UTC
})
export type ProjectMetadata = z.infer<typeof ProjectMetadataSchema>

export const RecentProjectSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1),
  path: z.string().min(1),
  last_opened_at: z.string(), // ISO 8601 UTC
  schema_version: z.number().int().nonnegative(),
})
export type RecentProject = z.infer<typeof RecentProjectSchema>

// ─── Request types ────────────────────────────────────────────────────────────

export const CreateProjectRequestSchema = z.object({
  name: z.string().min(1).max(200),
  location_path: z.string().min(1),
})
export type CreateProjectRequest = z.infer<typeof CreateProjectRequestSchema>

export const OpenProjectRequestSchema = z.object({
  path: z.string().min(1),
})
export type OpenProjectRequest = z.infer<typeof OpenProjectRequestSchema>

export const CloseProjectRequestSchema = z.object({
  project_id: z.string().uuid(),
})
export type CloseProjectRequest = z.infer<typeof CloseProjectRequestSchema>

export const RemoveFromRecentRequestSchema = z.object({
  path: z.string().min(1),
})
export type RemoveFromRecentRequest = z.infer<typeof RemoveFromRecentRequestSchema>

// ─── Document IPC types ───────────────────────────────────────────────────────

export const DocumentMetadataSchema = z.object({
  id: z.string().uuid(),
  project_id: z.string().uuid(),
  name: z.string().min(1),
  created_at: z.string(),
  updated_at: z.string(),
  word_count: z.number().int().nonnegative(),
  page_count: z.number().int().nonnegative(),
})
export type DocumentMetadata = z.infer<typeof DocumentMetadataSchema>

export const CreateDocumentRequestSchema = z.object({
  project_id: z.string().uuid(),
  name: z.string().min(1).max(200),
})
export type CreateDocumentRequest = z.infer<typeof CreateDocumentRequestSchema>

export const RenameDocumentRequestSchema = z.object({
  project_id: z.string().uuid(),
  doc_id: z.string().uuid(),
  new_name: z.string().min(1).max(200),
})
export type RenameDocumentRequest = z.infer<typeof RenameDocumentRequestSchema>

export const DeleteDocumentRequestSchema = z.object({
  project_id: z.string().uuid(),
  doc_id: z.string().uuid(),
})
export type DeleteDocumentRequest = z.infer<typeof DeleteDocumentRequestSchema>

export const ListDocumentsRequestSchema = z.object({
  project_id: z.string().uuid(),
})
export type ListDocumentsRequest = z.infer<typeof ListDocumentsRequestSchema>
