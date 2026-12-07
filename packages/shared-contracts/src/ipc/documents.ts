import { z } from 'zod'

export const DocumentContentSchema = z.object({
  id: z.string().uuid(),
  project_id: z.string().uuid(),
  schema_version: z.number().int().nonnegative(),
  content_json: z.string().nullable(),
})
export type DocumentContent = z.infer<typeof DocumentContentSchema>

export const SaveDocumentRequestSchema = z.object({
  project_id: z.string().uuid(),
  doc_id: z.string().uuid(),
  content_json: z.string(),
  word_count: z.number().int().nonnegative(),
  page_count: z.number().int().nonnegative(),
})
export type SaveDocumentRequest = z.infer<typeof SaveDocumentRequestSchema>

export const LoadDocumentRequestSchema = z.object({
  project_id: z.string().uuid(),
  doc_id: z.string().uuid(),
})
export type LoadDocumentRequest = z.infer<typeof LoadDocumentRequestSchema>
