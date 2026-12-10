import axios from 'axios'

export const ACCESS_TOKEN_KEY = 'ticketbox_access_token'
export const REFRESH_TOKEN_KEY = 'ticketbox_refresh_token'
export const USER_KEY = 'ticketbox_user'

/** Axios instance for the TicketBox API, with JWT auth attached. */
export const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_URL ?? 'http://localhost:8000/api',
})

apiClient.interceptors.request.use((config) => {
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

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config as
      | (typeof error.config & { _retry?: boolean })
      | undefined
    const url = String(original?.url ?? '')
    // On 401, try ONE refresh with the refresh token and retry the
    // original request once. The refresh request itself never retries.
    if (
      error.response?.status === 401 &&
      original &&
      !original._retry &&
      !url.includes('/auth/refresh')
    ) {
      original._retry = true
      const refresh = localStorage.getItem(REFRESH_TOKEN_KEY)
      if (refresh) {
        try {
          const { data } = await apiClient.post<{ access: string }>(
            '/auth/refresh',
            { refresh },
          )
          localStorage.setItem(ACCESS_TOKEN_KEY, data.access)
          return await apiClient(original)
        } catch {
          // Refresh failed — fall through to clearing + redirect.
        }
      }
      clearAuthStorage()
      redirectToLogin()
    }
    return Promise.reject(error)
  },
)
