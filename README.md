# Tracetrail

Tracetrail is a request logger for Express (and Express-like) apps. It records request and response payloads, status codes and timings, and ships an embedded UI to browse, filter and replay them.

## Installation

```bash
npm install tracetrail
```

## Usage

CommonJS:

```javascript
const { TraceTrail } = require('tracetrail')
```

ES modules:

```javascript
import { TraceTrail } from 'tracetrail'
import express from 'express'

const port = 4444
const app = express()

const traceTrail = new TraceTrail('mongodb://localhost:27017/TraceTrail', {
  AUTO_CLEAN_RECORDS_OLDER_THAN: 10,         // Optional [Default: 60]
  AUTO_CLEAN_RECORDS_OLDER_THAN_UNIT: 'days' // Optional [Default: days]
})

app.use(traceTrail.MiddleWare)

app.listen(port, () => {
  console.log(`App listening on port ${port}`)
})
```

The database connection is required. For local development you can opt into an in-memory MongoDB instead:

```javascript
const traceTrail = new TraceTrail(undefined, {
  USE_IN_MEMORY_DB: true,
})
```

Call `await traceTrail.close()` during graceful shutdown to close the database connection and cleanup timer.

## UI

```javascript
app.use(
  '/tracetrail',
  traceTrail.UI({
    LOGIN_PASSWORD: 'choose-a-strong-password',
    // SALT_ROUNDS: 12,                          // Optional [Default: 12] scrypt cost exponent (clamped 10-15)
    // SECRET_KEY: process.env.SECRET_KEY,       // Optional [Default: generated and persisted per key directory]
    // JWT_EXPIRY_SECS: 60 * 60 * 24,            // Optional [Default: 1 day]
    // CORS_ORIGIN: 'https://your-ui.example',   // Optional [Default: same-origin in production]
  }),
)
```

## Options

### `new TraceTrail(connectionString, options)`

| Option | Default | Description |
| --- | --- | --- |
| `DB_CONNECTION_OPTIONS` | `{}` | Passed to `mongoose.createConnection` |
| `AUTO_CLEAN_RECORDS_OLDER_THAN` | `60` | Delete records older than this value; set `0` to disable |
| `AUTO_CLEAN_RECORDS_OLDER_THAN_UNIT` | `'days'` | Dayjs unit for the cleanup age |
| `USE_IN_MEMORY_DB` | `false` | Opt-in in-memory MongoDB when no connection string is given |
| `MAX_PAYLOAD_BYTES` | `1048576` | Payloads larger than this are stored truncated |
| `REDACT_HEADERS` | common sensitive headers | Extra header names to redact |
| `REDACT_BODY_KEYS` | common sensitive keys | Extra body keys to redact |

The middleware captures `res.json`, `res.send`, empty responses and request/response headers, query, params, body, status code and timing.

### `traceTrail.UI(options)`

| Option | Default | Description |
| --- | --- | --- |
| `LOGIN_PASSWORD` | `TRACETRAIL_LOGIN_PASSWORD` or `'1234'` | UI login password. A warning is logged when the default is used |
| `SALT_ROUNDS` | `12` | scrypt cost exponent (`2^12`), clamped to `10-15` |
| `KEY_LEN` | `64` | Derived key length |
| `SECRET_KEY` | Generated secret persisted in the key directory | Passphrase used to encrypt the RSA private key |
| `JWT_EXPIRY_SECS` | `86400` (1 day) | JWT lifetime in seconds |
| `KEY_DIR` | `TRACETRAIL_KEY_DIR` or `~/.tracetrail/keys` | Where RSA keys and the generated secret are stored (mode `0700`, files `0600`) |
| `CORS_ORIGIN` | Same-origin in production; local dev ports in DEV | `true` allows any origin, `false` disables CORS, string/array restricts origins |
| `SIGN_IN_RATE_LIMIT` | `{ windowMs: 900000, max: 10 }` | Rate limit for failed sign-in attempts per IP |
| `MAX_JSON_BODY_BYTES` | `'1mb'` | JSON body limit for UI API requests |

## Security notes

- Change the default UI password and provide a stable `SECRET_KEY` in production. Keys and the auto-generated secret persist across restarts.
- Password verification uses `scrypt` with a constant-time comparison, and failed sign-ins are rate limited.
- Sensitive headers (`authorization`, `cookie`, `set-cookie`, `proxy-authorization`) and common sensitive body keys (`password`, `token`, `secret`, `api_key`, etc.) are redacted before storage. Add more via `REDACT_HEADERS` / `REDACT_BODY_KEYS`.
- The UI API validates filter query parameters against an allowlist, so raw MongoDB operators cannot be injected through `req.query`.
- In production the UI server only enables CORS for the same origin unless `CORS_ORIGIN` is set. The `X-Powered-By` header is disabled.
- Payloads are sanitized for circular references, `BigInt` and `Buffer` values, and truncated at `MAX_PAYLOAD_BYTES` to avoid exceeding MongoDB's document size limit.

## Developers Guide

1. Clone the repository.
2. Install dependencies with `npm i`. This also installs `react-ui` dependencies when they are missing. If that step fails, run `npm install --legacy-peer-deps` inside `react-ui`.
3. Copy `.env.example` to `.env` and adjust values. `TRACETRAIL_DB_URL` is optional in dev; when omitted `dev/index.ts` uses the in-memory MongoDB fallback.
4. Run `npm run dev`.

With the default ports:

- Backend API and UI mount: `http://localhost:7777`
- React dev server (Vite): `http://localhost:7778`
- UI: `http://localhost:7777/tracetrail`

Useful scripts:

| Script | Description |
| --- | --- |
| `npm run dev` | Start backend and React dev server |
| `npm run build` | Build backend (`dist/`) and UI (`ui/`) |
| `npm run build:lib` | Build backend only |
| `npm run build-ui` | Build UI only |
| `npm run lint` / `npm run lint:fix` | Lint backend and UI with ESLint |
| `npm run typecheck` | Typecheck backend sources |
| `npm test` | Run backend and UI tests |
| `npm run test:backend` / `npm run test:ui` | Run one test suite |
| `npm run example:js` / `npm run example:ts` | Run the example apps |

You can also run the examples directly from the `examples` folder; update `TRACETRAIL_DB_URL` or rely on the in-memory fallback.

## License

GNU AGPLv3
