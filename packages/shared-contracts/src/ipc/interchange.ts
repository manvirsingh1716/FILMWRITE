import { z } from 'zod'

export const ElementCountsSchema = z.object({
  scene_headings: z.number().int().nonnegative(),
  actions: z.number().int().nonnegative(),
  characters: z.number().int().nonnegative(),
  dialogues: z.number().int().nonnegative(),
  parentheticals: z.number().int().nonnegative(),
  transitions: z.number().int().nonnegative(),
  shots: z.number().int().nonnegative(),
  section_headings: z.number().int().nonnegative(),
})
export type ElementCounts = z.infer<typeof ElementCountsSchema>

export const ImportWarningSchema = z.object({
  kind: z.enum(['unsupported', 'dropped', 'heuristic_guess', 'ambiguous', 'path_issue']),
  line: z.number().int().nonnegative(),
  message: z.string(),
  excerpt: z.string(),
})
export type ImportWarning = z.infer<typeof ImportWarningSchema>

export const ImportResultSchema = z.object({
  document: z.object({
    id: z.string().uuid(),
    project_id: z.string().uuid(),
    name: z.string(),
    created_at: z.string(),
    updated_at: z.string(),
    word_count: z.number().int().nonnegative(),
    page_count: z.number().int().nonnegative(),
  }),
  element_counts: ElementCountsSchema,
  warnings: z.array(ImportWarningSchema),
})
export type ImportResult = z.infer<typeof ImportResultSchema>

export const ImportFountainFileRequestSchema = z.object({
  project_id: z.string().uuid(),
  file_path: z.string().min(1),
  document_name: z.string(),
})
export type ImportFountainFileRequest = z.infer<typeof ImportFountainFileRequestSchema>

export const ExportFountainFileRequestSchema = z.object({
  project_id: z.string().uuid(),
  doc_id: z.string().uuid(),
  output_path: z.string().min(1),
  title: z.string(),
  author: z.string(),
  contact: z.string(),
  draft_date: z.string(),
})
export type ExportFountainFileRequest = z.infer<typeof ExportFountainFileRequestSchema>

export const ExportFileResultSchema = z.object({
  output_path: z.string(),
  warnings: z.array(z.string()),
})
export type ExportFileResult = z.infer<typeof ExportFileResultSchema>

export const BackupResultSchema = z.object({
  backup_dir: z.string(),
  rotated: z.array(z.string()),
})
export type BackupResult = z.infer<typeof BackupResultSchema>
