import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import userEvent from '@testing-library/user-event'
import LoginPage from '../src/pages/LoginPage'
import RegisterPage from '../src/pages/RegisterPage'
import { AuthProvider } from '../src/auth/AuthContext'
import { refreshAuth } from '../src/api/auth'
import {
  ACCESS_TOKEN_KEY,
  REFRESH_TOKEN_KEY,
  USER_KEY,
} from '../src/api/client'

vi.mock('../src/api/auth', () => ({
  login: vi.fn(),
  register: vi.fn(),
  refreshAuth: vi.fn(),
}))

import { login, register } from '../src/api/auth'

const mockedLogin = vi.mocked(login)
const mockedRegister = vi.mocked(register)
const mockedRefreshAuth = vi.mocked(refreshAuth)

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

function renderRegister() {
  return render(
    <MemoryRouter initialEntries={['/register']}>
      <AuthProvider>
        <Routes>
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/" element={<div>Dashboard home</div>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  )
}

function envelope(message: string, details: Record<string, unknown> = {}) {
  return {
    response: { data: { error: { code: 'VALIDATION_ERROR', message, details } } },
  }
}

beforeEach(() => {
  localStorage.clear()
  vi.resetAllMocks()
})

describe('LoginPage (deep)', () => {
  it('reveals and hides the entered password without submitting the form', async () => {
    const user = userEvent.setup()
    renderLogin()
    const password = screen.getByLabelText('Password')
    await user.type(password, 'CheckSpelling9')
    expect(password).toHaveAttribute('type', 'password')
    await user.click(screen.getByRole('button', { name: 'Show password' }))
    expect(password).toHaveAttribute('type', 'text')
    expect(password).toHaveValue('CheckSpelling9')
    await user.click(screen.getByRole('button', { name: 'Hide password' }))
    expect(password).toHaveAttribute('type', 'password')
    expect(mockedLogin).not.toHaveBeenCalled()
  })

  it('shows a field error under the email field from the API details map', async () => {
    const user = userEvent.setup()
    mockedLogin.mockRejectedValue(
      envelope('Validation failed.', {
        email: ['Enter a valid email address.'],
      }),
    )
    renderLogin()
    await user.type(screen.getByLabelText(/email/i), 'not-an-email@example.com')
    await user.type(screen.getByLabelText(/password/i), 'Secret123')
    await user.click(screen.getByRole('button', { name: /log in/i }))
    expect(
      await screen.findByText('Enter a valid email address.'),
    ).toBeInTheDocument()
    expect(screen.getByText('Validation failed.')).toBeInTheDocument()
    const email = screen.getByLabelText(/email/i)
    expect(email).toHaveAttribute('aria-invalid', 'true')
    expect(email).toHaveAttribute('aria-describedby', 'login-email-error')
    expect(email).toHaveFocus()
  })

  it('a network failure shows the network error message, not a blank alert', async () => {
    const user = userEvent.setup()
    mockedLogin.mockRejectedValue(new Error('Network Error'))
    renderLogin()
    await user.type(screen.getByLabelText(/email/i), 'a@example.com')
    await user.type(screen.getByLabelText(/password/i), 'Secret123')
    await user.click(screen.getByRole('button', { name: /log in/i }))
    expect(await screen.findByText('Network Error')).toBeInTheDocument()
  })

  it('prevents duplicate login requests while the first request is pending', async () => {
    const user = userEvent.setup()
    let resolveLogin!: (v: unknown) => void
    mockedLogin.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveLogin = resolve
        }),
    )
    renderLogin()
    await user.type(screen.getByLabelText(/email/i), 'a@example.com')
    await user.type(screen.getByLabelText(/password/i), 'Secret123')
    const button = screen.getByRole('button', { name: /log in/i })
    await user.click(button)
    expect(button).toBeDisabled()
    await user.click(button)
    expect(mockedLogin).toHaveBeenCalledTimes(1)
    resolveLogin({
      access: 'a',
      refresh: 'r',
      user: { id: 'u1', email: 'a@example.com', full_name: 'A', role: 'user' },
    })
    expect(await screen.findByText('Dashboard home')).toBeInTheDocument()
  })

  it('a failed login does not store any tokens', async () => {
    const user = userEvent.setup()
    mockedLogin.mockRejectedValue(
      envelope('Email or password is incorrect.'),
    )
    renderLogin()
    await user.type(screen.getByLabelText(/email/i), 'a@example.com')
    await user.type(screen.getByLabelText(/password/i), 'Wrong1234')
    await user.click(screen.getByRole('button', { name: /log in/i }))
    await screen.findByText('Email or password is incorrect.')
    expect(localStorage.getItem(ACCESS_TOKEN_KEY)).toBeNull()
    expect(localStorage.getItem(REFRESH_TOKEN_KEY)).toBeNull()
  })

  it('links to the register page', async () => {
    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<div>Register page</div>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    )
    const user = userEvent.setup()
    await user.click(screen.getByRole('link', { name: /create an account/i }))
    expect(await screen.findByText('Register page')).toBeInTheDocument()
  })
})

