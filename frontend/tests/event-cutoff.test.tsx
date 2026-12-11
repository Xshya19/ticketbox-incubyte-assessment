import { act, cleanup, fireEvent, screen, within } from '@testing-library/react'
import { Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cancelBooking, listMyBookings } from '../src/api/bookings'
import { bookEvent, getEvent } from '../src/api/events'
import { AuthContext } from '../src/auth/context'
import EventCard from '../src/components/EventCard'
import EventDetailPage from '../src/pages/EventDetailPage'
import MyBookingsPage from '../src/pages/MyBookingsPage'
import { makeBooking, makeEvent, renderWithProviders } from './test-utils'

vi.mock('../src/api/bookings', () => ({
  cancelBooking: vi.fn(),
  listMyBookings: vi.fn(),
}))

vi.mock('../src/api/events', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/api/events')>()),
  bookEvent: vi.fn(),
  getEvent: vi.fn(),
}))

const STARTS_AT = '2030-04-01T13:30:00Z'
const START_TIME = Date.parse(STARTS_AT)

async function openBookingConfirmation() {
  const event = makeEvent({ date_time: STARTS_AT })
  vi.mocked(getEvent).mockResolvedValue(event)
  renderWithProviders(
    <Routes>
      <Route path="/events/:id" element={<EventDetailPage />} />
    </Routes>,
    { route: `/events/${event.id}` },
  )
  await act(() => vi.advanceTimersByTimeAsync(0))
  fireEvent.click(screen.getByRole('button', { name: 'Book 1 ticket' }))
  return screen.getByRole('dialog', { name: 'Confirm booking' })
}

async function openCancellationConfirmation() {
  const booking = makeBooking()
  booking.event.date_time = STARTS_AT
  vi.mocked(listMyBookings).mockResolvedValue({
    count: 1,
    next: null,
    previous: null,
    results: [booking],
  })
  renderWithProviders(
    <AuthContext.Provider
      value={{
        user: {
          id: 'user-1',
          email: 'user@example.com',
          full_name: 'Test User',
          role: 'user',
        },
        isAuthenticated: true,
        isLoading: false,
        login: vi.fn(),
        register: vi.fn(),
        logout: vi.fn(),
      }}
    >
      <MyBookingsPage />
    </AuthContext.Provider>,
  )
  await act(() => vi.advanceTimersByTimeAsync(0))
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  return screen.getByRole('dialog', { name: 'Cancel booking' })
}

describe('event start cutoff', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(bookEvent).mockResolvedValue(makeBooking())
    vi.mocked(cancelBooking).mockResolvedValue(makeBooking())
    vi.useFakeTimers()
    vi.setSystemTime(START_TIME - 1_000)
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('disables the event card Book button at the start time', () => {
    renderWithProviders(<EventCard event={makeEvent({ date_time: STARTS_AT })} />)

    act(() => vi.advanceTimersByTime(999))
    // Before the cutoff the card CTA is a live link to the event page.
    expect(screen.getByRole('link', { name: /book tickets for/i })).toBeInTheDocument()

    act(() => vi.advanceTimersByTime(1))
    expect(screen.getByRole('button', { name: 'Event started' })).toBeDisabled()
  })

  it('honors a server denial even when the event is still in the future', () => {
    renderWithProviders(
      <EventCard event={makeEvent({ date_time: STARTS_AT, is_bookable: false })} />,
    )

    expect(screen.getByRole('button')).toBeDisabled()
  })

  it('handles events further away than a browser timer can represent', () => {
    vi.setSystemTime(START_TIME - 30 * 24 * 60 * 60 * 1_000)
    renderWithProviders(<EventCard event={makeEvent({ date_time: STARTS_AT })} />)

    act(() => vi.advanceTimersToNextTimer())
    expect(screen.getByRole('link', { name: /book tickets for/i })).toBeInTheDocument()

    act(() => vi.advanceTimersToNextTimer())
    expect(screen.getByRole('button', { name: 'Event started' })).toBeDisabled()
  })

  it('catches up when the page returns to visibility before its timer fires', () => {
    renderWithProviders(<EventCard event={makeEvent({ date_time: STARTS_AT })} />)
    expect(screen.getByRole('link', { name: /book tickets for/i })).toBeInTheDocument()

    vi.setSystemTime(START_TIME)
    fireEvent(document, new Event('visibilitychange'))

    expect(screen.getByRole('button', { name: 'Event started' })).toBeDisabled()
  })

  it('closes an open booking confirmation and disables Book without refetching', async () => {
    await openBookingConfirmation()

    await act(() => vi.advanceTimersByTimeAsync(1_000))

    expect(screen.queryByRole('dialog', { name: 'Confirm booking' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Book tickets' })).toBeDisabled()
    expect(getEvent).toHaveBeenCalledTimes(1)
  })

  it('rejects the booking confirm click after the deadline even before React updates the UI', async () => {
    const dialog = await openBookingConfirmation()

    vi.setSystemTime(START_TIME)
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Book tickets' }))
    })

    expect(bookEvent).not.toHaveBeenCalled()
  })

  it('hides Cancel and closes an open cancellation confirmation without refetching', async () => {
    await openCancellationConfirmation()

    await act(() => vi.advanceTimersByTimeAsync(1_000))

    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Cancel booking' })).not.toBeInTheDocument()
    expect(listMyBookings).toHaveBeenCalledTimes(1)
  })

  it('rejects the cancel confirm click after the deadline even before React updates the UI', async () => {
    const dialog = await openCancellationConfirmation()

    vi.setSystemTime(START_TIME)
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel booking' }))
    })

    expect(cancelBooking).not.toHaveBeenCalled()
  })
})
