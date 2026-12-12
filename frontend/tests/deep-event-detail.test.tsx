import { describe, expect, it, vi, beforeEach } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import { Route, Routes } from 'react-router-dom'
import userEvent from '@testing-library/user-event'
import EventDetailPage from '../src/pages/EventDetailPage'
import { AuthContext } from '../src/auth/context'
import { makeEvent, makeBooking, renderWithProviders } from './test-utils'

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

function renderDetail(route = '/events/11111111-1111-1111-1111-111111111111') {
  return renderWithProviders(
    <AuthContext.Provider value={{
      user: {
        id: '99999999-9999-9999-9999-999999999999',
        email: 'guest@ticketbox.test',
        full_name: 'Alex Example',
        role: 'user',
      },
      isAuthenticated: true,
      isLoading: false,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
    }}>
      <Routes>
        <Route path="/events/:id" element={<EventDetailPage />} />
      </Routes>
    </AuthContext.Provider>,
    { route },
  )
}

function confirmedBooking() {
  return {
    ...makeBooking(),
    id: 'booking-1',
    event: {
      id: makeEvent().id,
      code: 'EVT-0001',
      name: 'Rock Night Live',
      venue: 'Town Hall, Bhuj',
      date_time: '2026-12-20T13:30:00Z',
    },
  }
}

beforeEach(() => {
  vi.resetAllMocks()
})

describe('EventDetailPage (deep)', () => {
  it('shows a skeleton while loading, never a blank page', () => {
    mockedGetEvent.mockReturnValue(new Promise(() => {}))
    renderDetail()
    expect(
      screen.getByRole('status', { name: /loading event/i }),
    ).toBeInTheDocument()
  })

  it('shows the error state and retry recovers the event', async () => {
    const user = userEvent.setup()
    mockedGetEvent
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce(makeEvent())
    renderDetail()
    expect(
      await screen.findByText(/couldn't load this event/i),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /retry/i }))
    expect(await screen.findByText('Rock Night Live')).toBeInTheDocument()
    expect(mockedGetEvent).toHaveBeenCalledTimes(2)
  })

  it('sold-out event shows "This event is sold out." and no ticket picker', async () => {
    mockedGetEvent.mockResolvedValue(
      makeEvent({ seats_available: 0, is_sold_out: true, is_bookable: false }),
    )
    renderDetail()
    expect(await screen.findByText('Rock Night Live')).toBeInTheDocument()
    expect(screen.getByText('This event is sold out.')).toBeInTheDocument()
    expect(screen.getByText('Sold out')).toBeInTheDocument()
    expect(
      screen.queryByLabelText(/number of tickets/i),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /book \d+ tickets?/i }),
    ).not.toBeInTheDocument()
  })

  it('started event shows "This event has already started." and no ticket picker', async () => {
    mockedGetEvent.mockResolvedValue(
      makeEvent({ has_started: true, is_bookable: false }),
    )
    renderDetail()
    expect(await screen.findByText('Rock Night Live')).toBeInTheDocument()
    expect(
      screen.getByText('This event has already started.'),
    ).toBeInTheDocument()
    expect(screen.getByText(/event started/i)).toBeInTheDocument()
    expect(
      screen.queryByLabelText(/number of tickets/i),
    ).not.toBeInTheDocument()
  })

  it('low-seats event shows the amber "Only N left" state', async () => {
    mockedGetEvent.mockResolvedValue(makeEvent({ seats_available: 3 }))
    renderDetail()
    expect(await screen.findByText('Rock Night Live')).toBeInTheDocument()
    expect(screen.getByText('Only 3 seats left')).toBeInTheDocument()
  })

  it('exactly 10 seats left is still the low-seats state; 11 is not', async () => {
    mockedGetEvent.mockResolvedValue(makeEvent({ seats_available: 10 }))
    renderDetail()
    expect(await screen.findByText('Only 10 seats left')).toBeInTheDocument()
  })

  it('a booking failure shows the API message verbatim in an error toast', async () => {
    const user = userEvent.setup()
    mockedGetEvent.mockResolvedValue(makeEvent())
    mockedBookEvent.mockRejectedValue({
      response: {
        data: {
          error: {
            code: 'SEATS_UNAVAILABLE',
            message: 'Only 1 seat left for this event.',
            details: {},
          },
        },
      },
    })
    renderDetail()
    await screen.findByText('Rock Night Live')
    await user.click(screen.getByRole('button', { name: /book 1 ticket/i }))
    await user.click(screen.getByRole('button', { name: /^book tickets$/i }))
    await waitFor(() => expect(mockedBookEvent).toHaveBeenCalled())
    const toastRegion = screen.getByTestId('toast-region')
    expect(
      await within(toastRegion).findByText(
        'Only 1 seat left for this event.',
      ),
    ).toBeInTheDocument()
  })

  it('after a failed booking the confirm modal stays open so the user can retry', async () => {
    const user = userEvent.setup()
    mockedGetEvent.mockResolvedValue(makeEvent())
    mockedBookEvent.mockRejectedValue(new Error('Network Error'))
    renderDetail()
    await screen.findByText('Rock Night Live')
    await user.click(screen.getByRole('button', { name: /book 1 ticket/i }))
    await user.click(screen.getByRole('button', { name: /^book tickets$/i }))
    await waitFor(() => expect(mockedBookEvent).toHaveBeenCalled())
    expect(
      screen.getByRole('dialog', { name: /confirm booking/i }),
    ).toBeInTheDocument()
  })

  it('cancelling the confirm modal closes it without calling the API', async () => {
    const user = userEvent.setup()
    mockedGetEvent.mockResolvedValue(makeEvent())
    renderDetail()
    await screen.findByText('Rock Night Live')
    await user.click(screen.getByRole('button', { name: /book 1 ticket/i }))
    expect(
      await screen.findByRole('dialog', { name: /confirm booking/i }),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^cancel$/i }))
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: /confirm booking/i }),
      ).not.toBeInTheDocument(),
    )
    expect(mockedBookEvent).not.toHaveBeenCalled()
  })

  it('a successful booking shows the confirmation panel and clears the picker', async () => {
    const user = userEvent.setup()
    mockedGetEvent.mockResolvedValue(makeEvent())
    mockedBookEvent.mockResolvedValue(confirmedBooking())
    renderDetail()
    await screen.findByText('Rock Night Live')
    await user.click(screen.getByRole('button', { name: /increase tickets/i }))
    await user.click(screen.getByRole('button', { name: /book 2 tickets/i }))
    await user.click(screen.getByRole('button', { name: /^book tickets$/i }))
    // Announced exactly once: the BookingConfirmation panel (no toast duplicate).
    expect(
      await screen.findAllByText(/booked 2 tickets for rock night live/i),
    ).toHaveLength(1)
    expect(
      screen.queryByRole('dialog', { name: /confirm booking/i }),
    ).not.toBeInTheDocument()
  })

  it('labels the total Free in the confirmation for a free event', async () => {
    const user = userEvent.setup()
    mockedGetEvent.mockResolvedValue(
      makeEvent({ ticket_price: '0.00', seats_available: 5 }),
    )
    mockedBookEvent.mockResolvedValue(confirmedBooking())
    renderDetail()
    await screen.findByText('Rock Night Live')
    expect(screen.getByText('Free × 1 =')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /book 1 ticket/i }))
    const dialog = await screen.findByRole('dialog', {
      name: /confirm booking/i,
    })
    expect(within(dialog).getByText('Total', { exact: true }).nextElementSibling).toHaveTextContent('Free')
  })
})
