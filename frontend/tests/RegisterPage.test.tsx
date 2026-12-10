import { describe, expect, it, vi, beforeEach } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { render } from '@testing-library/react'
import RegisterPage from '../src/pages/RegisterPage'
import { AuthProvider } from '../src/auth/AuthContext'
import { ACCESS_TOKEN_KEY } from '../src/api/client'

vi.mock('../src/api/auth', () => ({
  login: vi.fn(),
  register: vi.fn(),
  refreshAuth: vi.fn(),
}))

import { register } from '../src/api/auth'

const mockedRegister = vi.mocked(register)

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

describe('RegisterPage', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
  })

  it('shows an error when the passwords do not match', async () => {
    const user = userEvent.setup()
    renderRegister()
    await user.type(screen.getByLabelText(/email/i), 'a@example.com')
    await user.type(screen.getByLabelText(/full name/i), 'A User')
    await user.type(screen.getByLabelText(/^password$/i), 'Secret123')
    await user.type(screen.getByLabelText(/confirm password/i), 'Secret999')
    await user.click(screen.getByRole('button', { name: /create account/i }))
    expect(
      await screen.findByText(/passwords do not match/i),
    ).toBeInTheDocument()
    expect(mockedRegister).not.toHaveBeenCalled()
  })

  it('auto-logs-in and navigates to the dashboard on success', async () => {
    const user = userEvent.setup()
    mockedRegister.mockResolvedValue({
      access: 'access-1',
      refresh: 'refresh-1',
      user: {
        id: 'u1',
        email: 'a@example.com',
        full_name: 'A User',
        role: 'user',
      },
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
    expect(await screen.findByText('Dashboard home')).toBeInTheDocument()
  })

  it('shows field errors from the API details under the field', async () => {
    const user = userEvent.setup()
    mockedRegister.mockRejectedValue({
      response: {
        data: {
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Validation failed.',
            details: { email: ['This email is already registered.'] },
          },
        },
      },
    })
    renderRegister()
    await user.type(screen.getByLabelText(/email/i), 'a@example.com')
    await user.type(screen.getByLabelText(/full name/i), 'A User')
    await user.type(screen.getByLabelText(/^password$/i), 'Secret123')
    await user.type(screen.getByLabelText(/confirm password/i), 'Secret123')
    await user.click(screen.getByRole('button', { name: /create account/i }))
    expect(
      await screen.findByText('This email is already registered.'),
    ).toBeInTheDocument()
  })
})
