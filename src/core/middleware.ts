import Dayjs from 'dayjs'
import OnFinished from 'on-finished'
import { NextFunction, Request, RequestHandler, Response } from 'express'
import { JSONObject } from '../@types/json'
import { Logger } from './logger'
import { BuildRedactKeySet, PreparePayload } from './utils'

export interface MiddlewareOptions {
  onRecord: (record: JSONObject) => Promise<void> | void
  maxPayloadBytes?: number
  redactHeaders?: string[]
  redactBodyKeys?: string[]
}

const DEFAULT_MAX_PAYLOAD_BYTES = 1024 * 1024

export function CreateMiddleware(options: MiddlewareOptions): RequestHandler {
  const maxPayloadBytes =
    options.maxPayloadBytes && options.maxPayloadBytes > 0
      ? options.maxPayloadBytes
      : DEFAULT_MAX_PAYLOAD_BYTES

  const redactKeys = BuildRedactKeySet([
    ...(options.redactHeaders ?? []),
    ...(options.redactBodyKeys ?? []),
  ])

  const prepareOptions = { maxBytes: maxPayloadBytes, redactKeys }

  return function TraceTrailMiddleware(
    req: Request,
    res: Response,
    next: NextFunction,
  ) {
    const startedAt = Dayjs().toDate()
    let responseBody: unknown = null
    let hasResponseBody = false

    const originalJson = res.json.bind(res)
    const originalSend = res.send.bind(res)

    res.json = function (payload?: unknown) {
      if (!hasResponseBody) {
        responseBody = payload ?? null
        hasResponseBody = true
      }
      return originalJson(payload)
    } as Response['json']

    res.send = function (body?: unknown) {
      if (!hasResponseBody) {
        responseBody = body ?? null
        hasResponseBody = true
      }
      return originalSend(body)
    } as Response['send']

    OnFinished(res, async function (error) {
      try {
        if (error) {
          Logger.error(error)
        }

        const record: JSONObject = {
          endpoint: (req.originalUrl ?? req.url ?? '').toString(),
          method: req.method.toString(),
          statusCode: res.statusCode,
          timeTakenInMilliseconds: Dayjs().diff(startedAt, 'milliseconds'),
          input: {
            headers: PreparePayload(req.headers, prepareOptions),
            params: PreparePayload(req.params, prepareOptions),
            query: PreparePayload(req.query, prepareOptions),
            body: PreparePayload(req.body, prepareOptions),
          },
          output: {
            headers: PreparePayload(res.getHeaders(), prepareOptions),
            body: PreparePayload(responseBody, prepareOptions),
          },
        }

        await options.onRecord(record)
      } catch (recordError) {
        Logger.error(recordError)
      }
    })

    next()
  }
}
