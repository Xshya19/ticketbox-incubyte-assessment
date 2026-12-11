import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import {
  apiClient,
  ACCESS_TOKEN_KEY,
  REFRESH_TOKEN_KEY,
  USER_KEY,
} from '../src/api/client'
import { refreshAuth } from '../src/api/auth'

/**
 * The axios adapter is stubbed per test so the interceptor chain runs
 * end to end without any network.
 */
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

describe('apiClient', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
  })

  afterEach(() => {
    apiClient.defaults.adapter = undefined as never
  })

  it('attaches the Bearer access token to requests', async () => {
    localStorage.setItem(ACCESS_TOKEN_KEY, 'access-1')
    let seenAuth: unknown
    apiClient.defaults.adapter = adapterFor((config) => {
      seenAuth = config.headers?.Authorization
      return Promise.resolve({
        data: { ok: true },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      })
    })
    const res = await apiClient.get('/events')
    expect(res.data).toEqual({ ok: true })
    expect(seenAuth).toBe('Bearer access-1')
  })

  it('refreshAuth omits a stale access token from the refresh request', async () => {
    localStorage.setItem(ACCESS_TOKEN_KEY, 'expired-access')
    let seenAuth: unknown = 'unset'
    apiClient.defaults.adapter = adapterFor((config) => {
      seenAuth = config.headers?.Authorization
      return Promise.resolve({
        data: { access: 'new-access' },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      })
    })

    await expect(refreshAuth('valid-refresh')).resolves.toEqual({
      access: 'new-access',
    })
    expect(seenAuth).toBeUndefined()
  })

  it('on 401 tries the refresh token once and retries the request', async () => {
    localStorage.setItem(ACCESS_TOKEN_KEY, 'old-access')
    localStorage.setItem(REFRESH_TOKEN_KEY, 'refresh-1')
    const calls: string[] = []
    let refreshAuthHeader: unknown = 'unset'
    apiClient.defaults.adapter = adapterFor((config) => {
      const key = `${config.method ?? 'get'} ${config.url ?? ''}`
      calls.push(key)
      if (key === 'get /events') {
        if (calls.filter((c) => c === key).length === 1) {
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
        return Promise.resolve({
          data: { ok: true },
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
        })
      }
      if (key === 'post /auth/refresh') {
        refreshAuthHeader = config.headers?.Authorization
        return Promise.resolve({
          data: { access: 'new-access' },
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
        })
      }
      return Promise.reject(new Error(`unexpected call ${key}`))
    })
    const res = await apiClient.get('/events')
    expect(res.data).toEqual({ ok: true })
    expect(calls.filter((c) => c === 'post /auth/refresh')).toHaveLength(1)
    expect(refreshAuthHeader).toBeUndefined()
    expect(localStorage.getItem(ACCESS_TOKEN_KEY)).toBe('new-access')
  })

  it('on refresh failure clears tokens and rejects', async () => {
    localStorage.setItem(ACCESS_TOKEN_KEY, 'old-access')
    localStorage.setItem(REFRESH_TOKEN_KEY, 'bad-refresh')
    apiClient.defaults.adapter = adapterFor((config) => {
      if ((config.url ?? '') === '/events') {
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
      return Promise.reject({
        response: {
          status: 401,
          data: { error: { code: 'UNAUTHORIZED', message: 'Bad refresh.' } },
          headers: {},
          config,
        },
        config,
      })
    })
    await expect(apiClient.get('/events')).rejects.toMatchObject({
      response: { status: 401 },
    })
    expect(localStorage.getItem(ACCESS_TOKEN_KEY)).toBeNull()
    expect(localStorage.getItem(REFRESH_TOKEN_KEY)).toBeNull()
  })

  it('on a 401 from the retried request, clears storage and rejects', async () => {
    localStorage.setItem(ACCESS_TOKEN_KEY, 'old-access')
    localStorage.setItem(REFRESH_TOKEN_KEY, 'refresh-1')
    localStorage.setItem(
      USER_KEY,
      JSON.stringify({
        id: 'u1',
        email: 'a@example.com',
        full_name: 'A User',
        role: 'user',
      }),
    )
    apiClient.defaults.adapter = adapterFor((config) => {
      const key = `${config.method ?? 'get'} ${config.url ?? ''}`
      if (key === 'get /events') {
        // Every attempt at the event list is unauthorized, including
        // the retry after a successful refresh.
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
      if (key === 'post /auth/refresh') {
        return Promise.resolve({
          data: { access: 'new-access' },
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
        })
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

  it('on a 401 from the refresh request itself, clears storage and rejects', async () => {
    localStorage.setItem(ACCESS_TOKEN_KEY, 'old-access')
    localStorage.setItem(REFRESH_TOKEN_KEY, 'bad-refresh')
    apiClient.defaults.adapter = adapterFor((config) => {
      const key = `${config.method ?? 'get'} ${config.url ?? ''}`
      if (key === 'get /events') {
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
      if (key === 'post /auth/refresh') {
        return Promise.reject({
          response: {
            status: 401,
            data: { error: { code: 'UNAUTHORIZED', message: 'Bad refresh.' } },
            headers: {},
            config,
          },
          config,
        })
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

  it('shares one in-flight refresh across concurrent 401s', async () => {
    localStorage.setItem(ACCESS_TOKEN_KEY, 'old-access')
    localStorage.setItem(REFRESH_TOKEN_KEY, 'refresh-1')
    let refreshCalls = 0
    let eventCalls = 0
    apiClient.defaults.adapter = adapterFor((config) => {
      const key = `${config.method ?? 'get'} ${config.url ?? ''}`
      if (key === 'get /events') {
        eventCalls++
        if (eventCalls <= 2) {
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
        return Promise.resolve({
          data: { ok: true },
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
        })
      }
      if (key === 'post /auth/refresh') {
        refreshCalls++
        return Promise.resolve({
          data: { access: 'new-access' },
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
        })
      }
      return Promise.reject(new Error(`unexpected call ${key}`))
    })
    const [a, b] = await Promise.all([
      apiClient.get('/events'),
      apiClient.get('/events'),
    ])
    expect(a.data).toEqual({ ok: true })
    expect(b.data).toEqual({ ok: true })
    expect(refreshCalls).toBe(1)
  })
})
