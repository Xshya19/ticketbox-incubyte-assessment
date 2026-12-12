import { describe, expect, it, vi, beforeEach } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { AuthProvider } from '../src/auth/AuthContext'
import { useAuth } from '../src/hooks/useAuth'
import {
  ACCESS_TOKEN_KEY,
  REFRESH_TOKEN_KEY,
  USER_KEY,
  apiClient,
} from '../src/api/client'

vi.mock('../src/api/auth', () => ({
  login: vi.fn(),
  register: vi.fn(),
  refreshAuth: vi.fn(),
  logout: vi.fn().mockResolvedValue(undefined),
}))

import { refreshAuth } from '../src/api/auth'

const mockedRefreshAuth = vi.mocked(refreshAuth)

function Probe() {
  const { user, isLoading } = useAuth()
  if (isLoading) return <p>Loading</p>
  return <p>{user ? `Logged in as ${user.email}` : 'Logged out'}</p>
}

describe('AuthProvider boot', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
  })

  it('boots unauthenticated and clears a corrupt stored user value', async () => {
    localStorage.setItem(USER_KEY, 'not-json{')
    localStorage.setItem(REFRESH_TOKEN_KEY, 'refresh-1')
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    )
    expect(await screen.findByText('Logged out')).toBeInTheDocument()
    expect(localStorage.getItem(USER_KEY)).toBeNull()
  })

  it('keeps the session across rapid reloads without rotating a fresh access token', async () => {
    const user = { id: '7', email: 'a@example.com', full_name: 'A User', role: 'user' }
    const claims = btoa(JSON.stringify({
      user_id: user.id, token_type: 'access', exp: Math.floor(Date.now() / 1000) + 3600,
    }))
    localStorage.setItem(USER_KEY, JSON.stringify(user))
    localStorage.setItem(REFRESH_TOKEN_KEY, 'refresh-1')
    localStorage.setItem(ACCESS_TOKEN_KEY, `header.${claims}.signature`)
    mockedRefreshAuth.mockResolvedValue({ access: 'replacement' })
    const first = render(<AuthProvider><Probe /></AuthProvider>)
    await screen.findByText('Logged in as a@example.com')
    first.unmount()
    render(<AuthProvider><Probe /></AuthProvider>)
    await screen.findByText('Logged in as a@example.com')
    expect(mockedRefreshAuth).not.toHaveBeenCalled()
    expect(localStorage.getItem(REFRESH_TOKEN_KEY)).toBe('refresh-1')
  })

  it('boots unauthenticated when the stored user has the wrong shape', async () => {
    // Valid JSON, wrong shape: `{}` must not pass as a logged-in user.
    localStorage.setItem(USER_KEY, JSON.stringify({}))
    localStorage.setItem(REFRESH_TOKEN_KEY, 'refresh-1')
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    )
    expect(await screen.findByText('Logged out')).toBeInTheDocument()
    expect(localStorage.getItem(USER_KEY)).toBeNull()
    expect(mockedRefreshAuth).not.toHaveBeenCalled()
  })

  it('boots authenticated when the stored user id is numeric (backend AutoField)', async () => {
    localStorage.setItem(
      USER_KEY,
      JSON.stringify({
        id: 7,
        email: 'a@example.com',
        full_name: 'A User',
        role: 'user',
      }),
    )
    localStorage.setItem(REFRESH_TOKEN_KEY, 'refresh-1')
    mockedRefreshAuth.mockResolvedValue({ access: 'new-access' })
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    )
    expect(
      await screen.findByText('Logged in as a@example.com'),
    ).toBeInTheDocument()
  })

  it('refreshes only once when StrictMode double-invokes the boot effect', async () => {
    const { StrictMode } = await import('react')
    localStorage.setItem(
      USER_KEY,
      JSON.stringify({
        id: 'u1',
        email: 'a@example.com',
        full_name: 'A User',
        role: 'user',
      }),
    )
    localStorage.setItem(REFRESH_TOKEN_KEY, 'refresh-1')
    mockedRefreshAuth.mockResolvedValue({ access: 'new-access', refresh: 'refresh-2' })
    render(
      <StrictMode>
        <AuthProvider>
          <Probe />
        </AuthProvider>
      </StrictMode>,
    )
    expect(
      await screen.findByText('Logged in as a@example.com'),
    ).toBeInTheDocument()
    expect(mockedRefreshAuth).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem(REFRESH_TOKEN_KEY)).toBe('refresh-2')
  })

  it('boots authenticated when the stored user value is valid', async () => {
    localStorage.setItem(
      USER_KEY,
      JSON.stringify({
        id: 'u1',
        email: 'a@example.com',
        full_name: 'A User',
        role: 'user',
      }),
    )
    localStorage.setItem(REFRESH_TOKEN_KEY, 'refresh-1')
    mockedRefreshAuth.mockResolvedValue({ access: 'new-access' })
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    )
    expect(
      await screen.findByText('Logged in as a@example.com'),
    ).toBeInTheDocument()
  })

  it('keeps credentials and the rendered identity aligned across tabs', async () => {
    const first = JSON.stringify({
      id: 7, email: 'first@example.com', full_name: 'First User', role: 'user',
    })
    const second = JSON.stringify({
      id: 8, email: 'second@example.com', full_name: 'Second User', role: 'user',
    })
    localStorage.setItem(USER_KEY, first)
    localStorage.setItem(REFRESH_TOKEN_KEY, 'first-refresh')
    mockedRefreshAuth.mockResolvedValue({ access: 'first-access' })
    render(<AuthProvider><Probe /></AuthProvider>)
    await screen.findByText('Logged in as first@example.com')

    const adapter = vi.fn(async (config) => ({
      data: config.headers.Authorization,
      status: 200,
      statusText: 'OK',
      headers: {},
      config,
    }))
    let finishFirstRequest!: () => void
    const firstRequestStarted = new Promise<void>((started) => {
      finishFirstRequest = started
    })
    let respondToFirstRequest!: () => void
    const pendingResponse = new Promise<void>((respond) => {
      respondToFirstRequest = respond
    })
    const oldRequest = apiClient.get('/events', {
      adapter: async (config) => {
        finishFirstRequest()
        await pendingResponse
        return adapter(config)
      },
    })
    await firstRequestStarted
    // Browser storage is shared before the other tab's event is delivered.
    localStorage.setItem(ACCESS_TOKEN_KEY, 'second-access')
    localStorage.setItem(REFRESH_TOKEN_KEY, 'second-refresh')
    localStorage.setItem(USER_KEY, second)

    await expect(apiClient.get('/events', { adapter })).rejects.toMatchObject({
      code: 'ERR_CANCELED',
    })
    expect(adapter).not.toHaveBeenCalled()

    act(() => window.dispatchEvent(new StorageEvent('storage', {
      key: USER_KEY, oldValue: first, newValue: second, storageArea: localStorage,
    })))
    await screen.findByText('Logged in as second@example.com')
    const ignoredResponse = expect(oldRequest).rejects.toMatchObject({ code: 'ERR_CANCELED' })
    respondToFirstRequest()
    await ignoredResponse
    await expect(apiClient.get('/events', { adapter })).resolves.toMatchObject({
      data: 'Bearer second-access',
    })
    expect(mockedRefreshAuth).toHaveBeenCalledTimes(1)

    localStorage.clear()
    act(() => window.dispatchEvent(new StorageEvent('storage', { storageArea: localStorage })))
    await screen.findByText('Logged out')
  })
})
