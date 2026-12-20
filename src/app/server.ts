import path from 'path'
import fs from 'fs'
import cors, { CorsOptions } from 'cors'
import crypto from 'crypto'
import { spawn } from 'child_process'
import express, { Request, RequestHandler, Response } from 'express'
import { rateLimit } from 'express-rate-limit'
import { Wrap } from '../core/utils'
import { Config } from '../core/config'
import { Logger } from '../core/logger'
import { Paginator } from '../helpers/pagination.helper'
import JWTHelper, { IJwtHelperConstructorPayload } from '../helpers/jwt.helper'

interface IServerCreationPayload {
  LOGIN_PASSWORD?: string
  SALT_ROUNDS?: number
  KEY_LEN?: number
  CORS_ORIGIN?: string | string[] | boolean
  MAX_JSON_BODY_BYTES?: string | number
  SIGN_IN_RATE_LIMIT?: {
    windowMs?: number
    max?: number
  }
}

export type TServerCreationPayload = IServerCreationPayload &
  IJwtHelperConstructorPayload

export interface TServerRuntimePayload {
  getModel: () => unknown
  ready: Promise<void>
}

const ITEMS_PER_PAGE = 50
const MAX_ITEMS_PER_PAGE = 200
const DEFAULT_SALT_ROUNDS = 12
const MIN_SCRYPT_COST = 10
const MAX_SCRYPT_COST = 15
const DEFAULT_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000
const DEFAULT_RATE_LIMIT_MAX = 10
const MAX_PASSWORD_LENGTH = 1024
const MAX_ENDPOINT_LENGTH = 2048

const ALLOWED_METHODS = new Set([
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'OPTIONS',
  'HEAD',
])

function GetSingleString(value: unknown): string | undefined {
  if (typeof value === 'string') {
    return value
  }
  if (
    Array.isArray(value) &&
    value.length === 1 &&
    typeof value[0] === 'string'
  ) {
    return value[0]
  }
  return undefined
}

function ParsePositiveInt(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
): number {
  const raw = GetSingleString(value)
  if (raw === undefined || !/^\d+$/.test(raw)) {
    return fallback
  }
  const parsed = Number(raw)
  if (!Number.isSafeInteger(parsed)) {
    return fallback
  }
  return Math.min(Math.max(parsed, min), max)
}

function ParseRequestFilters(rawQuery: Record<string, unknown>) {
  const query: Record<string, unknown> = {}

  const method = GetSingleString(rawQuery.method)?.toUpperCase()
  if (method && ALLOWED_METHODS.has(method)) {
    query.method = method
  }

  const rawStatusCode = GetSingleString(rawQuery.statusCode)
  if (rawStatusCode && /^\d{3}$/.test(rawStatusCode)) {
    const statusCode = Number(rawStatusCode)
    if (statusCode >= 100 && statusCode <= 599) {
      query.statusCode = statusCode
    }
  }

  const endpoint = GetSingleString(rawQuery.endpoint)
  if (
    endpoint &&
    endpoint.length > 0 &&
    endpoint.length <= MAX_ENDPOINT_LENGTH
  ) {
    query.endpoint = endpoint
  }

  const startIndex = ParsePositiveInt(rawQuery.startIndex, 1, 1, 1000000)
  const itemsPerPage = ParsePositiveInt(
    rawQuery.itemsPerPage,
    ITEMS_PER_PAGE,
    1,
    MAX_ITEMS_PER_PAGE,
  )

  return { query, startIndex, itemsPerPage }
}

function ResolveCorsOptions(
  option: string | string[] | boolean | undefined,
  port: number,
  reactAppPort: number,
): CorsOptions | null {
  if (option === false) {
    return null
  }
  if (option === true) {
    return {}
  }
  if (option !== undefined) {
    return { origin: option }
  }
  if (Config.TRACETRAIL_ENV === 'DEV') {
    return {
      origin: [`http://localhost:${reactAppPort}`, `http://localhost:${port}`],
    }
  }
  return null
}

