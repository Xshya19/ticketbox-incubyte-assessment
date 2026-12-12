import { describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { Route, Routes } from 'react-router-dom'
import userEvent from '@testing-library/user-event'
import EventDetailPage from '../src/pages/EventDetailPage'
import { AuthContext } from '../src/auth/context'
import { makeEvent, renderWithProviders } from './test-utils'

vi.mock('../src/api/events', async (importOriginal) => {
  const original =
    await importOriginal<typeof import('../src/api/events')>()
  return {
    ...original,
    getEvent: vi.fn(),
    bookEvent: vi.fn(),
  }
})

import { bookEvent, getEvent } from '../src/api/events'

const mockedGetEvent = vi.mocked(getEvent)
const mockedBookEvent = vi.mocked(bookEvent)

describe('EventDetailPage', () => {
  it('prefills an editable lead attendee, validates blanks, and submits the edited name', async () => {
    const user = userEvent.setup()
    mockedGetEvent.mockResolvedValue(makeEvent())
    mockedBookEvent.mockRejectedValueOnce(new Error('Network error')).mockResolvedValueOnce({
      id: 'booking-name', event: makeEvent(), tickets: 1, total_price: '1500.00',
      status: 'confirmed', booked_at: '2026-12-11T00:00:00Z', cancelled_at: null, can_cancel: true,
      attendee_name: 'Guest Example',
    })
    const auth = {
      user: { id: 1, email: 'alex@example.com', full_name: 'Alex Example', role: 'user' as const },
      isAuthenticated: true, isLoading: false, login: vi.fn(), register: vi.fn(), logout: vi.fn(),
    }
    renderWithProviders(
      <AuthContext.Provider value={auth}><Routes><Route path="/events/:id" element={<EventDetailPage />} /></Routes></AuthContext.Provider>,
      { route: '/events/11111111-1111-1111-1111-111111111111' },
    )
    await screen.findByText('Rock Night Live')
    await user.click(screen.getByRole('button', { name: /book 1 ticket/i }))
    const dialog = await screen.findByRole('dialog', { name: /confirm booking/i })
    const name = within(dialog).getByRole('textbox', { name: /lead attendee full name/i })
    expect(name).toHaveValue('Alex Example')
    expect(name).toHaveAttribute('autocomplete', 'name')
    expect(name).toHaveAttribute('maxlength', '150')
    await user.clear(name)
    await user.click(within(dialog).getByRole('button', { name: /^book tickets$/i }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/enter the lead attendee/i)
    expect(mockedBookEvent).not.toHaveBeenCalled()
    await user.type(name, 'Guest Example')
    await user.click(within(dialog).getByRole('button', { name: /^book tickets$/i }))
    expect(await screen.findByText('Network error')).toBeInTheDocument()
    expect(name).toHaveValue('Guest Example')
    await user.click(within(dialog).getByRole('button', { name: /^book tickets$/i }))
    await waitFor(() => expect(mockedBookEvent).toHaveBeenCalledWith(
      '11111111-1111-1111-1111-111111111111', 1, 'Guest Example',
    ))
  })

  it('renders the event detail and the ticket picker', async () => {
    mockedGetEvent.mockResolvedValue(makeEvent())
    renderWithProviders(
      <Routes>
        <Route path="/events/:id" element={<EventDetailPage />} />
      </Routes>,
      { route: '/events/11111111-1111-1111-1111-111111111111' },
    )
    expect(await screen.findByText('Rock Night Live')).toBeInTheDocument()
    expect(screen.getByText('Town Hall, Bhuj')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /increase tickets/i }),
    ).toBeInTheDocument()
  })

  it('groups ticket selection and live pricing in a named booking panel', async () => {
    mockedGetEvent.mockResolvedValue(makeEvent())
    renderWithProviders(
      <Routes>
        <Route path="/events/:id" element={<EventDetailPage />} />
      </Routes>,
      { route: '/events/11111111-1111-1111-1111-111111111111' },
    )

    const panel = await screen.findByRole('complementary', {
      name: /booking panel/i,
    })
    expect(panel).toContainElement(
      screen.getByRole('heading', { name: 'Book tickets' }),
    )
    // Screen-reader summary plus the visible counter-slip line.
    expect(within(panel).getAllByText(/× 1 =/).length).toBeGreaterThan(0)
  })

  it('shows a confirm modal with the total before booking', async () => {
    const user = userEvent.setup()
    mockedGetEvent.mockResolvedValue(makeEvent())
    mockedBookEvent.mockResolvedValue({
      id: 'booking-1',
      event: {
        id: makeEvent().id,
        code: 'EVT-0001',
        name: 'Rock Night Live',
        venue: 'Town Hall, Bhuj',
        date_time: '2026-12-20T13:30:00Z',
      },
      tickets: 2,
      total_price: '3000.00',
      status: 'confirmed',
      booked_at: '2026-12-11T00:00:00Z',
      cancelled_at: null,
      can_cancel: true,
    })
    renderWithProviders(
      <Routes>
        <Route path="/events/:id" element={<EventDetailPage />} />
      </Routes>,
      { route: '/events/11111111-1111-1111-1111-111111111111' },
    )
    await screen.findByText('Rock Night Live')
    await user.click(screen.getByRole('button', { name: /increase tickets/i }))
    await user.click(screen.getByRole('button', { name: /book 2 tickets/i }))
    const dialog = await screen.findByRole('dialog', {
      name: /confirm booking/i,
    })
    expect(dialog).toBeInTheDocument()
    // The modal repeats the total before the API call (the picker also
    // shows it live, so scope the assertion to the dialog).
    expect(within(dialog).getByText(/₹3,000/)).toBeInTheDocument()
    await user.type(screen.getByRole('textbox', { name: /lead attendee full name/i }), 'Alex Example')
    await user.click(screen.getByRole('button', { name: /^book tickets$/i }))
    await waitFor(() =>
      expect(mockedBookEvent).toHaveBeenCalledWith(
        '11111111-1111-1111-1111-111111111111',
        2,
        'Alex Example',
      ),
    )
  })

  it('shows the confirmation panel (single announcement) and refreshes the event after booking', async () => {
    const user = userEvent.setup()
    mockedGetEvent.mockResolvedValue(makeEvent())
    mockedBookEvent.mockResolvedValue({
      id: 'booking-1',
      event: {
        id: makeEvent().id,
        code: 'EVT-0001',
        name: 'Rock Night Live',
        venue: 'Town Hall, Bhuj',
        date_time: '2026-12-20T13:30:00Z',
      },
      tickets: 2,
      total_price: '3000.00',
      status: 'confirmed',
      booked_at: '2026-12-11T00:00:00Z',
      cancelled_at: null,
      can_cancel: true,
    })
    renderWithProviders(
      <Routes>
        <Route path="/events/:id" element={<EventDetailPage />} />
      </Routes>,
      { route: '/events/11111111-1111-1111-1111-111111111111' },
    )
    await screen.findByText('Rock Night Live')
    await user.click(screen.getByRole('button', { name: /increase tickets/i }))
    await user.click(screen.getByRole('button', { name: /book 2 tickets/i }))
    await user.type(screen.getByRole('textbox', { name: /lead attendee full name/i }), 'Alex Example')
    await user.click(screen.getByRole('button', { name: /^book tickets$/i }))
    // Exactly one announcement surface: the confirmation panel, no toast duplicate.
    expect(
      await screen.findByText(/booked 2 tickets for rock night live/i),
    ).toBeInTheDocument()
    expect(screen.getByTestId('toast-region')).toBeEmptyDOMElement()
    await waitFor(() =>
      expect(mockedGetEvent.mock.calls.length).toBeGreaterThan(1),
    )
  })

  it('fires the booking mutation exactly once on a double confirm while pending', async () => {
    const user = userEvent.setup()
    mockedGetEvent.mockResolvedValue(makeEvent())
    // The booking never resolves, so the mutation stays pending.
    mockedBookEvent.mockReturnValue(new Promise<never>(() => {}))
    renderWithProviders(
      <Routes>
        <Route path="/events/:id" element={<EventDetailPage />} />
      </Routes>,
      { route: '/events/11111111-1111-1111-1111-111111111111' },
    )
    await screen.findByText('Rock Night Live')
    await user.click(screen.getByRole('button', { name: /increase tickets/i }))
    await user.click(screen.getByRole('button', { name: /book 2 tickets/i }))
    await user.type(screen.getByRole('textbox', { name: /lead attendee full name/i }), 'Alex Example')
    await user.click(screen.getByRole('button', { name: /^book tickets$/i }))
    expect(mockedBookEvent).toHaveBeenCalledTimes(1)
    // While the request is in flight the Confirm button must be disabled…
    const confirm = screen.getByRole('button', { name: /^book tickets$/i })
    expect(confirm).toBeDisabled()
    // …and a second activation attempt (e.g. double Enter) must not
    // fire the mutation again.
    fireEvent.click(confirm)
    expect(mockedBookEvent).toHaveBeenCalledTimes(1)
  })

  it('shows an animated booking confirmation on success', async () => {
    const user = userEvent.setup()
    mockedGetEvent.mockResolvedValue(makeEvent())
    mockedBookEvent.mockResolvedValue({
      id: 'booking-1',
      event: {
        id: makeEvent().id,
        code: 'EVT-0001',
        name: 'Rock Night Live',
        venue: 'Town Hall, Bhuj',
        date_time: '2026-12-20T13:30:00Z',
      },
      tickets: 2,
      total_price: '3000.00',
      status: 'confirmed',
      booked_at: '2026-12-11T00:00:00Z',
      cancelled_at: null,
      can_cancel: true,
    })
    renderWithProviders(
      <Routes>
        <Route path="/events/:id" element={<EventDetailPage />} />
      </Routes>,
      { route: '/events/11111111-1111-1111-1111-111111111111' },
    )
    await screen.findByText('Rock Night Live')
    await user.click(screen.getByRole('button', { name: /increase tickets/i }))
    await user.click(screen.getByRole('button', { name: /book 2 tickets/i }))
    await user.type(screen.getByRole('textbox', { name: /lead attendee full name/i }), 'Alex Example')
    await user.click(screen.getByRole('button', { name: /^book tickets$/i }))
    const confirmation = await screen.findByTestId('booking-confirmation')
    expect(confirmation).toBeInTheDocument()
    expect(
      within(confirmation).getByText(/booked 2 tickets for rock night live/i),
    ).toBeInTheDocument()
  })

  it('shows an amber "Only N seats left" state at ten or fewer seats', async () => {
    mockedGetEvent.mockResolvedValue(makeEvent({ seats_available: 5 }))
    renderWithProviders(
      <Routes>
        <Route path="/events/:id" element={<EventDetailPage />} />
      </Routes>,
      { route: '/events/11111111-1111-1111-1111-111111111111' },
    )
    await screen.findByText('Rock Night Live')
    const seats = screen.getByText('Only 5 seats left')
    expect(seats).toBeInTheDocument()
    expect(seats.className).toContain('text-amber')
  })

  it('shows a danger "Sold out" stamp when sold out', async () => {
    mockedGetEvent.mockResolvedValue(
      makeEvent({ seats_available: 0, is_sold_out: true }),
    )
    renderWithProviders(
      <Routes>
        <Route path="/events/:id" element={<EventDetailPage />} />
      </Routes>,
      { route: '/events/11111111-1111-1111-1111-111111111111' },
    )
    await screen.findByText('Rock Night Live')
    const seats = screen.getByText('Sold out')
    expect(seats.className).toContain('text-danger')
    expect(seats.className).toContain('border-primary')
  })

  it('does not show seats left for an event that has started', async () => {
    mockedGetEvent.mockResolvedValue(
      makeEvent({ has_started: true, is_bookable: false }),
    )
    renderWithProviders(
      <Routes>
        <Route path="/events/:id" element={<EventDetailPage />} />
      </Routes>,
      { route: '/events/11111111-1111-1111-1111-111111111111' },
    )
    await screen.findByText('Rock Night Live')
    expect(screen.queryByText(/seats left/)).not.toBeInTheDocument()
    expect(screen.getByText('Event started')).toBeInTheDocument()
  })
})

