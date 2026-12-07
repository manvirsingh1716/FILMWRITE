import { z } from 'zod'

export const PingRequestSchema = z.object({
  message: z.string(),
})
export type PingRequest = z.infer<typeof PingRequestSchema>

export const PingResponseSchema = z.object({
  echo: z.string(),
  timestamp_ms: z.number(),
})
export type PingResponse = z.infer<typeof PingResponseSchema>
