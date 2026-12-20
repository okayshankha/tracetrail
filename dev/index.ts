import Express from 'express'
import dotenv from 'dotenv'

dotenv.config()
process.env.TRACETRAIL_ENV = process.env.TRACETRAIL_ENV || 'DEV'

const Config = {
  DB_URL: process.env.TRACETRAIL_DB_URL || process.env.DB_URL,
  LOGIN_PASSWORD: process.env.TRACETRAIL_LOGIN_PASSWORD,
  SECRET_KEY: process.env.SECRET_KEY,
  PORT: process.env.PORT || 7777,
}

import { TraceTrail } from '../src/index'
import { Logger } from '../src/core/logger'

const app = Express()

const traceTrail = new TraceTrail(Config.DB_URL, {
  AUTO_CLEAN_RECORDS_OLDER_THAN: 10, // Optional [Default: 60]
  AUTO_CLEAN_RECORDS_OLDER_THAN_UNIT: 'days', // Optional [Default: days]
  USE_IN_MEMORY_DB: !Config.DB_URL,
})

// Get the UI
app.use(
  '/tracetrail',
  traceTrail.UI({
    LOGIN_PASSWORD: Config.LOGIN_PASSWORD as string, // Optional [Default: 1234]
    SECRET_KEY: Config.SECRET_KEY, // Optional [Default: Auto]
    // SALT_ROUNDS: 10,                               // Optional [Default: 12]
    // JWT_EXPIRY_SECS: 60 * 60 * 24,                 // Optional [Default: 1 day ]
  }),
)

// You need to use traceTrail.MiddleWare to make this package work.
app.use(traceTrail.MiddleWare)

app.get('/ping', (_req, res) => {
  res.status(200).json({
    message: 'Success',
    statusCode: 200,
  })
})

const httpServer = app.listen(Config.PORT, () => {
  Logger.info(`Server listening on port ${Config.PORT}`)
})

const Shutdown = async () => {
  httpServer.close()
  await traceTrail.close()
  process.exit(0)
}

process.once('SIGINT', Shutdown)
process.once('SIGTERM', Shutdown)
