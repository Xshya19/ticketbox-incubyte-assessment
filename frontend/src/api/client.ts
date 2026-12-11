import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios'

export const ACCESS_TOKEN_KEY = 'ticketbox_access_token'
export const REFRESH_TOKEN_KEY = 'ticketbox_refresh_token'
export const USER_KEY = 'ticketbox_user'

const REFRESH_PATH = '/auth/refresh'

interface SessionRequest extends InternalAxiosRequestConfig {
  _retryForSession?: () => boolean
}

const requestSessions = new WeakMap<SessionRequest, string | null>()

/** Axios instance for the TicketBox API, with JWT auth attached. */
export const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_URL ?? 'http://localhost:8000/api',
})

apiClient.interceptors.request.use((config: SessionRequest) => {
  // SimpleJWT authenticates refresh requests using the token in the body.
  // An expired Bearer token causes DRF to reject the request before that.
  if (config.url?.includes(REFRESH_PATH)) {
    const refresh: unknown = config.data?.refresh
    if (typeof refresh === 'string') requestSessions.set(config, refresh)
    config.headers.delete('Authorization')
    return config
  }

  // A retry goes through the request interceptor asynchronously again.
  if (config._retryForSession && !config._retryForSession()) {
    throw new axios.CanceledError('Session changed before the request could be retried')
  }

  requestSessions.set(config, localStorage.getItem(REFRESH_TOKEN_KEY))
  const token = localStorage.getItem(ACCESS_TOKEN_KEY)
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

function isCurrentSession(refresh: string | null | undefined) {
  return localStorage.getItem(REFRESH_TOKEN_KEY) === refresh
}

function expireSession() {
  localStorage.removeItem(ACCESS_TOKEN_KEY)
  localStorage.removeItem(REFRESH_TOKEN_KEY)
  localStorage.removeItem(USER_KEY)

  if (window.location.pathname !== '/login') {
    window.location.href = '/login'
  }
}

// Concurrent 401s share a refresh only when they belong to the same session.
const inFlightRefreshes = new Map<string, Promise<void>>()

function refreshAccessToken(refresh: string): Promise<void> {
  const inFlight = inFlightRefreshes.get(refresh)
  if (inFlight) return inFlight

  const pending = apiClient
    .post<{ access: string }>(REFRESH_PATH, { refresh })
    .then(({ data }) => {
      if (isCurrentSession(refresh)) {
        localStorage.setItem(ACCESS_TOKEN_KEY, data.access)
      }
    })
    .finally(() => {
      inFlightRefreshes.delete(refresh)
    })
  inFlightRefreshes.set(refresh, pending)
  return pending
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original: SessionRequest | undefined = error.config
    if (error.response?.status !== 401 || !original) throw error

    const refresh = requestSessions.get(original)
    if (!isCurrentSession(refresh)) throw error

    if (original.url?.includes(REFRESH_PATH) || original._retryForSession) {
      expireSession()
      throw error
    }

    try {
      if (!refresh) throw new Error('No refresh token')
      await refreshAccessToken(refresh)
    } catch (refreshError) {
      if (isCurrentSession(refresh)) expireSession()
      throw refreshError
    }

    if (!isCurrentSession(refresh)) throw error

    original._retryForSession = () => isCurrentSession(refresh)
    return apiClient(original)
  },
)
