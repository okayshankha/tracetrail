# TraceTrail UI

React + Vite frontend for the Tracetrail package. In normal development it is started automatically by the root `npm run dev` command, listening on port `7778` by default.

Standalone commands:

```bash
npm install --legacy-peer-deps
npm run start   # Vite dev server (PORT env overrides the default port 3001)
npm run build   # Typechecks and builds into ../ui
npm run lint
npm test
```

For local development against a separate backend, set:

```bash
VITE_API_BASE_URL=http://localhost:4444/tracetrail/
```
