import express from 'express'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { CreateMiddleware } from '../src/core/middleware'
import { REDACTED_VALUE } from '../src/core/utils'
import { JSONObject } from '../src/@types/json'

function WaitForRecord(
  middlewareOptions: {
    maxPayloadBytes?: number
    redactHeaders?: string[]
    redactBodyKeys?: string[]
  } = {},
) {
  let resolveRecord: (record: JSONObject) => void = () => undefined
  const recordPromise = new Promise<JSONObject>((resolve) => {
    resolveRecord = resolve
  })

  const app = express()
  app.use(express.json())
  app.use(
    CreateMiddleware({
      ...middlewareOptions,
      onRecord: (record) => {
        resolveRecord(record)
      },
    }),
  )

  return { app, recordPromise }
}

describe('TraceTrail middleware', () => {
  it('captures JSON responses, status codes and timing', async () => {
    const { app, recordPromise } = WaitForRecord()

    app.get('/json', (_req, res) => {
      res.status(201).json({ hello: 'world' })
    })

    const response = await request(app).get('/json').expect(201)
    const record = await recordPromise

    expect(response.body).toEqual({ hello: 'world' })
    expect(record.endpoint).toBe('/json')
    expect(record.method).toBe('GET')
    expect(record.statusCode).toBe(201)
    expect(typeof record.timeTakenInMilliseconds).toBe('number')
    expect(record.output.body).toEqual({ hello: 'world' })
  })

  it('captures res.send payloads', async () => {
    const { app, recordPromise } = WaitForRecord()

    app.get('/text', (_req, res) => {
      res.send('plain text')
    })

    await request(app).get('/text').expect(200)
    const record = await recordPromise

    expect(record.output.body).toBe('plain text')
  })

  it('records requests that end without a body', async () => {
    const { app, recordPromise } = WaitForRecord()

    app.delete('/empty', (_req, res) => {
      res.status(204).end()
    })

    await request(app).delete('/empty').expect(204)
    const record = await recordPromise

    expect(record.method).toBe('DELETE')
    expect(record.statusCode).toBe(204)
    expect(record.output.body).toBeNull()
  })

  it('redacts sensitive request headers and body fields', async () => {
    const { app, recordPromise } = WaitForRecord()

    app.post('/login', (req, res) => {
      res.json({ received: req.body })
    })

    await request(app)
      .post('/login')
      .set('Authorization', 'Bearer secret-token')
      .set('Cookie', 'session=abc')
      .send({ password: 'hunter2', username: 'ada' })
      .expect(200)

    const record = await recordPromise

    expect((record.input.headers as any).authorization).toBe(REDACTED_VALUE)
    expect((record.input.headers as any).cookie).toBe(REDACTED_VALUE)
    expect((record.input.body as any).password).toBe(REDACTED_VALUE)
    expect((record.input.body as any).username).toBe('ada')
  })

  it('does not break the response when recording fails', async () => {
    const failingApp = express()
    failingApp.use(
      CreateMiddleware({
        onRecord: async () => {
          throw new Error('database unavailable')
        },
      }),
    )
    failingApp.get('/ok', (_req, res) => {
      res.json({ ok: true })
    })

    await request(failingApp).get('/ok').expect(200, { ok: true })
  })
})
