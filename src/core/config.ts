function ParsePositiveInt(value: string | undefined): number | undefined {
  if (!value) {
    return undefined
  }
  const parsed = Number.parseInt(value, 10)
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return undefined
  }
  return parsed
}

export const Config = {
  get TRACETRAIL_ENV() {
    return process.env.TRACETRAIL_ENV || 'PROD'
  },
  get PORT() {
    return ParsePositiveInt(process.env.PORT) ?? 7777
  },
  get REACT_APP_PORT() {
    return ParsePositiveInt(process.env.REACT_APP_PORT)
  },
}
