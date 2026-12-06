const apiBase = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '')

export class ApiError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

let accessToken: string | null = null
let refreshRequest: Promise<string> | null = null
let logoutPending = false
const expiryListeners = new Set<() => void>()

export function onSessionExpired(listener: () => void) {
  expiryListeners.add(listener)
  return () => { expiryListeners.delete(listener) }
}

async function send<T>(path: string, init: RequestInit, token?: string): Promise<T> {
  const headers = new Headers(init.headers)
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  if (token) headers.set('Authorization', `Bearer ${token}`)

  const response = await fetch(`${apiBase}${path}`, {
    ...init,
    headers,
    credentials: 'include',
  })
  if (response.ok) return response.json() as Promise<T>

  const error = await response.json().catch(() => null) as { message?: string } | null
  throw new ApiError(response.status, error?.message ?? `HTTP ${response.status}`)
}

function refreshToken() {
  refreshRequest ??= send<{ accessToken: string }>('/auth/refresh', { method: 'POST' })
    .then(({ accessToken: token }) => {
      accessToken = token
      return token
    })
    .finally(() => { refreshRequest = null })
  return refreshRequest
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const sentToken = accessToken
  if (!sentToken || logoutPending) throw new ApiError(401, 'Сессия завершена')

  try {
    return await send<T>(path, init, sentToken)
  } catch (error) {
    if (
      !(error instanceof ApiError) || error.status !== 401 ||
      !accessToken || logoutPending || init.signal?.aborted
    ) throw error
  }

  let renewedToken: string | undefined
  try {
    renewedToken = accessToken && accessToken !== sentToken ? accessToken : await refreshToken()
    init.signal?.throwIfAborted()
    if (logoutPending || accessToken !== renewedToken) {
      throw new DOMException('Session changed', 'AbortError')
    }
    return await send<T>(path, init, renewedToken)
  } catch (error) {
    if (
      error instanceof ApiError && error.status === 401 && !logoutPending &&
      accessToken === (renewedToken ?? sentToken)
    ) {
      accessToken = null
      expiryListeners.forEach((listener) => listener())
    }
    throw error
  }
}

export async function restoreSession<T>(): Promise<T | null> {
  try {
    return await send<T>('/users/me', {}, accessToken ?? await refreshToken())
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      accessToken = null
      return null
    }
    throw error
  }
}

export async function signIn<T>(email: string, password: string): Promise<T> {
  const tokens = await send<{ accessToken: string }>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  })
  accessToken = tokens.accessToken
  return apiFetch<T>('/users/me')
}

export async function signOut() {
  logoutPending = true
  try {
    await refreshRequest?.catch(() => null)
    await send('/auth/logout', { method: 'POST' })
    accessToken = null
  } finally {
    logoutPending = false
  }
}

export function apiMessage(error: unknown, fallback: string) {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Проверьте почту и пароль или войдите снова.'
    if (error.status === 403) return 'У вас нет доступа к этому действию.'
    if (error.status === 404) return 'Эта страница или запись недоступна.'
    if (error.status === 413) return 'Файл слишком большой.'
    if (error.status === 429) return 'Слишком много запросов. Попробуйте чуть позже.'
    if (error.status >= 500) return fallback
    return error.message
  }
  return fallback
}
