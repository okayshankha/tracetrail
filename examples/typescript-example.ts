import dotenv from 'dotenv'
dotenv.config()

import { TraceTrail } from '../src'
import express from 'express'
import { Logger } from '../src/core/logger'

const app = express()
const port = 7777 // For testing with TS, do not change this port.

const traceTrail = new TraceTrail(process.env.TRACETRAIL_DB_URL, {
  AUTO_CLEAN_RECORDS_OLDER_THAN: 10, // Optional [Default: 60]
  AUTO_CLEAN_RECORDS_OLDER_THAN_UNIT: 'days', // Optional [Default: days]
  USE_IN_MEMORY_DB: !process.env.TRACETRAIL_DB_URL,
})

app.use(
  '/tracetrail',
  traceTrail.UI({
    LOGIN_PASSWORD: process.env.TRACETRAIL_LOGIN_PASSWORD || '1234', // Optional [Default: 1234]
    // SALT_ROUNDS: 10,                          // Optional [Default: 12]
    // SECRET_KEY: Config.SECRET_KEY as string,  // Optional [Default: Auto]
    // JWT_EXPIRY_SECS: 60 * 60 * 24,            // Optional [Default: 1 day]
  }),
)

// Following is an alternate way to configure your tracetrail
/*
    app.use(
      '/tracetrail',
      traceTrail.UI({
        SALT_ROUNDS: 12,
        LOGIN_PASSWORD: "LOGIN_PASSWORD_OF_YOUR_CHOICE or set process.env.TRACETRAIL_LOGIN_PASSWORD",
        SECRET_KEY: "SECRET_KEY_OF_YOUR_CHOICE",
        JWT_EXPIRY_SECS: 60 * 60 * 24, // 1 day
      }),
    )
*/

app.use(traceTrail.MiddleWare)

app.use((_req, res) => {
  res.json({ Hello: 'World!' + Date.now() })
})

const httpServer = app.listen(port, () => {
  Logger.info(`Example app listening on port ${port}`)
})

const Shutdown = async () => {
  httpServer.close()
  await traceTrail.close()
  process.exit(0)
}

process.once('SIGINT', Shutdown)
process.once('SIGTERM', Shutdown)
