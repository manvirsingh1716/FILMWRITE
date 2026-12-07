import { describe, it, expect } from 'vitest'
import { PingRequestSchema, PingResponseSchema } from './ping.js'

describe('PingRequestSchema', () => {
  it('parses a valid ping request', () => {
    const result = PingRequestSchema.parse({ message: 'hello' })
    expect(result.message).toBe('hello')
  })

  it('rejects missing message', () => {
    expect(() => PingRequestSchema.parse({})).toThrow()
  })
})

describe('PingResponseSchema', () => {
  it('parses a valid ping response', () => {
    const result = PingResponseSchema.parse({ echo: 'hello', timestamp_ms: 1234567890 })
    expect(result.echo).toBe('hello')
    expect(result.timestamp_ms).toBe(1234567890)
  })

  it('rejects missing fields', () => {
    expect(() => PingResponseSchema.parse({ echo: 'hello' })).toThrow()
  })
})
