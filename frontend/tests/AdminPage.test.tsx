import { describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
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
  it('offers access to ticket verification even when the event list is empty', () => {
    mockedUseAuth.mockReturnValue(authValue('admin'))
    mockedListEvents.mockResolvedValue(pagedResults([], 0))
    renderWithProviders(
      <AdminRoute>
        <AdminPage />
      </AdminRoute>,
      { route: '/admin' },
    )
    expect(screen.getByRole('link', { name: 'Verify a ticket' })).toHaveAttribute(
      'href',
      '/admin/tickets/verify',
    )
  })

  it('uses API pagination and reports the total event count across pages', async () => {
    const user = userEvent.setup()
    mockedUseAuth.mockReturnValue(authValue('admin'))
    const firstPage = Array.from({ length: 10 }, (_, index) =>
      makeEvent({
        id: `event-${index}`,
        code: `EVT-${index + 1}`,
        name: `Event ${index + 1}`,
      }),
    )
    const secondPage = [
      makeEvent({
        id: 'event-11',
        code: 'EVT-0011',
        name: 'Event 11',
      }),
    ]
    mockedListEvents.mockImplementation(async (page = 1) =>
      pagedResults(page === 1 ? firstPage : secondPage, 11),
    )
    renderWithProviders(
      <AdminRoute>
        <AdminPage />
      </AdminRoute>,
      { route: '/admin' },
    )
    expect((await screen.findAllByText('Event 1')).length).toBeGreaterThan(0)
    expect(screen.getByText(/total events?/i).closest('p')).toHaveTextContent('11')
    await user.click(screen.getByRole('button', { name: 'Page 2' }))
    expect((await screen.findAllByText('Event 11')).length).toBeGreaterThan(0)
    expect(mockedListEvents).toHaveBeenLastCalledWith(2, 10)
    expect(screen.getByText(/total events?/i).closest('p')).toHaveTextContent('11')
    expect(
      screen
        .getAllByRole('link', { name: 'Edit' })
        .some((link) => link.getAttribute('href') === '/admin/events/event-11/edit'),
    ).toBe(true)
  })

  it('returns to the previous page when deleting the only event on the last page', async () => {
    const user = userEvent.setup()
    mockedUseAuth.mockReturnValue(authValue('admin'))
    const firstPage = Array.from({ length: 10 }, (_, index) =>
      makeEvent({
        id: `event-${index}`,
        code: `EVT-${index + 1}`,
        name: `Event ${index + 1}`,
      }),
    )
    const lastPageEvent = makeEvent({
      id: 'event-11',
      code: 'EVT-0011',
      name: 'Event 11',
    })
    let deleted = false
    mockedListEvents.mockImplementation(async (page = 1) => {
      if (page === 1) return pagedResults(firstPage, deleted ? 10 : 11)
      return deleted
        ? pagedResults([], 10)
        : pagedResults([lastPageEvent], 11)
    })
    mockedDeleteEvent.mockImplementation(async () => {
      deleted = true
    })
    renderWithProviders(
      <AdminRoute>
        <AdminPage />
      </AdminRoute>,
      { route: '/admin' },
    )
    await screen.findAllByText('Event 1')
    await user.click(screen.getByRole('button', { name: 'Page 2' }))
    const lastEvent = (await screen.findAllByText('Event 11'))[0]
    const card = lastEvent.closest('article')!
    await user.click(within(card).getByRole('button', { name: 'Delete' }))
    await user.click(screen.getByRole('button', { name: 'Delete event' }))
    expect((await screen.findAllByText('Event 1')).length).toBeGreaterThan(0)
    expect(screen.queryByText('Event 11')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Page 2' })).not.toBeInTheDocument()
  })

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
    const table = await screen.findByRole('table')
    expect(await within(table).findByText('Rock Night Live')).toBeInTheDocument()
    expect(within(table).getByText('Jazz Evening')).toBeInTheDocument()
    expect(within(table).getByText('EVT-0001')).toBeInTheDocument()
    expect(within(table).getByText('42/100')).toBeInTheDocument()
    expect(within(table).getByText('10/50')).toBeInTheDocument()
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
    const table = await screen.findByRole('table')
    await within(table).findByText('Rock Night Live')
    await user.click(within(table).getByRole('button', { name: 'Delete' }))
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
    const table = await screen.findByRole('table')
    await within(table).findByText('Rock Night Live')
    // Tickets sold = (100 − 42) + (50 − 10) = 98.
    expect(
      screen.getByText('seats taken on this page').closest('p'),
    ).toHaveTextContent('98')
    expect(
      screen.getByText('upcoming on this page').closest('p'),
    ).toHaveTextContent('2')
    expect(screen.getByText(/total events?/i).closest('p')).toHaveTextContent('2')
  })

  it('shows confirmed new inventory while the event list is still refetching', async () => {
    const user = userEvent.setup()
    const soldOut = makeEvent({
      seats_available: 0,
      total_seats: 20,
      is_sold_out: true,
    })
    mockedUseAuth.mockReturnValue(authValue('admin'))
    mockedListEvents
      .mockResolvedValueOnce(pagedResults([soldOut]))
      .mockImplementationOnce(() => new Promise(() => {}))
    mockedAddSeats.mockResolvedValueOnce({
      ...soldOut,
      seats_available: 4,
      total_seats: 24,
      is_sold_out: false,
    })
    renderWithProviders(<AdminRoute><AdminPage /></AdminRoute>, { route: '/admin' })
    const table = await screen.findByRole('table')
    await within(table).findByText('0/20')
    await user.type(within(table).getByLabelText(/seats to add/i), '4')
    await user.click(within(table).getByRole('button', { name: 'Add seats' }))
    expect(await within(table).findByText('4/24')).toBeVisible()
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
    const table = await screen.findByRole('table')
    await within(table).findByText('Rock Night Live')
    await user.type(
      within(table).getByLabelText(/seats to add for rock night live/i),
      '0',
    )
    await user.click(within(table).getByRole('button', { name: /add seats/i }))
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
    const table = await screen.findByRole('table')
    await within(table).findByText('Rock Night Live')
    await user.type(
      within(table).getByLabelText(/seats to add for rock night live/i),
      '5',
    )
    await user.click(within(table).getByRole('button', { name: /add seats/i }))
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

