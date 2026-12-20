import fs from 'fs'
import os from 'os'
import path from 'path'
import express from 'express'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import packageJson from '../package.json'
import server, { TServerCreationPayload } from '../src/app/server'

interface Call {
  type: string
  [key: string]: unknown
}

function CreateFakeModel(records: any[] = []) {
  const calls: Call[] = []
  const createChain = () => {
    const chain: any = {
      skip: vi.fn((value: number) => {
        calls.push({ type: 'skip', value })
        return chain
      }),
      limit: vi.fn((value: number) => {
        calls.push({ type: 'limit', value })
        return chain
      }),
      sort: vi.fn((value: unknown) => {
        calls.push({ type: 'sort', value })
        return chain
      }),
      populate: vi.fn((value: unknown) => {
        calls.push({ type: 'populate', value })
        return chain
      }),
      lean: vi.fn(async () => records),
    }
    return chain
  }

  const model = {
    countDocuments: vi.fn(async (query: unknown) => {
      calls.push({ type: 'count', query })
      return records.length
    }),
    find: vi.fn((query: unknown, projection: unknown) => {
      calls.push({ type: 'find', query, projection })
      return createChain()
    }),
  }

  return { model, calls }
}

let keyDir: string

beforeAll(() => {
  process.env.TRACETRAIL_ENV = 'PROD'
  keyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tracetrail-server-test-'))
})

afterAll(() => {
  delete process.env.TRACETRAIL_ENV
  fs.rmSync(keyDir, { recursive: true, force: true })
})

function CreateTestApp(
  payloadOverrides: TServerCreationPayload = {},
  records: any[] = [],
) {
  const { model, calls } = CreateFakeModel(records)
  const app = server(
    {
      LOGIN_PASSWORD: 'test-password',
      SALT_ROUNDS: 10,
      KEY_DIR: keyDir,
      CORS_ORIGIN: false,
      SIGN_IN_RATE_LIMIT: { max: 100, windowMs: 60000 },
      ...payloadOverrides,
    },
    {
      getModel: () => model,
      ready: Promise.resolve(),
    },
  )

  const outer = express()
  outer.use('/tracetrail', app)
  return { outer, model, calls }
}

async function SignIn(outer: express.Express, password = 'test-password') {
  const response = await request(outer)
    .post('/tracetrail/api/sign-in')
    .send({ password })
  return response
}

describe('TraceTrail UI server API', () => {
  it('rejects missing and invalid passwords and accepts the configured one', async () => {
    const { outer } = CreateTestApp()

    await request(outer).post('/tracetrail/api/sign-in').send({}).expect(400, {
      message: 'Password is required, but not provided in request.',
    })

    await request(outer)
      .post('/tracetrail/api/sign-in')
      .send({ password: { nested: true } })
      .expect(400)

    await request(outer)
      .post('/tracetrail/api/sign-in')
      .send({ password: 'wrong-password' })
      .expect(401, { message: 'Invalid Password.' })

    const response = await SignIn(outer)
    expect(response.status).toBe(200)
    expect(response.body.message).toBe('Login Successful.')
    expect(typeof response.body.token).toBe('string')
  })

  it('requires a valid bearer token for /api/requests', async () => {
    const { outer } = CreateTestApp()

    await request(outer).get('/tracetrail/api/requests').expect(401, {
      message: 'Unauthorized.',
    })

    await request(outer)
      .get('/tracetrail/api/requests')
      .set('Authorization', 'Bearer not-a-token')
      .expect(401, { message: 'Unauthorized.' })

    const signIn = await SignIn(outer)
    await request(outer)
      .get('/tracetrail/api/requests')
      .set('Authorization', `Bearer ${signIn.body.token}`)
      .expect(200)
  })

  it('returns paginated records with the package version', async () => {
    const records = [
      { _id: '1', endpoint: '/ping', method: 'GET', statusCode: 200 },
    ]
    const { outer, calls } = CreateTestApp({}, records)
    const signIn = await SignIn(outer)

    const response = await request(outer)
      .get('/tracetrail/api/requests')
      .set('Authorization', `Bearer ${signIn.body.token}`)
      .expect(200)

    expect(response.body.items).toEqual(records)
    expect(response.body.totalItems).toBe(1)
    expect(response.body.startIndex).toBe(1)
    expect(response.body.itemsPerPage).toBe(50)
    expect(response.body.version).toBe(packageJson.version)
    expect(calls.find((call) => call.type === 'count')?.query).toEqual({})
  })

  it('accepts validated method and status filters', async () => {
    const { outer, calls } = CreateTestApp()
    const signIn = await SignIn(outer)

    await request(outer)
      .get(
        '/tracetrail/api/requests?method=get&statusCode=200&startIndex=2&itemsPerPage=5',
      )
      .set('Authorization', `Bearer ${signIn.body.token}`)
      .expect(200)

    expect(calls.find((call) => call.type === 'count')?.query).toEqual({
      method: 'GET',
      statusCode: 200,
    })
    expect(calls.find((call) => call.type === 'skip')?.value).toBe(1)
    expect(calls.find((call) => call.type === 'limit')?.value).toBe(5)
  })

  it('ignores query operators and invalid filter values', async () => {
    const { outer, calls } = CreateTestApp()
    const signIn = await SignIn(outer)

    await request(outer)
      .get(
        '/tracetrail/api/requests?method[$ne]=GET&statusCode[$gt]=100&statusCode2=200&itemsPerPage=9999&startIndex=-5',
      )
      .set('Authorization', `Bearer ${signIn.body.token}`)
      .expect(200)

    expect(calls.find((call) => call.type === 'count')?.query).toEqual({})
    expect(calls.find((call) => call.type === 'limit')?.value).toBe(200)
    expect(calls.find((call) => call.type === 'skip')?.value).toBe(0)
  })

  it('rate limits failed sign-in attempts', async () => {
    const { outer } = CreateTestApp({
      SIGN_IN_RATE_LIMIT: { max: 3, windowMs: 60000 },
    })

    for (let attempt = 0; attempt < 3; attempt += 1) {
      await request(outer)
        .post('/tracetrail/api/sign-in')
        .send({ password: 'wrong' })
        .expect(401)
    }

    await request(outer)
      .post('/tracetrail/api/sign-in')
      .send({ password: 'wrong' })
      .expect(429)
  })

  it('does not enable permissive CORS in production by default', async () => {
    const { outer } = CreateTestApp({ CORS_ORIGIN: undefined })

    const response = await request(outer)
      .post('/tracetrail/api/sign-in')
      .set('Origin', 'https://evil.example.com')
      .send({ password: 'wrong' })
      .expect(401)

    expect(response.headers['access-control-allow-origin']).toBeUndefined()
  })

  it('redirects the UI mount path to a trailing slash', async () => {
    const { outer } = CreateTestApp()

    const response = await request(outer).get('/tracetrail').expect(301)
    expect(response.headers.location).toBe('/tracetrail/')
  })

  it('returns JSON 404 for unknown API routes', async () => {
    const { outer } = CreateTestApp()

    await request(outer).get('/tracetrail/api/does-not-exist').expect(404, {
      message: 'Not Found.',
    })
  })
})
