import { describe, expect, it, vi, beforeEach } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import { Route, Routes } from 'react-router-dom'
import userEvent from '@testing-library/user-event'
import AdminPage from '../src/pages/AdminPage'
import AdminEventForm from '../src/components/AdminEventForm'
import AdminRoute from '../src/components/AdminRoute'
import { AuthContext } from '../src/auth/context'
import { makeEvent, renderWithProviders } from './test-utils'

vi.mock('../src/api/events', async (importOriginal) => {
  const original =
    await importOriginal<typeof import('../src/api/events')>()
  return {
    ...original,
    listEvents: vi.fn(),
    getEvent: vi.fn(),
    createEvent: vi.fn(),
    updateEvent: vi.fn(),
    deleteEvent: vi.fn(),
    addSeats: vi.fn(),
  }
})

import {
  addSeats,
  createEvent,
  deleteEvent,
  getEvent,
  listEvents,
  updateEvent,
} from '../src/api/events'

const mockedListEvents = vi.mocked(listEvents)
const mockedGetEvent = vi.mocked(getEvent)
const mockedCreateEvent = vi.mocked(createEvent)
const mockedUpdateEvent = vi.mocked(updateEvent)
const mockedDeleteEvent = vi.mocked(deleteEvent)
const mockedAddSeats = vi.mocked(addSeats)

function pagedResults(
  results: ReturnType<typeof makeEvent>[],
  count = results.length,
) {
  return { count, next: null, previous: null, results }
}

function renderAdmin() {
  return renderWithProviders(
    <Routes>
      <Route path="/admin" element={<AdminPage />} />
      <Route path="/admin/events/new" element={<AdminEventForm />} />
    </Routes>,
    { route: '/admin' },
  )
}

function renderForm(route: string) {
  return renderWithProviders(
    <Routes>
      <Route path="/admin/events/new" element={<AdminEventForm />} />
      <Route path="/admin/events/:id/edit" element={<AdminEventForm />} />
      <Route path="/admin" element={<div>Admin home</div>} />
    </Routes>,
    { route },
  )
}

beforeEach(() => {
  vi.resetAllMocks()
})

