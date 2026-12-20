import { describe, expect, it } from 'vitest'
import {
  BuildRedactKeySet,
  PreparePayload,
  REDACTED_VALUE,
} from '../src/core/utils'

const options = {
  maxBytes: 10 * 1024,
  redactKeys: BuildRedactKeySet(),
}

describe('PreparePayload', () => {
  it('redacts sensitive headers and body keys recursively', () => {
    const result = PreparePayload(
      {
        headers: {
          authorization: 'Bearer super-secret',
          cookie: 'session=abc',
          'x-custom': 'visible',
        },
        body: {
          user: { password: 'hunter2', name: 'Ada' },
          nested: [{ token: 'abc123', ok: true }],
        },
      },
      options,
    )

    expect(result.headers.authorization).toBe(REDACTED_VALUE)
    expect(result.headers.cookie).toBe(REDACTED_VALUE)
    expect(result.headers['x-custom']).toBe('visible')
    expect(result.body.user.password).toBe(REDACTED_VALUE)
    expect(result.body.user.name).toBe('Ada')
    expect(result.body.nested[0].token).toBe(REDACTED_VALUE)
    expect(result.body.nested[0].ok).toBe(true)
  })

  it('supports custom redaction keys', () => {
    const result = PreparePayload(
      { body: { cardNumber: '4242', other: 'keep' } },
      { maxBytes: 1024, redactKeys: BuildRedactKeySet(['cardNumber']) },
    )

    expect(result.body.cardNumber).toBe(REDACTED_VALUE)
    expect(result.body.other).toBe('keep')
  })

  it('handles circular references, BigInt and Buffers', () => {
    const value: Record<string, unknown> = {
      count: BigInt(10),
      buffer: Buffer.from('hello'),
    }
    value.self = value

    const result = PreparePayload(value, options)

    expect(result.count).toBe('10')
    expect(result.buffer).toEqual({
      type: 'Buffer',
      data: Buffer.from('hello').toString('base64'),
    })
    expect(result.self).toBe('[Circular]')
  })

  it('truncates payloads larger than maxBytes', () => {
    const result = PreparePayload(
      { body: { text: 'x'.repeat(500) } },
      { maxBytes: 32, redactKeys: BuildRedactKeySet() },
    )

    expect(result.__truncated).toBe(true)
    expect(typeof result.preview).toBe('string')
    expect(result.preview.length).toBeLessThanOrEqual(32)
  })
})
