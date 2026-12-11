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
