import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import {
  apiClient,
  ACCESS_TOKEN_KEY,
  REFRESH_TOKEN_KEY,
  USER_KEY,
} from '../src/api/client'

function adapterFor(
  handler: (config: {
    url?: string
    method?: string
    headers?: Record<string, unknown>
    data?: unknown
  }) => Promise<unknown> | unknown,
) {
  return vi.fn((config: never) => handler(config as never)) as never
}

function ok(data: unknown, config: unknown) {
  return Promise.resolve({
    data,
    status: 200,
    statusText: 'OK',
    headers: {},
    config,
  })
}

function unauthorized(config: unknown) {
  return Promise.reject({
    response: {
      status: 401,
      data: { error: { code: 'UNAUTHORIZED', message: 'Expired.' } },
      headers: {},
      config,
    },
    config,
  })
}

describe('apiClient token handling (deep)', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
  })

  afterEach(() => {
    apiClient.defaults.adapter = undefined as never
  })

  it('with no refresh token, a 401 never calls /auth/refresh and clears storage', async () => {
    localStorage.setItem(ACCESS_TOKEN_KEY, 'old-access')
    localStorage.setItem(
      USER_KEY,
      JSON.stringify({ id: 'u1', email: 'a@example.com', role: 'user' }),
    )
    const calls: string[] = []
    apiClient.defaults.adapter = adapterFor((config) => {
      calls.push(`${config.method ?? 'get'} ${config.url ?? ''}`)
      return unauthorized(config)
    })
    await expect(apiClient.get('/events')).rejects.toMatchObject({
      message: 'No refresh token',
    })
    expect(calls).toEqual(['get /events'])
    expect(localStorage.getItem(ACCESS_TOKEN_KEY)).toBeNull()
    expect(localStorage.getItem(USER_KEY)).toBeNull()
  })

  it('a 403 passes through untouched: no refresh, no storage clear', async () => {
    localStorage.setItem(ACCESS_TOKEN_KEY, 'access-1')
    localStorage.setItem(REFRESH_TOKEN_KEY, 'refresh-1')
    const calls: string[] = []
    apiClient.defaults.adapter = adapterFor((config) => {
      calls.push(`${config.method ?? 'get'} ${config.url ?? ''}`)
      return Promise.reject({
        response: {
          status: 403,
          data: { error: { code: 'FORBIDDEN', message: 'Admins only.' } },
          headers: {},
          config,
        },
        config,
      })
    })
    await expect(apiClient.get('/events')).rejects.toMatchObject({
      response: { status: 403 },
    })
    expect(calls).toEqual(['get /events'])
    expect(localStorage.getItem(ACCESS_TOKEN_KEY)).toBe('access-1')
    expect(localStorage.getItem(REFRESH_TOKEN_KEY)).toBe('refresh-1')
  })

  it('a network error (no response) passes through without a refresh attempt', async () => {
    localStorage.setItem(ACCESS_TOKEN_KEY, 'access-1')
    localStorage.setItem(REFRESH_TOKEN_KEY, 'refresh-1')
    const calls: string[] = []
    apiClient.defaults.adapter = adapterFor((config) => {
      calls.push(`${config.method ?? 'get'} ${config.url ?? ''}`)
      return Promise.reject(new Error('Network Error'))
    })
    await expect(apiClient.get('/events')).rejects.toThrow('Network Error')
    expect(calls).toEqual(['get /events'])
    expect(localStorage.getItem(ACCESS_TOKEN_KEY)).toBe('access-1')
  })

  it('the retried request carries the new access token', async () => {
    localStorage.setItem(ACCESS_TOKEN_KEY, 'old-access')
    localStorage.setItem(REFRESH_TOKEN_KEY, 'refresh-1')
    const seenAuth: unknown[] = []
    apiClient.defaults.adapter = adapterFor((config) => {
      const key = `${config.method ?? 'get'} ${config.url ?? ''}`
      if (key === 'get /events') {
        seenAuth.push(config.headers?.Authorization)
        if (seenAuth.length === 1) return unauthorized(config)
        return ok({ ok: true }, config)
      }
      if (key === 'post /auth/refresh') {
        return ok({ access: 'new-access' }, config)
      }
      return Promise.reject(new Error(`unexpected call ${key}`))
    })
    const res = await apiClient.get('/events')
    expect(res.data).toEqual({ ok: true })
    expect(seenAuth).toEqual(['Bearer old-access', 'Bearer new-access'])
    expect(localStorage.getItem(ACCESS_TOKEN_KEY)).toBe('new-access')
  })

  it('a successful refresh stores the new access token even when the retry then fails', async () => {
    // Refresh succeeds but the retried request 401s again (e.g. the
    // account was deactivated between the two calls): the session is
    // cleared, so the stored token must not be the stale one either.
    localStorage.setItem(ACCESS_TOKEN_KEY, 'old-access')
    localStorage.setItem(REFRESH_TOKEN_KEY, 'refresh-1')
    apiClient.defaults.adapter = adapterFor((config) => {
      const key = `${config.method ?? 'get'} ${config.url ?? ''}`
      if (key === 'get /events') return unauthorized(config)
      if (key === 'post /auth/refresh') {
        return ok({ access: 'new-access' }, config)
      }
      return Promise.reject(new Error(`unexpected call ${key}`))
    })
    await expect(apiClient.get('/events')).rejects.toMatchObject({
      response: { status: 401 },
    })
    expect(localStorage.getItem(ACCESS_TOKEN_KEY)).toBeNull()
    expect(localStorage.getItem(REFRESH_TOKEN_KEY)).toBeNull()
    expect(localStorage.getItem(USER_KEY)).toBeNull()
  })

  it.each(['success', 'failure'])(
    'ignores a delayed refresh %s from the previous session',
    async (outcome) => {
      localStorage.setItem(ACCESS_TOKEN_KEY, 'old-access')
      localStorage.setItem(REFRESH_TOKEN_KEY, 'old-refresh')
      const pendingRefresh = Promise.withResolvers<void>()
      const requests: string[] = []
      apiClient.defaults.adapter = adapterFor((config) => {
        requests.push(config.url ?? '')
        if (config.url === '/auth/refresh') {
          return pendingRefresh.promise.then(() =>
            outcome === 'success'
              ? ok({ access: 'refreshed-old-access' }, config)
              : unauthorized(config),
          )
        }
        return requests.length === 1
          ? unauthorized(config)
          : ok({ ok: true }, config)
      })

      const result = apiClient.get('/events').catch((error: unknown) => error)
      await vi.waitFor(() => {
        expect(requests).toEqual(['/events', '/auth/refresh'])
      })
      const newUser = JSON.stringify({
        id: 'new-user',
        email: 'new@example.com',
        full_name: 'New User',
        role: 'user',
      })
      localStorage.setItem(ACCESS_TOKEN_KEY, 'new-access')
      localStorage.setItem(REFRESH_TOKEN_KEY, 'new-refresh')
      localStorage.setItem(USER_KEY, newUser)
      pendingRefresh.resolve()

      const response = await result
      expect(localStorage.getItem(ACCESS_TOKEN_KEY)).toBe('new-access')
      expect(localStorage.getItem(REFRESH_TOKEN_KEY)).toBe('new-refresh')
      expect(localStorage.getItem(USER_KEY)).toBe(newUser)
      expect(requests).toEqual(['/events', '/auth/refresh'])
      expect(response).toMatchObject({ response: { status: 401 } })
    },
  )

  it('lets a new session refresh while the previous session is still refreshing', async () => {
    localStorage.setItem(ACCESS_TOKEN_KEY, 'old-access')
    localStorage.setItem(REFRESH_TOKEN_KEY, 'old-refresh')
    const oldRefresh = Promise.withResolvers<void>()
    const refreshes: string[] = []
    apiClient.defaults.adapter = adapterFor((config) => {
      if (config.url === '/auth/refresh') {
        const { refresh } = JSON.parse(String(config.data)) as { refresh: string }
        refreshes.push(refresh)
        if (refresh === 'old-refresh') {
          return oldRefresh.promise.then(() =>
            ok({ access: 'refreshed-old-access' }, config),
          )
        }
        return ok({ access: 'refreshed-new-access' }, config)
      }
      return config.headers?.Authorization === 'Bearer refreshed-new-access'
        ? ok({ ok: true }, config)
        : unauthorized(config)
    })

    const oldRequest = apiClient.get('/events').catch((error: unknown) => error)
    await vi.waitFor(() => expect(refreshes).toEqual(['old-refresh']))
    localStorage.setItem(ACCESS_TOKEN_KEY, 'new-access')
    localStorage.setItem(REFRESH_TOKEN_KEY, 'new-refresh')
    const newRequest = apiClient.get('/events').catch((error: unknown) => error)

    try {
      await vi.waitFor(() => {
        expect(refreshes).toEqual(['old-refresh', 'new-refresh'])
      })
      expect(await newRequest).toMatchObject({ data: { ok: true } })
    } finally {
      oldRefresh.resolve()
      await Promise.all([oldRequest, newRequest])
    }

    expect(await oldRequest).toMatchObject({ response: { status: 401 } })
    expect(localStorage.getItem(ACCESS_TOKEN_KEY)).toBe('refreshed-new-access')
  })

  it.each(['initial', 'retried'])(
    'ignores a delayed 401 from the previous session’s %s request',
    async (attempt) => {
      localStorage.setItem(ACCESS_TOKEN_KEY, 'old-access')
      localStorage.setItem(REFRESH_TOKEN_KEY, 'old-refresh')
      const pendingRequest = Promise.withResolvers<void>()
      const requests: unknown[] = []
      apiClient.defaults.adapter = adapterFor((config) => {
        if (config.url === '/auth/refresh') {
          return ok({ access: 'refreshed-old-access' }, config)
        }
        requests.push(config.headers?.Authorization)
        if (requests.length === (attempt === 'initial' ? 1 : 2)) {
          return pendingRequest.promise.then(() => unauthorized(config))
        }
        return unauthorized(config)
      })

      const result = apiClient.get('/events').catch((error: unknown) => error)
      await vi.waitFor(() => {
        expect(requests).toEqual(
          attempt === 'initial'
            ? ['Bearer old-access']
            : ['Bearer old-access', 'Bearer refreshed-old-access'],
        )
      })
      localStorage.setItem(ACCESS_TOKEN_KEY, 'new-access')
      localStorage.setItem(REFRESH_TOKEN_KEY, 'new-refresh')
      pendingRequest.resolve()

      expect(await result).toMatchObject({ response: { status: 401 } })
      expect(localStorage.getItem(ACCESS_TOKEN_KEY)).toBe('new-access')
      expect(localStorage.getItem(REFRESH_TOKEN_KEY)).toBe('new-refresh')
      expect(requests).not.toContain('Bearer new-access')
    },
  )

  it('does not redirect when already on /login (no redirect loop)', async () => {
    window.history.pushState({}, '', '/login')
    localStorage.setItem(ACCESS_TOKEN_KEY, 'old-access')
    apiClient.defaults.adapter = adapterFor((config) => unauthorized(config))
    await expect(apiClient.get('/events')).rejects.toBeDefined()
    expect(window.location.pathname).toBe('/login')
    expect(localStorage.getItem(ACCESS_TOKEN_KEY)).toBeNull()
    window.history.pushState({}, '', '/')
  })

  it('sends no Authorization header when there is no stored token', async () => {
    let seenAuth: unknown = 'unset'
    apiClient.defaults.adapter = adapterFor((config) => {
      seenAuth = config.headers?.Authorization
      return ok({ ok: true }, config)
    })
    await apiClient.get('/events')
    expect(seenAuth).toBeUndefined()
  })

  it('a POST that 401s is retried exactly once with the same body', async () => {
    localStorage.setItem(ACCESS_TOKEN_KEY, 'old-access')
    localStorage.setItem(REFRESH_TOKEN_KEY, 'refresh-1')
    const bodies: unknown[] = []
    apiClient.defaults.adapter = adapterFor((config) => {
      const key = `${config.method ?? 'post'} ${config.url ?? ''}`
      if (key === 'post /events/abc/book') {
        bodies.push(config.data)
        if (bodies.length === 1) return unauthorized(config)
        return ok({ id: 'b1' }, config)
      }
      if (key === 'post /auth/refresh') {
        return ok({ access: 'new-access' }, config)
      }
      return Promise.reject(new Error(`unexpected call ${key}`))
    })
    const res = await apiClient.post('/events/abc/book', { tickets: 2 })
    expect(res.data).toEqual({ id: 'b1' })
    expect(bodies).toHaveLength(2)
    expect(bodies[0]).toEqual(bodies[1])
  })
})