describe('RegisterPage (deep)', () => {
  it('shows a duplicate-email field error under the email field', async () => {
    const user = userEvent.setup()
    mockedRegister.mockRejectedValue(
      envelope('Validation failed.', {
        email: ['A user with this email already exists.'],
      }),
    )
    renderRegister()
    await user.type(screen.getByLabelText(/email/i), 'a@example.com')
    await user.type(screen.getByLabelText(/full name/i), 'A User')
    await user.type(screen.getByLabelText(/^password$/i), 'Secret123')
    await user.type(screen.getByLabelText(/confirm password/i), 'Secret123')
    await user.click(screen.getByRole('button', { name: /create account/i }))
    expect(
      await screen.findByText('A user with this email already exists.'),
    ).toBeInTheDocument()
    const email = screen.getByLabelText(/email/i)
    expect(email).toHaveAttribute('aria-invalid', 'true')
    expect(email).toHaveAttribute('aria-describedby', 'register-email-error')
    expect(email).toHaveFocus()
  })

  it('shows the password-policy field error from the API', async () => {
    const user = userEvent.setup()
    mockedRegister.mockRejectedValue(
      envelope('Validation failed.', {
        password: [
          'Password must be at least 8 characters and contain a letter and a digit.',
        ],
      }),
    )
    renderRegister()
    await user.type(screen.getByLabelText(/email/i), 'a@example.com')
    await user.type(screen.getByLabelText(/full name/i), 'A User')
    await user.type(screen.getByLabelText(/^password$/i), 'short')
    await user.type(screen.getByLabelText(/confirm password/i), 'short')
    await user.click(screen.getByRole('button', { name: /create account/i }))
    expect(
      await screen.findByText(
        /password must be at least 8 characters/i,
      ),
    ).toBeInTheDocument()
  })

  it('shows field errors for every field at once when the API returns them', async () => {
    const user = userEvent.setup()
    mockedRegister.mockRejectedValue(
      envelope('Validation failed.', {
        email: ['Enter a valid email address.'],
        full_name: ['This field is required.'],
        password: ['This field is required.'],
        password2: ['This field is required.'],
      }),
    )
    renderRegister()
    await user.type(screen.getByLabelText(/email/i), 'bad@example.com')
    await user.type(screen.getByLabelText(/full name/i), 'A')
    await user.type(screen.getByLabelText(/^password$/i), 'Secret123')
    await user.type(screen.getByLabelText(/confirm password/i), 'Secret123')
    await user.click(screen.getByRole('button', { name: /create account/i }))
    expect(
      await screen.findByText('Enter a valid email address.'),
    ).toBeInTheDocument()
    expect(screen.getAllByText('This field is required.')).toHaveLength(3)
  })

  it('password mismatch is caught client-side and the API is never called', async () => {
    const user = userEvent.setup()
    renderRegister()
    await user.type(screen.getByLabelText(/email/i), 'a@example.com')
    await user.type(screen.getByLabelText(/full name/i), 'A User')
    await user.type(screen.getByLabelText(/^password$/i), 'Secret123')
    await user.type(screen.getByLabelText(/confirm password/i), 'Other123')
    await user.click(screen.getByRole('button', { name: /create account/i }))
    expect(
      await screen.findByText(/passwords do not match/i),
    ).toBeInTheDocument()
    expect(mockedRegister).not.toHaveBeenCalled()
    const confirmation = screen.getByLabelText(/confirm password/i)
    expect(confirmation).toHaveAttribute('aria-invalid', 'true')
    expect(confirmation).toHaveAttribute(
      'aria-describedby',
      'register-password2-error',
    )
    expect(confirmation).toHaveFocus()
  })

  it('prevents duplicate registration requests while the first request is pending', async () => {
    const user = userEvent.setup()
    let resolveRegister!: (v: unknown) => void
    mockedRegister.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRegister = resolve
        }),
    )
    renderRegister()
    await user.type(screen.getByLabelText(/email/i), 'a@example.com')
    await user.type(screen.getByLabelText(/full name/i), 'A User')
    await user.type(screen.getByLabelText(/^password$/i), 'Secret123')
    await user.type(screen.getByLabelText(/confirm password/i), 'Secret123')
    const button = screen.getByRole('button', { name: /create account/i })
    await user.click(button)
    expect(button).toBeDisabled()
    expect(button).toHaveTextContent('Creating account…')
    await user.click(button)
    expect(mockedRegister).toHaveBeenCalledTimes(1)
    resolveRegister({
      access: 'a',
      refresh: 'r',
      user: { id: 'u1', email: 'a@example.com', full_name: 'A', role: 'user' },
    })
    expect(await screen.findByText('Dashboard home')).toBeInTheDocument()
  })

  it('stores tokens and auto-logs-in on success', async () => {
    const user = userEvent.setup()
    mockedRegister.mockResolvedValue({
      access: 'access-1',
      refresh: 'refresh-1',
      user: { id: 'u1', email: 'a@example.com', full_name: 'A User', role: 'user' },
    })
    renderRegister()
    await user.type(screen.getByLabelText(/email/i), 'a@example.com')
    await user.type(screen.getByLabelText(/full name/i), 'A User')
    await user.type(screen.getByLabelText(/^password$/i), 'Secret123')
    await user.type(screen.getByLabelText(/confirm password/i), 'Secret123')
    await user.click(screen.getByRole('button', { name: /create account/i }))
    await waitFor(() =>
      expect(localStorage.getItem(ACCESS_TOKEN_KEY)).toBe('access-1'),
    )
    expect(localStorage.getItem(REFRESH_TOKEN_KEY)).toBe('refresh-1')
    expect(localStorage.getItem(USER_KEY)).toContain('a@example.com')
    expect(await screen.findByText('Dashboard home')).toBeInTheDocument()
  })
})

