import { z } from 'zod'

export const ExportPdfRequestSchema = z.object({
  project_id: z.string().uuid(),
  doc_id: z.string().uuid(),
  content_json: z.string(),
  title: z.string(),
  written_by: z.string(),
  author: z.string(),
  contact: z.string(),
  draft_date: z.string(),
  output_path: z.string().min(1),
})
export type ExportPdfRequest = z.infer<typeof ExportPdfRequestSchema>

export const ExportPdfResultSchema = z.object({
  pages: z.number().int().nonnegative(),
  output_path: z.string(),
  duration_ms: z.number().int().nonnegative(),
  warnings: z.array(z.string()),
})
export type ExportPdfResult = z.infer<typeof ExportPdfResultSchema>

export const CountPagesRequestSchema = z.object({
  content_json: z.string(),
})
export type CountPagesRequest = z.infer<typeof CountPagesRequestSchema>

export const CountPagesResultSchema = z.object({
  pages: z.number().int().nonnegative(),
})
export type CountPagesResult = z.infer<typeof CountPagesResultSchema>

export const PreviewPagesRequestSchema = z.object({
  content_json: z.string(),
})
export type PreviewPagesRequest = z.infer<typeof PreviewPagesRequestSchema>

export const PreviewLineSchema = z.object({
  text: z.string(),
  x: z.number(),
  y: z.number(),
})
export type PreviewLine = z.infer<typeof PreviewLineSchema>

export const PreviewPageSchema = z.object({
  number: z.number().int().nonnegative(),
  has_number: z.boolean(),
  lines: z.array(PreviewLineSchema),
})
export type PreviewPage = z.infer<typeof PreviewPageSchema>

export const PreviewPagesResultSchema = z.object({
  pages: z.array(PreviewPageSchema),
  paper_w: z.number(),
  paper_h: z.number(),
})
export type PreviewPagesResult = z.infer<typeof PreviewPagesResultSchema>
