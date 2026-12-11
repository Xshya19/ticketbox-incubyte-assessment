import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { AuthContext } from './context'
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
  localStorage.setItem(ACCESS_TOKEN_KEY, access)
  localStorage.setItem(REFRESH_TOKEN_KEY, refresh)
  // There is no /api/auth/me endpoint, so the user object from
  // login/register is stored alongside the tokens and restored on load.
  localStorage.setItem(USER_KEY, JSON.stringify(user))
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  // On app load, if a refresh token exists, silently refresh and keep
  // the stored user session alive across reloads.
  useEffect(() => {
    const storedUser = localStorage.getItem(USER_KEY)
    const refresh = localStorage.getItem(REFRESH_TOKEN_KEY)
    if (!storedUser || !refresh) {
      setIsLoading(false)
      return
    }
    let parsedUser: AuthUser
    try {
      const parsed: unknown = JSON.parse(storedUser)
      if (!isAuthUser(parsed)) throw new Error('stored user has wrong shape')
      parsedUser = parsed
    } catch {
      // A corrupt or stale stored user must not prevent the app from
      // booting — drop the broken session and continue unauthenticated.
      localStorage.removeItem(ACCESS_TOKEN_KEY)
      localStorage.removeItem(REFRESH_TOKEN_KEY)
      localStorage.removeItem(USER_KEY)
      setIsLoading(false)
      return
    }
    let cancelled = false
    setUser(parsedUser)
    bootRefresh(refresh)
      .then((res) => {
        if (!cancelled && res?.access) {
          localStorage.setItem(ACCESS_TOKEN_KEY, res.access)
          if (res.refresh) {
            localStorage.setItem(REFRESH_TOKEN_KEY, res.refresh)
          }
        }
      })
      .catch(() => {
        if (cancelled) return
        localStorage.removeItem(ACCESS_TOKEN_KEY)
        localStorage.removeItem(REFRESH_TOKEN_KEY)
        localStorage.removeItem(USER_KEY)
        setUser(null)
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const login = useCallback(async (email: string, password: string) => {
    const res = await apiLogin({ email, password })
    storeSession(res.access, res.refresh, res.user)
    setUser(res.user)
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
      storeSession(res.access, res.refresh, res.user)
      setUser(res.user)
    },
    [],
  )

  const logout = useCallback(() => {
    const refresh = localStorage.getItem(REFRESH_TOKEN_KEY)
    localStorage.removeItem(ACCESS_TOKEN_KEY)
    localStorage.removeItem(REFRESH_TOKEN_KEY)
    localStorage.removeItem(USER_KEY)
    setUser(null)
    // Revoke server-side too (blacklist); local state is already clear,
    // so a failed call only means the token dies by expiry instead.
    if (refresh) void apiLogout(refresh).catch(() => undefined)
  }, [])

  const value = useMemo(
    () => ({
      user,
      isAuthenticated: user !== null,
      isLoading,
      login,
      register,
      logout,
    }),
    [user, isLoading, login, register, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
