import { describe, expect, it, vi, beforeEach } from 'vitest'
import { act, screen, waitFor, within } from '@testing-library/react'
import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../src/App'
import { makeBooking, makeEvent } from './test-utils'
import {
  ACCESS_TOKEN_KEY,
  REFRESH_TOKEN_KEY,
  USER_KEY,
} from '../src/api/client'

vi.mock('../src/api/auth', () => ({
  login: vi.fn(),
  register: vi.fn(),
  refreshAuth: vi.fn(),
  logout: vi.fn(async () => undefined),
}))

vi.mock('../src/api/events', () => ({
  listEvents: vi.fn(),
  searchEvents: vi.fn(),
  getEvent: vi.fn(),
  bookEvent: vi.fn(),
  createEvent: vi.fn(),
  updateEvent: vi.fn(),
  deleteEvent: vi.fn(),
  addSeats: vi.fn(),
  hasActiveFilters: (filters: Record<string, unknown>) =>
    Object.values(filters).some(
      (v) => v !== undefined && v !== '' && v !== null,
    ),
  getApiErrorMessage: (error: unknown) =>
    error instanceof Error ? error.message : 'Something went wrong.',
}))

vi.mock('../src/api/bookings', () => ({
  listMyBookings: vi.fn(),
  cancelBooking: vi.fn(),
}))

import { login, refreshAuth } from '../src/api/auth'
import { listMyBookings } from '../src/api/bookings'
import { listEvents } from '../src/api/events'

const mockedRefreshAuth = vi.mocked(refreshAuth)
const mockedListEvents = vi.mocked(listEvents)

function seedSession(role = 'user') {
  localStorage.setItem(
    USER_KEY,
    JSON.stringify({
      id: 'u1',
      email: 'a@example.com',
      full_name: 'A User',
      role,
    }),
  )
  localStorage.setItem(REFRESH_TOKEN_KEY, 'refresh-1')
  localStorage.setItem(ACCESS_TOKEN_KEY, 'access-1')
  mockedRefreshAuth.mockResolvedValue({ access: 'access-2' })
  mockedListEvents.mockResolvedValue({
    count: 1,
    next: null,
    previous: null,
    results: [makeEvent()],
  })
}

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
  window.history.pushState({}, '', '/')
})