describe('AuthProvider boot (deep)', () => {
  function Probe() {
    return (
      <AuthProvider>
        <div>booted</div>
      </AuthProvider>
    )
  }

  it('an expired refresh token on boot clears the session and logs out', async () => {
    localStorage.setItem(
      USER_KEY,
      JSON.stringify({
        id: 'u1',
        email: 'a@example.com',
        full_name: 'A User',
        role: 'user',
      }),
    )
    localStorage.setItem(REFRESH_TOKEN_KEY, 'expired-refresh')
    localStorage.setItem(ACCESS_TOKEN_KEY, 'stale-access')
    mockedRefreshAuth.mockRejectedValue(new Error('refresh expired'))
    render(
      <MemoryRouter>
        <Probe />
      </MemoryRouter>,
    )
    await waitFor(() =>
      expect(localStorage.getItem(REFRESH_TOKEN_KEY)).toBeNull(),
    )
    expect(localStorage.getItem(ACCESS_TOKEN_KEY)).toBeNull()
    expect(localStorage.getItem(USER_KEY)).toBeNull()
  })

  it('a successful silent refresh stores the new access token and keeps the user', async () => {
    localStorage.setItem(
      USER_KEY,
      JSON.stringify({
        id: 'u1',
        email: 'a@example.com',
        full_name: 'A User',
        role: 'user',
      }),
    )
    localStorage.setItem(REFRESH_TOKEN_KEY, 'good-refresh')
    localStorage.setItem(ACCESS_TOKEN_KEY, 'old-access')
    mockedRefreshAuth.mockResolvedValue({ access: 'fresh-access' })
    render(
      <MemoryRouter>
        <Probe />
      </MemoryRouter>,
    )
    await waitFor(() =>
      expect(localStorage.getItem(ACCESS_TOKEN_KEY)).toBe('fresh-access'),
    )
    expect(mockedRefreshAuth).toHaveBeenCalledWith('good-refresh')
    expect(localStorage.getItem(USER_KEY)).toContain('a@example.com')
  })

  it('no stored session boots unauthenticated without calling refresh', async () => {
    render(
      <MemoryRouter>
        <Probe />
      </MemoryRouter>,
    )
    expect(await screen.findByText('booted')).toBeInTheDocument()
    expect(mockedRefreshAuth).not.toHaveBeenCalled()
  })
})
