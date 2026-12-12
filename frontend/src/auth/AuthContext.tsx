import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { AuthContext } from './context'
import { sessionIdentity } from './sessionIdentity'
import {
  login as apiLogin,
  logout as apiLogout,
  refreshAuth,
  register as apiRegister,
  type AuthUser,
} from '../api/auth'
import {
  ACCESS_TOKEN_KEY,
  REFRESH_TOKEN_KEY,
  USER_KEY,
} from '../api/client'

/** Runtime shape check for the stored user: valid JSON with the wrong
 * shape (e.g. `{}`) must not pass as a logged-in session. */
function isAuthUser(value: unknown): value is AuthUser {
  if (typeof value !== 'object' || value === null) return false
  const user = value as Record<string, unknown>
  return (
    // The backend id is an integer AutoField; accept numbers as well as
    // string ids so real sessions are not rejected at boot.
    ((typeof user.id === 'string' && user.id !== '') ||
      (typeof user.id === 'number' && Number.isFinite(user.id))) &&
    typeof user.email === 'string' &&
    user.email.includes('@') &&
    typeof user.full_name === 'string' &&
    (user.role === 'user' || user.role === 'admin')
  )
}

/**
 * Refresh tokens rotate server-side: presenting the same token twice
 * (React StrictMode double-invokes effects in dev, and the boot effect
 * can race a remount) would blacklist it on the first use and fail the
 * second, clearing the session. Share one in-flight boot refresh per
 * token value.
 */
let bootRefreshInFlight: {
  token: string
  promise: ReturnType<typeof refreshAuth>
} | null = null

function bootRefresh(token: string): ReturnType<typeof refreshAuth> {
  if (bootRefreshInFlight?.token === token) return bootRefreshInFlight.promise
  const promise = refreshAuth(token).finally(() => {
    if (bootRefreshInFlight?.promise === promise) bootRefreshInFlight = null
  })
  bootRefreshInFlight = { token, promise }
  return promise
}

function storeSession(access: string, refresh: string, user: AuthUser) {
  // Unpublish the old identity before swapping its credentials, then
  // publish a new identity even when the same account signs in again.
  const sessionKey = JSON.stringify({
    ...user,
    session: crypto.getRandomValues(new Uint32Array(4)).join('-'),
  })
  localStorage.removeItem(USER_KEY)
  localStorage.setItem(ACCESS_TOKEN_KEY, access)
  localStorage.setItem(REFRESH_TOKEN_KEY, refresh)
  localStorage.setItem(USER_KEY, sessionKey)
  return { user, sessionKey }
}

function clearSession() {
  localStorage.removeItem(USER_KEY)
  localStorage.removeItem(ACCESS_TOKEN_KEY)
  localStorage.removeItem(REFRESH_TOKEN_KEY)
}

function readUser(sessionKey: string | null): AuthUser | null {
  if (sessionKey === null) return null
  try {
    const parsed: unknown = JSON.parse(sessionKey)
    return isAuthUser(parsed) ? parsed : null
  } catch {
    return null
  }
}

// Expiry is a scheduling hint. The API still authenticates every request
// and the interceptor refreshes on a 401. Avoid spending the same rotating
// refresh token twice when a visitor reloads during startup.
function hasFreshAccess(user: AuthUser) {
  const token = localStorage.getItem(ACCESS_TOKEN_KEY)
  if (!token) return false
  const parts = token.split('.')
  if (parts.length !== 3 || !parts[2]) return false
  try {
    const claims = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')))
    return claims.token_type === 'access' &&
      String(claims.user_id) === String(user.id) &&
      typeof claims.exp === 'number' && claims.exp * 1000 > Date.now() + 30_000
  } catch {
    return false
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<{ user: AuthUser; sessionKey: string } | null>(null)
  const user = session?.user ?? null
  const sessionKey = session?.sessionKey ?? null
  const [isLoading, setIsLoading] = useState(true)

  useLayoutEffect(() => {
    sessionIdentity.current = sessionKey
    return () => { sessionIdentity.current = undefined }
  }, [sessionKey])

  // Restore an existing session and renew only when needed.
  useEffect(() => {
    function syncSession(event: StorageEvent) {
      if (event.storageArea !== localStorage) return
      if (event.key !== USER_KEY && event.key !== REFRESH_TOKEN_KEY && event.key !== null) {
        return
      }
      const storedKey = localStorage.getItem(USER_KEY)
      // A sign-in briefly unpublishes its identity while replacing tokens.
      // Wait for the published identity, or the refresh removal on sign-out.
      if (!storedKey && localStorage.getItem(REFRESH_TOKEN_KEY)) return
      const storedUser = readUser(storedKey)
      setSession((current) => {
        if (storedKey === current?.sessionKey) return current
        return storedKey && storedUser ? { user: storedUser, sessionKey: storedKey } : null
      })
      setIsLoading(false)
    }

    window.addEventListener('storage', syncSession)
    let cancelled = false
    const cleanup = () => {
      cancelled = true
      window.removeEventListener('storage', syncSession)
    }
    const storedKey = localStorage.getItem(USER_KEY)
    const refresh = localStorage.getItem(REFRESH_TOKEN_KEY)
    if (!storedKey || !refresh) {
      setIsLoading(false)
      return cleanup
    }
    const storedUser = readUser(storedKey)
    if (!storedUser) {
      clearSession()
      setIsLoading(false)
      return cleanup
    }
    const ownsRefresh = () => !cancelled &&
      localStorage.getItem(USER_KEY) === storedKey &&
      localStorage.getItem(REFRESH_TOKEN_KEY) === refresh
    setSession({ user: storedUser, sessionKey: storedKey })
    if (hasFreshAccess(storedUser)) {
      setIsLoading(false)
      return cleanup
    }
    bootRefresh(refresh)
      .then((res) => {
        if (ownsRefresh() && res?.access) {
          localStorage.setItem(ACCESS_TOKEN_KEY, res.access)
          if (res.refresh) {
            localStorage.setItem(REFRESH_TOKEN_KEY, res.refresh)
          }
        }
      })
      .catch(() => {
        if (ownsRefresh()) clearSession()
        if (!cancelled && localStorage.getItem(USER_KEY) === null) setSession(null)
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false)
      })
    return cleanup
  }, [])

  const login = useCallback(async (email: string, password: string) => {
    const res = await apiLogin({ email, password })
    setSession(storeSession(res.access, res.refresh, res.user))
  }, [])

  const register = useCallback(
    async (
      email: string,
      fullName: string,
      password: string,
      password2: string,
    ) => {
      const res = await apiRegister({
        email,
        full_name: fullName,
        password,
        password2,
      })
      setSession(storeSession(res.access, res.refresh, res.user))
    },
    [],
  )

  const logout = useCallback(() => {
    if (localStorage.getItem(USER_KEY) !== sessionIdentity.current) return
    const refresh = localStorage.getItem(REFRESH_TOKEN_KEY)
    clearSession()
    setSession(null)
    // Revoke server-side too (blacklist); local state is already clear,
    // so a failed call only means the token dies by expiry instead.
    if (refresh) void apiLogout(refresh).catch(() => undefined)
  }, [])

  const value = useMemo(
    () => ({
      user,
      sessionKey,
      isAuthenticated: user !== null,
      isLoading,
      login,
      register,
      logout,
    }),
    [user, sessionKey, isLoading, login, register, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
