import { describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router-dom'
import AdminRoute from '../src/components/AdminRoute'
import AdminPage from '../src/pages/AdminPage'
import { makeEvent, renderWithProviders } from './test-utils'
import type { AuthContextValue } from '../src/auth/context'

vi.mock('../src/hooks/useAuth', () => ({
  useAuth: vi.fn(),
}))

vi.mock('../src/api/events', async (importOriginal) => {
  // Keep the real pure helpers (e.g. getApiErrorMessage, used for the
  // delete-blocked toast); only the network functions are stubbed.
  const actual =
    await importOriginal<typeof import('../src/api/events')>()
  return {
    ...actual,
    listEvents: vi.fn(),
    deleteEvent: vi.fn(),
    addSeats: vi.fn(),
  }
})

import { useAuth } from '../src/hooks/useAuth'
import { addSeats, deleteEvent, listEvents } from '../src/api/events'

const mockedUseAuth = vi.mocked(useAuth)
const mockedListEvents = vi.mocked(listEvents)
const mockedDeleteEvent = vi.mocked(deleteEvent)
const mockedAddSeats = vi.mocked(addSeats)

function authValue(role: 'admin' | 'user'): AuthContextValue {
  return {
    user: {
      id: '99999999-9999-9999-9999-999999999999',
      email: role === 'admin' ? 'admin@ticketbox.dev' : 'user@ticketbox.dev',
      full_name: role === 'admin' ? 'Admin User' : 'Regular User',
      role,
    },
    isAuthenticated: true,
    isLoading: false,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
  }
}

function pagedResults(results: ReturnType<typeof makeEvent>[], count = 1) {
  return { count, next: null, previous: null, results }
}

describe('AdminPage', () => {
  it('redirects a non-admin to the dashboard with a toast', async () => {
    mockedUseAuth.mockReturnValue(authValue('user'))
    renderWithProviders(
      <Routes>
        <Route path="/" element={<p>Home page</p>} />
        <Route
          path="/admin"
          element={
            <AdminRoute>
              <AdminPage />
            </AdminRoute>
          }
        />
      </Routes>,
      { route: '/admin' },
    )
    expect(await screen.findByText('Home page')).toBeInTheDocument()
    expect(await screen.findByText('Admins only')).toBeInTheDocument()
  })

  it('renders the events table for an admin', async () => {
    mockedUseAuth.mockReturnValue(authValue('admin'))
    mockedListEvents.mockResolvedValue(
      pagedResults(
        [
          makeEvent(),
          makeEvent({
            id: '55555555-5555-5555-5555-555555555555',
            code: 'EVT-0002',
            name: 'Jazz Evening',
            seats_available: 10,
            total_seats: 50,
          }),
        ],
        2,
      ),
    )
    renderWithProviders(
      <AdminRoute>
        <AdminPage />
      </AdminRoute>,
      { route: '/admin' },
    )
    expect(await screen.findByText('Rock Night Live')).toBeInTheDocument()
    expect(screen.getByText('Jazz Evening')).toBeInTheDocument()
    expect(screen.getByText('EVT-0001')).toBeInTheDocument()
    expect(screen.getByText('42/100')).toBeInTheDocument()
    expect(screen.getByText('10/50')).toBeInTheDocument()
  })

  it('shows the API message verbatim when delete is blocked', async () => {
    const user = userEvent.setup()
    mockedUseAuth.mockReturnValue(authValue('admin'))
    mockedListEvents.mockResolvedValue(pagedResults([makeEvent()]))
    mockedDeleteEvent.mockRejectedValue({
      response: {
        data: {
          error: {
            code: 'HAS_CONFIRMED_BOOKINGS',
            message:
              'This event has confirmed bookings and cannot be deleted.',
          },
        },
      },
    })
    renderWithProviders(
      <AdminRoute>
        <AdminPage />
      </AdminRoute>,
      { route: '/admin' },
    )
    await screen.findByText('Rock Night Live')
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(
      await screen.findByText(/delete this event/i),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Delete event' }))
    expect(mockedDeleteEvent).toHaveBeenCalledWith(makeEvent().id)
    expect(
      await screen.findByText(
        'This event has confirmed bookings and cannot be deleted.',
      ),
    ).toBeInTheDocument()
  })

  it('shows the counts row: total, upcoming and tickets sold', async () => {
    mockedUseAuth.mockReturnValue(authValue('admin'))
    mockedListEvents.mockResolvedValue(
      pagedResults(
        [
          makeEvent(),
          makeEvent({
            id: '55555555-5555-5555-5555-555555555555',
            code: 'EVT-0002',
            name: 'Jazz Evening',
            seats_available: 10,
            total_seats: 50,
          }),
        ],
        2,
      ),
    )
    renderWithProviders(
      <AdminRoute>
        <AdminPage />
      </AdminRoute>,
      { route: '/admin' },
    )
    await screen.findByText('Rock Night Live')
    // Tickets sold = (100 − 42) + (50 − 10) = 98.
    expect(screen.getByText('tickets sold').closest('p')).toHaveTextContent(
      '98',
    )
    expect(screen.getByText('upcoming').closest('p')).toHaveTextContent('2')
    expect(screen.getByText('events').closest('p')).toHaveTextContent('2')
  })

  it('AddSeatsControl shows a validation error for 0 and does not call the API', async () => {
    const user = userEvent.setup()
    mockedUseAuth.mockReturnValue(authValue('admin'))
    mockedListEvents.mockResolvedValue(pagedResults([makeEvent()]))
    mockedAddSeats.mockClear()
    renderWithProviders(
      <AdminRoute>
        <AdminPage />
      </AdminRoute>,
      { route: '/admin' },
    )
    await screen.findByText('Rock Night Live')
    await user.type(
      screen.getByLabelText(/seats to add for rock night live/i),
      '0',
    )
    await user.click(screen.getByRole('button', { name: /add seats/i }))
    expect(
      await screen.findByText('Enter a whole number of 1 or more.'),
    ).toBeInTheDocument()
    expect(mockedAddSeats).not.toHaveBeenCalled()
  })

  it('AddSeatsControl adds seats and shows the success toast', async () => {
    const user = userEvent.setup()
    mockedUseAuth.mockReturnValue(authValue('admin'))
    mockedListEvents.mockResolvedValue(pagedResults([makeEvent()]))
    mockedAddSeats.mockResolvedValue({
      ...makeEvent(),
      seats_available: 47,
      total_seats: 105,
    })
    renderWithProviders(
      <AdminRoute>
        <AdminPage />
      </AdminRoute>,
      { route: '/admin' },
    )
    await screen.findByText('Rock Night Live')
    await user.type(
      screen.getByLabelText(/seats to add for rock night live/i),
      '5',
    )
    await user.click(screen.getByRole('button', { name: /add seats/i }))
    await waitFor(() =>
      expect(mockedAddSeats).toHaveBeenCalledWith(makeEvent().id, 5),
    )
    expect(
      await screen.findByText('Added 5 seats to Rock Night Live'),
    ).toBeInTheDocument()
  })

  it('shows the empty state with copy and Add event action when there are no events', async () => {
    mockedUseAuth.mockReturnValue(authValue('admin'))
    mockedListEvents.mockResolvedValue(pagedResults([], 0))
    renderWithProviders(
      <AdminRoute>
        <AdminPage />
      </AdminRoute>,
      { route: '/admin' },
    )
    expect(await screen.findByText('No events yet.')).toBeInTheDocument()
    expect(
      screen.getByText('There are no events yet. Create the first one.'),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Add event' }),
    ).toBeInTheDocument()
  })
})

