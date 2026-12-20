import { NextFunction, Request, Response } from 'express'
import { Logger } from './logger'

export function Wrap(controller: CallableFunction) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      await controller(req, res, next)
    } catch (error) {
      Logger.error(error)
      const statusCode = 500
      return res.status(statusCode).json({
        error: {
          message: 'Internal Server Error.',
          statusCode,
          errors: error ? [error.toString()] : undefined,
        },
      })
    }
  }
}

// Promise based sleep
export const Sleep = (ms: number) =>
  new Promise((resolve) => setTimeout(resolve, ms))

export const REDACTED_VALUE = '[REDACTED]'

const DEFAULT_REDACT_KEYS = [
  'authorization',
  'proxy-authorization',
  'cookie',
  'set-cookie',
  'password',
  'passwd',
  'secret',
  'token',
  'api_key',
  'apikey',
  'api-key',
  'access_token',
  'refresh_token',
  'client_secret',
]

const MAX_DEPTH = 20

export function BuildRedactKeySet(extraKeys: string[] = []): Set<string> {
  return new Set(
    [...DEFAULT_REDACT_KEYS, ...extraKeys].map((key) => key.toLowerCase()),
  )
}

function CloneAndRedact(
  value: unknown,
  redactKeys: Set<string>,
  ancestors: object[],
  depth: number,
): unknown {
  if (value === null || value === undefined) {
    return value
  }

  if (typeof value === 'bigint') {
    return value.toString()
  }

  if (Buffer.isBuffer(value)) {
    return { type: 'Buffer', data: value.toString('base64') }
  }

  if (typeof value !== 'object') {
    return value
  }

  if (ancestors.includes(value)) {
    return '[Circular]'
  }

  if (depth >= MAX_DEPTH) {
    return '[MaxDepth]'
  }

  const nextAncestors = [...ancestors, value]

  if (Array.isArray(value)) {
    return value.map((item) =>
      CloneAndRedact(item, redactKeys, nextAncestors, depth + 1),
    )
  }

  if (value instanceof Date) {
    return value.toISOString()
  }

  const result: Record<string, unknown> = {}
  for (const [key, nestedValue] of Object.entries(
    value as Record<string, unknown>,
  )) {
    if (redactKeys.has(key.toLowerCase())) {
      result[key] = REDACTED_VALUE
    } else {
      result[key] = CloneAndRedact(
        nestedValue,
        redactKeys,
        nextAncestors,
        depth + 1,
      )
    }
  }
  return result
}

export interface PreparePayloadOptions {
  maxBytes: number
  redactKeys: Set<string>
}

/**
 * Redacts sensitive keys, strips values JSON cannot represent (circular
 * references, BigInt, Buffers), and truncates payloads larger than maxBytes
 * so they cannot exceed MongoDB's document size limit.
 */
export function PreparePayload(
  value: unknown,
  { maxBytes, redactKeys }: PreparePayloadOptions,
): any {
  const safeValue = CloneAndRedact(value, redactKeys, [], 0)

  let serialized: string
  try {
    serialized = JSON.stringify(safeValue) ?? 'null'
  } catch {
    return '[Unserializable]'
  }

  if (Buffer.byteLength(serialized, 'utf8') > maxBytes) {
    return {
      __truncated: true,
      preview: serialized.slice(0, maxBytes),
    }
  }

  return safeValue
}
