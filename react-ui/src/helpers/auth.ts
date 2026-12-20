const TOKEN_STORAGE_KEY = 'tracetrail_token'

export function GetAuthToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY)
}

export function SetAuthToken(token: string): void {
  localStorage.setItem(TOKEN_STORAGE_KEY, token)
}

export function ClearAuthToken(): void {
  localStorage.removeItem(TOKEN_STORAGE_KEY)
}
