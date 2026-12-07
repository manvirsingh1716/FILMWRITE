import { z } from 'zod'

export const AppErrorCodeSchema = z.enum([
  'NotFound',
  'PermissionDenied',
  'Validation',
  'Io',
  'Database',
  'Serialization',
  'Internal',
])
export type AppErrorCode = z.infer<typeof AppErrorCodeSchema>

export const AppErrorSchema = z.object({
  code: AppErrorCodeSchema,
  message: z.string(),
})
export type AppError = z.infer<typeof AppErrorSchema>
