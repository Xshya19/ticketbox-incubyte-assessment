import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import {
  apiClient,
  ACCESS_TOKEN_KEY,
  REFRESH_TOKEN_KEY,
} from '../src/api/client'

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

  it('on 401 tries the refresh token once and retries the request', async () => {
    localStorage.setItem(ACCESS_TOKEN_KEY, 'old-access')
    localStorage.setItem(REFRESH_TOKEN_KEY, 'refresh-1')
    const calls: string[] = []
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
})
