import { describe, expect, it, vi, beforeEach } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { render } from '@testing-library/react'
import LoginPage from '../src/pages/LoginPage'
import { AuthProvider } from '../src/auth/AuthContext'
import { ACCESS_TOKEN_KEY, REFRESH_TOKEN_KEY } from '../src/api/client'

vi.mock('../src/api/auth', () => ({
  login: vi.fn(),
  register: vi.fn(),
  refreshAuth: vi.fn(),
}))

import { login } from '../src/api/auth'

const mockedLogin = vi.mocked(login)

function renderLogin() {
  return render(
    <MemoryRouter initialEntries={['/login']}>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/" element={<div>Dashboard home</div>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  )
}

describe('LoginPage', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
  })

  it('shows the generic error on wrong credentials', async () => {
    const user = userEvent.setup()
    mockedLogin.mockRejectedValue({
      response: {
        data: {
          error: {
            code: 'INVALID_CREDENTIALS',
            message: 'Email or password is incorrect.',
            details: {},
          },
        },
      },
    })
    renderLogin()
    await user.type(screen.getByLabelText(/email/i), 'nope@example.com')
    await user.type(screen.getByLabelText(/password/i), 'Wrong1234')
    await user.click(screen.getByRole('button', { name: /log in/i }))
    expect(
      await screen.findByText('Email or password is incorrect.'),
    ).toBeInTheDocument()
  })

  it('stores tokens and navigates to the dashboard on success', async () => {
    const user = userEvent.setup()
    mockedLogin.mockResolvedValue({
      access: 'access-1',
      refresh: 'refresh-1',
      user: {
        id: 'u1',
        email: 'a@example.com',
        full_name: 'A User',
        role: 'user',
      },
    })
    renderLogin()
    await user.type(screen.getByLabelText(/email/i), 'a@example.com')
    await user.type(screen.getByLabelText(/password/i), 'Secret123')
    await user.click(screen.getByRole('button', { name: /log in/i }))
    await waitFor(() =>
      expect(localStorage.getItem(ACCESS_TOKEN_KEY)).toBe('access-1'),
    )
    expect(localStorage.getItem(REFRESH_TOKEN_KEY)).toBe('refresh-1')
    expect(await screen.findByText('Dashboard home')).toBeInTheDocument()
  })
})