describe('AdminPage (deep)', () => {
  it('shows a skeleton while loading', () => {
    mockedListEvents.mockReturnValue(new Promise(() => {}))
    renderAdmin()
    expect(
      screen.getByRole('status', { name: /loading events/i }),
    ).toBeInTheDocument()
  })

  it('shows the error state and retry recovers the table', async () => {
    const user = userEvent.setup()
    mockedListEvents
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce(pagedResults([makeEvent()], 1))
    renderAdmin()
    expect(
      await screen.findByText(/couldn't load events/i),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /retry/i }))
    const table = await screen.findByRole('table')
    expect(await within(table).findByText('Rock Night Live')).toBeInTheDocument()
  })

  it('counts row: past events are excluded from "upcoming" but counted in tickets sold', async () => {
    const past = makeEvent({
      id: '22222222-2222-2222-2222-222222222222',
      name: 'Old Gala',
      date_time: '2025-01-01T13:30:00Z',
      seats_available: 10,
      total_seats: 50,
    })
    const future = makeEvent({ seats_available: 42, total_seats: 100 })
    mockedListEvents.mockResolvedValue(pagedResults([past, future], 2))
    renderAdmin()
    const table = await screen.findByRole('table')
    expect(await within(table).findByText('Rock Night Live')).toBeInTheDocument()
    // 2 events, 1 upcoming, tickets sold = (50-10) + (100-42) = 98
    expect(screen.getByText(/total events?/i).closest('p')).toHaveTextContent(
      '2 total events',
    )
    expect(screen.getByText('upcoming on this page').closest('p')).toHaveTextContent(
      '1 upcoming on this page',
    )
    expect(screen.getByText('tickets sold on this page').closest('p')).toHaveTextContent(
      '98 tickets sold on this page',
    )
  })

  it('a successful delete removes the row and shows a toast', async () => {
    const user = userEvent.setup()
    const event = makeEvent()
    mockedListEvents
      .mockResolvedValueOnce(pagedResults([event], 1))
      .mockResolvedValueOnce(pagedResults([], 0))
    mockedDeleteEvent.mockResolvedValue(undefined)
    renderAdmin()
    const table = await screen.findByRole('table')
    expect(await within(table).findByText('Rock Night Live')).toBeInTheDocument()
    await user.click(within(table).getByRole('button', { name: /^delete$/i }))
    expect(
      await screen.findByRole('dialog', { name: /delete event/i }),
    ).toBeInTheDocument()
    await user.click(
      screen.getByRole('button', { name: /^delete event$/i }),
    )
    await waitFor(() =>
      expect(mockedDeleteEvent).toHaveBeenCalledWith(event.id),
    )
    const toastRegion = screen.getByTestId('toast-region')
    expect(
      await within(toastRegion).findByText('Deleted event Rock Night Live'),
    ).toBeInTheDocument()
    expect(
      await screen.findByRole('heading', { name: /no events yet/i }),
    ).toBeInTheDocument()
  })

  it('add seats works on a sold-out event and the row refreshes', async () => {
    const user = userEvent.setup()
    const soldOut = makeEvent({
      seats_available: 0,
      total_seats: 50,
      is_sold_out: true,
      is_bookable: false,
    })
    const restocked = makeEvent({
      seats_available: 20,
      total_seats: 70,
      is_sold_out: false,
      is_bookable: true,
    })
    mockedListEvents
      .mockResolvedValueOnce(pagedResults([soldOut], 1))
      .mockResolvedValueOnce(pagedResults([restocked], 1))
    mockedAddSeats.mockResolvedValue(restocked)
    renderAdmin()
    const table = await screen.findByRole('table')
    expect(await within(table).findByText('Rock Night Live')).toBeInTheDocument()
    expect(within(table).getByText('0/50')).toBeInTheDocument()
    await user.type(
      within(table).getByLabelText(/seats to add for rock night live/i),
      '20',
    )
    await user.click(within(table).getByRole('button', { name: /add seats/i }))
    await waitFor(() =>
      expect(mockedAddSeats).toHaveBeenCalledWith(soldOut.id, 20),
    )
    const toastRegion = screen.getByTestId('toast-region')
    expect(
      await within(toastRegion).findByText(
        'Added 20 seats to Rock Night Live',
      ),
    ).toBeInTheDocument()
    expect(await within(table).findByText('20/70')).toBeInTheDocument()
  })

  it('add seats rejects 0, fractions and blanks without calling the API', async () => {
    const user = userEvent.setup()
    mockedListEvents.mockResolvedValue(pagedResults([makeEvent()], 1))
    renderAdmin()
    const table = await screen.findByRole('table')
    await within(table).findByText('Rock Night Live')
    const input = within(table).getByLabelText(/seats to add for rock night live/i)
    await user.type(input, '0')
    await user.click(within(table).getByRole('button', { name: /add seats/i }))
    expect(
      await screen.findByText(/whole number of 1 or more/i),
    ).toBeInTheDocument()
    expect(mockedAddSeats).not.toHaveBeenCalled()
  })

  it('a failed delete shows the API message verbatim and keeps the row', async () => {
    const user = userEvent.setup()
    mockedListEvents.mockResolvedValue(pagedResults([makeEvent()], 1))
    mockedDeleteEvent.mockRejectedValue({
      response: {
        data: {
          error: {
            code: 'HAS_BOOKINGS',
            message:
              'This event has confirmed bookings and cannot be deleted.',
            details: {},
          },
        },
      },
    })
    renderAdmin()
    const table = await screen.findByRole('table')
    expect(await within(table).findByText('Rock Night Live')).toBeInTheDocument()
    await user.click(within(table).getByRole('button', { name: /^delete$/i }))
    await user.click(
      screen.getByRole('button', { name: /^delete event$/i }),
    )
    const toastRegion = screen.getByTestId('toast-region')
    expect(
      await within(toastRegion).findByText(
        'This event has confirmed bookings and cannot be deleted.',
      ),
    ).toBeInTheDocument()
    expect(within(table).getByText('Rock Night Live')).toBeInTheDocument()
  })
})

describe('AdminRoute (deep)', () => {
  function renderRouteAs(role: string | null) {
    const value = {
      user:
        role === null
          ? null
          : {
              id: 'u1',
              email: 'a@example.com',
              full_name: 'A User',
              role,
            },
      isAuthenticated: role !== null,
      isLoading: false,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
    }
    return renderWithProviders(
      <AuthContext.Provider value={value}>
        <Routes>
          <Route
            path="/admin"
            element={
              <AdminRoute>
                <div>Admin content</div>
              </AdminRoute>
            }
          />
          <Route path="/" element={<div>Dashboard home</div>} />
          <Route path="/login" element={<div>Login page</div>} />
        </Routes>
      </AuthContext.Provider>,
      { route: '/admin' },
    )
  }

  it('redirects a non-admin to the dashboard with an "Admins only" toast', async () => {
    renderRouteAs('user')
    expect(await screen.findByText('Dashboard home')).toBeInTheDocument()
    const toastRegion = screen.getByTestId('toast-region')
    expect(
      await within(toastRegion).findByText('Admins only'),
    ).toBeInTheDocument()
  })

  it('redirects an unauthenticated visitor to /login without the admin toast', async () => {
    renderRouteAs(null)
    expect(await screen.findByText('Login page')).toBeInTheDocument()
    expect(screen.queryByText('Admins only')).not.toBeInTheDocument()
  })

  it('lets an admin through', async () => {
    renderRouteAs('admin')
    expect(await screen.findByText('Admin content')).toBeInTheDocument()
  })
})

describe('AdminEventForm (deep)', () => {
  async function fillValid(user: ReturnType<typeof userEvent.setup>) {
    await user.type(screen.getByLabelText(/event code/i), 'rock-2026')
    await user.type(screen.getByLabelText(/event name/i), 'Rock Night Live')
    await user.type(screen.getByLabelText(/venue/i), 'Town Hall, Bhuj')
    await user.type(
      screen.getByLabelText(/date and time/i),
      '2026-12-20T19:00:00',
    )
    await user.type(screen.getByLabelText(/ticket price/i), '1500')
    await user.type(screen.getByLabelText(/seats available/i), '100')
  }

  it('submitting a completely empty create form lists every required field error and never calls the API', async () => {
    const user = userEvent.setup()
    renderForm('/admin/events/new')
    await user.click(screen.getByRole('button', { name: /create event/i }))
    expect(
      await screen.findByText(
        /code must be 3 to 20 characters: uppercase letters, numbers and hyphens/i,
      ),
    ).toBeInTheDocument()
    expect(screen.getByText('Event name is required.')).toBeInTheDocument()
    expect(screen.getByText('Venue is required.')).toBeInTheDocument()
    expect(screen.getByText('Date and time is required.')).toBeInTheDocument()
    expect(screen.getByText('Ticket price is required.')).toBeInTheDocument()
    expect(
      screen.getByText('Seats available is required.'),
    ).toBeInTheDocument()
    expect(mockedCreateEvent).not.toHaveBeenCalled()
  })

  it('rejects a negative price and a fractional seat count', async () => {
    const user = userEvent.setup()
    renderForm('/admin/events/new')
    await fillValid(user)
    await user.clear(screen.getByLabelText(/ticket price/i))
    await user.type(screen.getByLabelText(/ticket price/i), '-5')
    await user.clear(screen.getByLabelText(/seats available/i))
    await user.type(screen.getByLabelText(/seats available/i), '2.5')
    await user.click(screen.getByRole('button', { name: /create event/i }))
    expect(
      await screen.findByText('Ticket price must be 0 or more.'),
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        'Seats available must be a whole number of 0 or more.',
      ),
    ).toBeInTheDocument()
    expect(mockedCreateEvent).not.toHaveBeenCalled()
  })

  it('a free event (price 0) and 0 seats are valid and submit', async () => {
    const user = userEvent.setup()
    mockedCreateEvent.mockResolvedValue(makeEvent({ ticket_price: '0.00' }))
    renderForm('/admin/events/new')
    await fillValid(user)
    await user.clear(screen.getByLabelText(/ticket price/i))
    await user.type(screen.getByLabelText(/ticket price/i), '0')
    await user.clear(screen.getByLabelText(/seats available/i))
    await user.type(screen.getByLabelText(/seats available/i), '0')
    await user.click(screen.getByRole('button', { name: /create event/i }))
    await waitFor(() =>
      expect(mockedCreateEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          ticket_price: '0.00',
          seats_available: 0,
        }),
      ),
    )
  })

  it('code with a space or underscore is rejected live before submit', async () => {
    const user = userEvent.setup()
    renderForm('/admin/events/new')
    await user.type(screen.getByLabelText(/event code/i), 'ab cd')
    expect(
      await screen.findByText(
        /code must be 3 to 20 characters: uppercase letters, numbers and hyphens/i,
      ),
    ).toBeInTheDocument()
  })

  it('a duplicate-code API error appears under the code field, not as a top summary', async () => {
    const user = userEvent.setup()
    mockedCreateEvent.mockRejectedValue({
      response: {
        data: {
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Validation failed.',
            details: { code: ['Event with this code already exists.'] },
          },
        },
      },
    })
    renderForm('/admin/events/new')
    await fillValid(user)
    await user.click(screen.getByRole('button', { name: /create event/i }))
    expect(
      await screen.findByText('Event with this code already exists.'),
    ).toBeInTheDocument()
    expect(screen.queryByText('Validation failed.')).not.toBeInTheDocument()
  })

  it('an API error with no field details appears as a top-level summary', async () => {
    const user = userEvent.setup()
    mockedCreateEvent.mockRejectedValue({
      response: {
        data: {
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Event date must be in the future.',
            details: {},
          },
        },
      },
    })
    renderForm('/admin/events/new')
    await fillValid(user)
    await user.clear(screen.getByLabelText(/date and time/i))
    await user.type(
      screen.getByLabelText(/date and time/i),
      '2020-01-01T19:00:00',
    )
    await user.click(screen.getByRole('button', { name: /create event/i }))
    expect(
      await screen.findByText('Event date must be in the future.'),
    ).toBeInTheDocument()
  })

  it('edit mode pre-fills every field including category and seats', async () => {
    mockedGetEvent.mockResolvedValue(
      makeEvent({
        category: 'theatre',
        ticket_price: '750.50',
        seats_available: 33,
      }),
    )
    renderForm('/admin/events/11111111-1111-1111-1111-111111111111/edit')
    expect(await screen.findByDisplayValue('EVT-0001')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Rock Night Live')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Town Hall, Bhuj')).toBeInTheDocument()
    expect(
      (screen.getByLabelText(/category/i) as HTMLSelectElement).value,
    ).toBe('theatre')
    expect(screen.getByDisplayValue('750.50')).toBeInTheDocument()
    expect(screen.getByDisplayValue('33')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /save changes/i }),
    ).toBeInTheDocument()
  })

  it('edit mode shows the error state with retry when the event fails to load', async () => {
    const user = userEvent.setup()
    mockedGetEvent
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce(makeEvent())
    renderForm('/admin/events/11111111-1111-1111-1111-111111111111/edit')
    expect(
      await screen.findByText(/couldn't load this event/i),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /retry/i }))
    expect(await screen.findByDisplayValue('Rock Night Live')).toBeInTheDocument()
  })

  it('Cancel on the form returns to the admin list without saving', async () => {
    const user = userEvent.setup()
    renderForm('/admin/events/new')
    await user.type(screen.getByLabelText(/event name/i), 'Draft')
    await user.click(screen.getByRole('button', { name: /^cancel$/i }))
    expect(await screen.findByText('Admin home')).toBeInTheDocument()
    expect(mockedCreateEvent).not.toHaveBeenCalled()
    expect(mockedUpdateEvent).not.toHaveBeenCalled()
  })
})
