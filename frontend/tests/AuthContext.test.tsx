import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { AuthProvider } from '../src/auth/AuthContext'
import { useAuth } from '../src/hooks/useAuth'
import {
  REFRESH_TOKEN_KEY,
  USER_KEY,
} from '../src/api/client'

vi.mock('../src/api/auth', () => ({
  login: vi.fn(),
  register: vi.fn(),
  refreshAuth: vi.fn(),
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
})