describe('EventDetailPage final fix wave', () => {
  it('remounts the booking confirmation on a second booking', async () => {
    const user = userEvent.setup()
    mockedGetEvent.mockResolvedValue(makeEvent())
    mockedBookEvent
      .mockResolvedValueOnce({
        id: 'booking-1',
        event: {
          id: makeEvent().id,
          code: 'EVT-0001',
          name: 'Rock Night Live',
          venue: 'Town Hall, Bhuj',
          date_time: '2026-12-20T13:30:00Z',
        },
        tickets: 2,
        total_price: '3000.00',
        status: 'confirmed',
        booked_at: '2026-12-11T00:00:00Z',
        cancelled_at: null,
        can_cancel: true,
      })
      .mockResolvedValueOnce({
        id: 'booking-2',
        event: {
          id: makeEvent().id,
          code: 'EVT-0001',
          name: 'Rock Night Live',
          venue: 'Town Hall, Bhuj',
          date_time: '2026-12-20T13:30:00Z',
        },
        tickets: 2,
        total_price: '3000.00',
        status: 'confirmed',
        booked_at: '2026-12-11T00:01:00Z',
        cancelled_at: null,
        can_cancel: true,
      })
    renderWithProviders(
      <Routes>
        <Route path="/events/:id" element={<EventDetailPage />} />
      </Routes>,
      { route: '/events/11111111-1111-1111-1111-111111111111' },
    )
    await screen.findByText('Rock Night Live')
    // Booking again is deliberate. Returning to the picker keeps its count.
    const book = async (increase: boolean) => {
      if (increase) {
        await user.click(
          screen.getByRole('button', { name: /increase tickets/i }),
        )
      }
      await user.click(screen.getByRole('button', { name: /book 2 tickets/i }))
      await user.type(screen.getByRole('textbox', { name: /lead attendee full name/i }), 'Alex Example')
      await user.click(screen.getByRole('button', { name: /^book tickets$/i }))
    }
    await book(true)
    const firstConfirmation = await screen.findByTestId(
      'booking-confirmation',
    )
    expect(screen.getByLabelText('Number of tickets')).not.toBeVisible()
    expect(screen.getByRole('link', { name: 'Manage booking' })).toHaveAttribute('href', '/bookings')
    await user.click(screen.getByRole('button', { name: 'Book more tickets' }))
    await book(false)
    // A second booking must remount the confirmation (so the draw
    // animation replays), not update the same element in place.
    await waitFor(() =>
      expect(screen.getByTestId('booking-confirmation')).not.toBe(
        firstConfirmation,
      ),
    )
    expect(mockedBookEvent).toHaveBeenCalledTimes(2)
  })

  it('renders the event code and total seats as separate elements', async () => {
    mockedGetEvent.mockResolvedValue(makeEvent())
    renderWithProviders(
      <Routes>
        <Route path="/events/:id" element={<EventDetailPage />} />
      </Routes>,
      { route: '/events/11111111-1111-1111-1111-111111111111' },
    )
    await screen.findByText('Rock Night Live')
    // Label/value rows (dt/dd), no middle-dot separator between values.
    expect(screen.getByText('Event code')).toBeInTheDocument()
    expect(screen.getByText('EVT-0001')).toBeInTheDocument()
    expect(screen.getByText('Total seats')).toBeInTheDocument()
    expect(screen.getByText('100')).toBeInTheDocument()
  })
})