describe('App routing (deep)', () => {
  it('provides a named loading view while restoring a session', async () => {
    seedSession()
    render(<App />)
    expect(screen.getByRole('heading', { level: 1, name: 'TicketBox' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Loading')
    expect(await screen.findByText('Rock Night Live')).toBeVisible()
  })

  it('an unknown route shows a 404 page instead of silently landing on the dashboard', async () => {
    seedSession()
    window.history.pushState({}, '', '/no-such-page')
    render(<App />)
    expect(
      await screen.findByRole('heading', { name: /that page doesn't exist/i }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: /home|back|browse events/i }),
    ).toBeInTheDocument()
  })

  it('an unauthenticated visitor to / is redirected to /login', async () => {
    mockedRefreshAuth.mockResolvedValue({ access: 'x' })
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument()
    expect(
      screen.getByLabelText(/email/i),
    ).toBeInTheDocument()
  })

  it('an unauthenticated visitor to /bookings is redirected to /login', async () => {
    window.history.pushState({}, '', '/bookings')
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument()
  })

  it('returns to a shared event search after login', async () => {
    const user = userEvent.setup()
    vi.mocked(login).mockResolvedValue({
      access: 'new-access',
      refresh: 'new-refresh',
      user: { id: 'u2', email: 'other@example.com', full_name: 'Other User', role: 'user' },
    })
    window.history.pushState({}, '', '/?q=concert&page=2#event-search')
    render(<App />)
    await user.type(await screen.findByLabelText(/email/i), 'other@example.com')
    await user.type(screen.getByLabelText(/password/i), 'ExamplePass123')
    await user.click(screen.getByRole('button', { name: 'Log in' }))
    await waitFor(() => expect(window.location.pathname).toBe('/'))
    expect(window.location.search).toBe('?q=concert&page=2')
    expect(window.location.hash).toBe('#event-search')
  })

  it('a logged-in non-admin visiting /admin lands on the dashboard with a toast', async () => {
    seedSession('user')
    window.history.pushState({}, '', '/admin')
    render(<App />)
    expect(await screen.findByText('Rock Night Live')).toBeInTheDocument()
    const toastRegion = screen.getByTestId('toast-region')
    expect(
      await within(toastRegion).findByText('Admins only'),
    ).toBeInTheDocument()
  })

  it('the header shows the Admin link only for admins', async () => {
    seedSession('user')
    render(<App />)
    await screen.findByText('Rock Night Live')
    expect(
      screen.queryByRole('link', { name: /^admin$/i }),
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: /my bookings/i }),
    ).toBeInTheDocument()
  })

  it('puts authenticated account links in a labeled navigation landmark', async () => {
    seedSession('user')
    render(<App />)
    await screen.findByText('Rock Night Live')

    const navigation = screen.getByRole('navigation', {
      name: 'Account navigation',
    })
    expect(
      within(navigation).getByRole('link', { name: 'My bookings' }),
    ).toBeInTheDocument()
  })

  it('offers skip navigation and moves focus into the new page on a route change', async () => {
    const keyboard = userEvent.setup()
    seedSession('user')
    vi.mocked(listMyBookings).mockResolvedValue({
      count: 0,
      next: null,
      previous: null,
      results: [],
    })
    render(<App />)
    await screen.findByText('Rock Night Live')

    await keyboard.tab()
    expect(screen.getByRole('link', { name: 'Skip to content' })).toHaveFocus()
    await keyboard.click(screen.getByRole('link', { name: 'My bookings' }))
    const heading = await screen.findByRole('heading', { name: 'My bookings' })
    // Focus lands on the new page's heading (announced by screen readers).
    expect(heading).toHaveFocus()
  })

  it('the header shows the Admin link for an admin', async () => {
    seedSession('admin')
    render(<App />)
    await screen.findByText('Rock Night Live')
    expect(
      screen.getByRole('link', { name: /^admin$/i }),
    ).toBeInTheDocument()
  })

  it('Log out clears the session and returns to the login page', async () => {
    const user = userEvent.setup()
    seedSession()
    render(<App />)
    await screen.findByText('Rock Night Live')
    await user.click(screen.getByRole('button', { name: /log out/i }))
    await waitFor(() =>
      expect(localStorage.getItem(ACCESS_TOKEN_KEY)).toBeNull(),
    )
    expect(localStorage.getItem(REFRESH_TOKEN_KEY)).toBeNull()
    expect(localStorage.getItem(USER_KEY)).toBeNull()
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument()
  })

  it('starts with fresh booking history when another tab signs the same user in again', async () => {
    seedSession()
    const firstSession = localStorage.getItem(USER_KEY)
    vi.mocked(listMyBookings)
      .mockResolvedValueOnce({ count: 1, next: null, previous: null, results: [makeBooking()] })
      .mockResolvedValueOnce({ count: 0, next: null, previous: null, results: [] })
    window.history.pushState({}, '', '/bookings')
    render(<App />)
    await screen.findByText('Rock Night Live')

    // Rotating the token pair does not replace the current booking cache.
    localStorage.setItem(REFRESH_TOKEN_KEY, 'rotated-refresh')
    act(() => window.dispatchEvent(new StorageEvent('storage', {
      key: REFRESH_TOKEN_KEY, storageArea: localStorage,
    })))
    expect(screen.getByText('Rock Night Live')).toBeInTheDocument()
    expect(vi.mocked(listMyBookings)).toHaveBeenCalledTimes(1)

    const replacement = JSON.stringify({ ...JSON.parse(firstSession!), session: 'another-login' })
    localStorage.setItem(USER_KEY, replacement)
    act(() => window.dispatchEvent(new StorageEvent('storage', {
      key: USER_KEY, oldValue: firstSession, newValue: replacement, storageArea: localStorage,
    })))
    expect(await screen.findByText('You have no bookings yet.')).toBeInTheDocument()
    expect(screen.queryByText('Rock Night Live')).not.toBeInTheDocument()
    expect(vi.mocked(listMyBookings)).toHaveBeenCalledTimes(2)
  })
})
