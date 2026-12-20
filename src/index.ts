import Dayjs from 'dayjs'
import mongoose from 'mongoose'
import { RequestHandler } from 'express'
import { Logger } from './core/logger'
import TrailTraceModel, { ITraceTrail } from './models/trace.model'
import { CreateMiddleware } from './core/middleware'
import server, { TServerCreationPayload } from './app/server'
import type { MongoMemoryServer } from 'mongodb-memory-server'

const CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1000

export interface TraceTrailOptions {
  DB_CONNECTION_OPTIONS?: mongoose.ConnectOptions
  AUTO_CLEAN_RECORDS_OLDER_THAN?: number
  AUTO_CLEAN_RECORDS_OLDER_THAN_UNIT?: Dayjs.ManipulateType
  USE_IN_MEMORY_DB?: boolean
  MAX_PAYLOAD_BYTES?: number
  REDACT_HEADERS?: string[]
  REDACT_BODY_KEYS?: string[]
}

export class TraceTrail {
  private connection: mongoose.Connection | null = null
  private model: mongoose.Model<ITraceTrail> | null = null
  private memoryServer: MongoMemoryServer | null = null
  private cleanupTimer: NodeJS.Timeout | null = null
  private readonly cleanupOlderThan: number
  private readonly cleanupUnit: Dayjs.ManipulateType

  public readonly ready: Promise<void>
  public readonly MiddleWare: RequestHandler

  constructor(DB_CONNECTION_STRING?: string, OPTIONS: TraceTrailOptions = {}) {
    const {
      DB_CONNECTION_OPTIONS = {},
      AUTO_CLEAN_RECORDS_OLDER_THAN = 60,
      AUTO_CLEAN_RECORDS_OLDER_THAN_UNIT = 'days',
      USE_IN_MEMORY_DB = false,
      MAX_PAYLOAD_BYTES,
      REDACT_HEADERS,
      REDACT_BODY_KEYS,
    } = OPTIONS

    if (!DB_CONNECTION_STRING && !USE_IN_MEMORY_DB) {
      throw new Error(
        'TraceTrail requires a MongoDB connection string. Pass one to the constructor or set { USE_IN_MEMORY_DB: true } for local development.',
      )
    }

    this.cleanupOlderThan = AUTO_CLEAN_RECORDS_OLDER_THAN
    this.cleanupUnit = AUTO_CLEAN_RECORDS_OLDER_THAN_UNIT

    this.MiddleWare = CreateMiddleware({
      onRecord: async (record) => {
        await this.ready
        await this.GetModel().insertMany([record as unknown as ITraceTrail])
      },
      maxPayloadBytes: MAX_PAYLOAD_BYTES,
      redactHeaders: REDACT_HEADERS,
      redactBodyKeys: REDACT_BODY_KEYS,
    })

    this.ready = this.Initialize(DB_CONNECTION_STRING, DB_CONNECTION_OPTIONS)
    this.ready.catch((error) => {
      Logger.error(
        `TraceTrail initialization failed: ${error?.message ?? error}`,
      )
    })
  }

  private async Initialize(
    DB_CONNECTION_STRING?: string,
    DB_CONNECTION_OPTIONS: mongoose.ConnectOptions = {},
  ) {
    let connectionString = DB_CONNECTION_STRING

    if (!connectionString) {
      const { MongoMemoryServer } = await import('mongodb-memory-server')
      this.memoryServer = await MongoMemoryServer.create({
        instance: { dbName: 'tracetrail' },
      })
      const baseUri = this.memoryServer.getUri()
      connectionString = baseUri.endsWith('/')
        ? `${baseUri}tracetrail`
        : `${baseUri}/tracetrail`
    }

    const connection = mongoose.createConnection(
      connectionString,
      DB_CONNECTION_OPTIONS,
    )
    await connection.asPromise()
    this.connection = connection
    this.model = TrailTraceModel(connection)

    if (this.cleanupOlderThan && this.cleanupOlderThan > 0) {
      await this.RunCleanup()
      this.cleanupTimer = setInterval(() => {
        void this.RunCleanup()
      }, CLEANUP_INTERVAL_MS)
      this.cleanupTimer.unref?.()
    }
  }

  private GetModel(): mongoose.Model<ITraceTrail> {
    if (!this.model) {
      throw new Error('TraceTrail is not ready yet.')
    }
    return this.model
  }

  private async RunCleanup() {
    if (!this.cleanupOlderThan || this.cleanupOlderThan <= 0) {
      return
    }
    try {
      await this.GetModel().deleteMany({
        updatedAt: {
          $lt: Dayjs()
            .subtract(this.cleanupOlderThan, this.cleanupUnit)
            .toDate(),
        },
      })
    } catch (error) {
      Logger.error(error)
    }
  }

  UI(params?: TServerCreationPayload) {
    return server(
      {
        ...params,
      },
      {
        getModel: () => this.GetModel(),
        ready: this.ready,
      },
    )
  }

  async close(): Promise<void> {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer)
      this.cleanupTimer = null
    }
    if (this.connection) {
      await this.connection.close().catch((error) => Logger.error(error))
      this.connection = null
      this.model = null
    }
    if (this.memoryServer) {
      await this.memoryServer.stop().catch((error) => Logger.error(error))
      this.memoryServer = null
    }
  }
}