export default function (
  params: TServerCreationPayload,
  runtime: TServerRuntimePayload,
) {
  const {
    LOGIN_PASSWORD = process.env.TRACETRAIL_LOGIN_PASSWORD || '1234',
    SECRET_KEY,
    JWT_EXPIRY_SECS,
    KEY_DIR,
    SALT_ROUNDS = DEFAULT_SALT_ROUNDS,
    KEY_LEN = 64,
    CORS_ORIGIN,
    MAX_JSON_BODY_BYTES = '1mb',
    SIGN_IN_RATE_LIMIT,
  } = params

  if (LOGIN_PASSWORD === '1234') {
    Logger.warn(
      'TraceTrail UI is using the default login password "1234". Set LOGIN_PASSWORD to change it.',
    )
  }

  const scryptCostExponent = Math.min(
    Math.max(Math.trunc(SALT_ROUNDS) || DEFAULT_SALT_ROUNDS, MIN_SCRYPT_COST),
    MAX_SCRYPT_COST,
  )
  const scryptN = 2 ** scryptCostExponent
  const scryptOptions = {
    N: scryptN,
    r: 8,
    p: 1,
    maxmem: 256 * scryptN * 8,
  }
  const SALT = crypto.randomBytes(16)
  const PASSWORD_HASH = crypto.scryptSync(
    LOGIN_PASSWORD,
    SALT,
    KEY_LEN,
    scryptOptions,
  )

  const VerifyPassword = (candidate: string): boolean => {
    const candidateHash = crypto.scryptSync(
      candidate,
      SALT,
      KEY_LEN,
      scryptOptions,
    )
    return (
      candidateHash.length === PASSWORD_HASH.length &&
      crypto.timingSafeEqual(candidateHash, PASSWORD_HASH)
    )
  }

  let version = 'unknown'
  try {
    const packageJson = JSON.parse(
      fs.readFileSync(path.join(__dirname, '../../package.json'), 'utf8'),
    )
    version = packageJson.version ?? 'unknown'
  } catch (error) {
    Logger.warn(`Could not read package version: ${error}`)
  }

  const jwtHelper = new JWTHelper({ SECRET_KEY, JWT_EXPIRY_SECS, KEY_DIR })

  const app = express()
  app.disable('x-powered-by')

  const PORT = Config.PORT
  const REACT_APP_PORT = Config.REACT_APP_PORT || PORT + 1

  const corsOptions = ResolveCorsOptions(CORS_ORIGIN, PORT, REACT_APP_PORT)
  if (corsOptions) {
    app.use(cors(corsOptions))
  }

  app.use(express.json({ limit: MAX_JSON_BODY_BYTES }))

  const signInLimiter = rateLimit({
    windowMs: SIGN_IN_RATE_LIMIT?.windowMs ?? DEFAULT_RATE_LIMIT_WINDOW_MS,
    limit: SIGN_IN_RATE_LIMIT?.max ?? DEFAULT_RATE_LIMIT_MAX,
    skipSuccessfulRequests: true,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      message: 'Too many login attempts. Please try again later.',
    },
  })

  app.post(
    '/api/sign-in',
    signInLimiter,
    Wrap(async (req: Request, res: Response) => {
      const { password } = req.body ?? {}
      if (typeof password !== 'string' || password.length === 0) {
        return res.status(400).json({
          message: 'Password is required, but not provided in request.',
        })
      }
      if (password.length > MAX_PASSWORD_LENGTH) {
        return res.status(401).json({
          message: 'Invalid Password.',
        })
      }

      if (!VerifyPassword(password)) {
        return res.status(401).json({
          message: 'Invalid Password.',
        })
      }

      const token = jwtHelper.GenerateToken()

      return res.status(200).json({
        message: 'Login Successful.',
        token,
      })
    }),
  )

  const RequireAuth: RequestHandler = (req, res, next) => {
    const authorizationHeader = req.headers.authorization
    if (!authorizationHeader || !authorizationHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        message: 'Unauthorized.',
      })
    }
    const token = authorizationHeader.slice('Bearer '.length).trim()
    if (!token || jwtHelper.VerifyToken(token) === null) {
      return res.status(401).json({
        message: 'Unauthorized.',
      })
    }
    next()
  }

  app.get(
    '/api/requests',
    RequireAuth,
    Wrap(async (req: Request, res: Response) => {
      try {
        await runtime.ready
      } catch {
        return res.status(503).json({
          message: 'TraceTrail database is not ready.',
        })
      }

      const { query, startIndex, itemsPerPage } = ParseRequestFilters(
        req.query as Record<string, unknown>,
      )

      const result = await Paginator.Paginate({
        model: runtime.getModel(),
        query,
        startIndex,
        itemsPerPage,
        sort: {
          _id: -1,
        },
      })

      return res.json({
        message: 'Requests fetched successfully.',
        version,
        ...result,
      })
    }),
  )

  app.use('/api', (_req, res) => {
    res.status(404).json({ message: 'Not Found.' })
  })

  app.use((req, res, next) => {
    if (
      req.method === 'GET' &&
      req.path === '/' &&
      req.originalUrl === req.baseUrl
    ) {
      return res.redirect(301, `${req.baseUrl}/`)
    }
    next()
  })

  const uiDir = path.resolve(__dirname, '../../ui')

  if (Config.TRACETRAIL_ENV === 'DEV') {
    const reactUiDir = path.resolve(__dirname, '../../react-ui')
    const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm'

    const reactAppHandle = spawn(npmCommand, ['run', 'start'], {
      cwd: reactUiDir,
      env: {
        ...process.env,
        BROWSER: 'none',
        VITE_API_BASE_URL: `http://localhost:${PORT}/tracetrail/`,
        PORT: String(REACT_APP_PORT),
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: process.platform !== 'win32',
    })

    reactAppHandle.stdout?.pipe(process.stdout)
    reactAppHandle.stderr?.pipe(process.stderr)
    reactAppHandle.on('error', (error) => {
      Logger.error(`Failed to start React dev server: ${error.message}`)
    })
    reactAppHandle.on('exit', (code, signal) => {
      if (code !== 0 && signal === null) {
        Logger.error(`React dev server exited with code ${code}`)
      }
    })

    let reactAppKilled = false
    const KillReactApp = () => {
      if (reactAppKilled) {
        return
      }
      reactAppKilled = true
      try {
        if (process.platform !== 'win32' && reactAppHandle.pid) {
          process.kill(-reactAppHandle.pid, 'SIGTERM')
        } else {
          reactAppHandle.kill('SIGTERM')
        }
      } catch {
        // Child already exited
      }
    }

    process.once('exit', KillReactApp)
    const signals: NodeJS.Signals[] = ['SIGINT', 'SIGTERM', 'SIGUSR2']
    for (const signal of signals) {
      const handler = () => {
        KillReactApp()
        process.removeListener(signal, handler)
        process.kill(process.pid, signal)
      }
      process.once(signal, handler)
    }

    app.use('/', (_req, res) =>
      res.redirect(`http://localhost:${REACT_APP_PORT}`),
    )
  } else {
    if (fs.existsSync(uiDir)) {
      app.use(express.static(uiDir))

      app.use((req, res, next) => {
        if (req.method === 'GET' && !req.path.startsWith('/api/')) {
          return res.sendFile(path.join(uiDir, 'index.html'))
        }
        next()
      })
    }
  }

  return app
}
