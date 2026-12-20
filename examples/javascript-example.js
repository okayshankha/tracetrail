const { TraceTrail } = require('../dist')
const express = require('express')

const app = express()
const port = 4444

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

app.use(traceTrail.MiddleWare)

app.get('/', (req, res) => {
  res.json({ Hello: 'World!' })
})

const httpServer = app.listen(port, () => {
  console.log(`Example app listening on port ${port}`)
})

const Shutdown = async () => {
  httpServer.close()
  await traceTrail.close()
  process.exit(0)
}

process.once('SIGINT', Shutdown)
process.once('SIGTERM', Shutdown)
