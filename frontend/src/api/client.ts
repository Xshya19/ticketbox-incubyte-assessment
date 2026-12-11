import axios from 'axios'

export const ACCESS_TOKEN_KEY = 'ticketbox_access_token'
export const REFRESH_TOKEN_KEY = 'ticketbox_refresh_token'
export const USER_KEY = 'ticketbox_user'

/** Axios instance for the TicketBox API, with JWT auth attached. */
export const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_URL ?? 'http://localhost:8000/api',
})

apiClient.interceptors.request.use((config) => {
  // SimpleJWT refresh is public and authenticates with the refresh token
  // in its body. Sending an expired access token as a Bearer header makes
  // DRF reject the request before the refresh view can process that body.
  if (config.url?.includes('/auth/refresh')) {
    config.headers.delete('Authorization')
    return config
  }

  const token = localStorage.getItem(ACCESS_TOKEN_KEY)
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

function clearAuthStorage() {
  localStorage.removeItem(ACCESS_TOKEN_KEY)
  localStorage.removeItem(REFRESH_TOKEN_KEY)
  localStorage.removeItem(USER_KEY)
}

function redirectToLogin() {
  if (window.location.pathname !== '/login') {
    window.location.href = '/login'
  }
}

/**
 * The in-flight refresh, shared by every request that hits a 401 at
 * the same time — concurrent 401s wait on one refresh instead of each
 * triggering their own. Reset once the refresh settles.
 */
let inFlightRefresh: Promise<string> | null = null

function refreshAccessToken(): Promise<string> {
  if (inFlightRefresh) return inFlightRefresh
  const refresh = localStorage.getItem(REFRESH_TOKEN_KEY)
  if (!refresh) {
    return Promise.reject(new Error('No refresh token'))
  }
  inFlightRefresh = apiClient
    .post<{ access: string }>('/auth/refresh', { refresh })
    .then(({ data }) => {
      localStorage.setItem(ACCESS_TOKEN_KEY, data.access)
      return data.access
    })
    .finally(() => {
      inFlightRefresh = null
    })
  return inFlightRefresh
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config as
      | (typeof error.config & { _retry?: boolean })
      | undefined
    const url = String(original?.url ?? '')
    if (error.response?.status !== 401 || !original) {
      return Promise.reject(error)
    }
    // A 401 that will not be retried — the refresh request itself, or
    // a request that already retried once — means the session is stale:
    // clear it and send the user to /login.
    if (url.includes('/auth/refresh') || original._retry) {
      clearAuthStorage()
      redirectToLogin()
      return Promise.reject(error)
    }
    // On 401, try ONE refresh with the refresh token and retry the
    // original request once. The retried request runs through this
    // interceptor again, so a second 401 lands in the branch above.
    original._retry = true
    try {
      await refreshAccessToken()
    } catch (refreshError) {
      clearAuthStorage()
      redirectToLogin()
      return Promise.reject(refreshError)
    }
    return apiClient(original)
  },
)
