import { describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AuthContext, type AuthContextValue } from '../src/auth/context'
import MyBookingsPage from '../src/pages/MyBookingsPage'
import { makeBooking, renderWithProviders } from './test-utils'

vi.mock('../src/api/bookings', () => ({
  listMyBookings: vi.fn(),
  cancelBooking: vi.fn(),
}))

import { cancelBooking, listMyBookings } from '../src/api/bookings'

const mockedListMyBookings = vi.mocked(listMyBookings)
const mockedCancelBooking = vi.mocked(cancelBooking)

function pagedResults(results: ReturnType<typeof makeBooking>[], count = 1) {
  return { count, next: null, previous: null, results }
}

function renderBookings() {
  const session: AuthContextValue = {
    user: { id: 'user-1', email: 'user@example.com', full_name: 'Test User', role: 'user' },
    isAuthenticated: true,
    isLoading: false,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
  }
  return renderWithProviders(
    <AuthContext.Provider value={session}>
      <MyBookingsPage />
    </AuthContext.Provider>,
  )
}

describe('MyBookingsPage', () => {
  it('lists bookings newest first', async () => {
    const newer = makeBooking({
      id: '33333333-3333-3333-3333-333333333333',
      event: {
        id: '44444444-4444-4444-4444-444444444444',
        code: 'EVT-0002',
        name: 'Jazz Evening',
        venue: 'Town Hall, Bhuj',
        date_time: '2026-12-22T13:30:00Z',
      },
      booked_at: '2026-12-11T09:00:00Z',
    })
    const older = makeBooking({ booked_at: '2026-12-10T10:00:00Z' })
    mockedListMyBookings.mockResolvedValue(pagedResults([newer, older], 2))
    renderBookings()
    const newerEl = await screen.findByText('Jazz Evening')
    const olderEl = screen.getByText('Rock Night Live')
    expect(
      newerEl.compareDocumentPosition(olderEl) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  it('cancel flow updates the list to Cancelled', async () => {
    const user = userEvent.setup()
    const confirmed = makeBooking()
    const cancelled = makeBooking({
      status: 'cancelled',
      can_cancel: false,
      cancelled_at: '2026-12-11T10:00:00Z',
    })
    mockedListMyBookings
      .mockResolvedValueOnce(pagedResults([confirmed]))
      .mockResolvedValueOnce(pagedResults([cancelled]))
    mockedCancelBooking.mockResolvedValue(cancelled)

    renderBookings()
    await screen.findByText('Rock Night Live')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(
      await screen.findByText(
        /2 seats will be returned to Rock Night Live/i,
      ),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel booking' }))
    expect(mockedCancelBooking).toHaveBeenCalledWith(confirmed.id)
    // Exact match: the success toast also contains "Cancelled booking…",
    // so a regex would match two elements.
    expect(await screen.findByText('Cancelled')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Cancel' }),
    ).not.toBeInTheDocument()
  })

  it('cancelled bookings show a badge and no Cancel button', async () => {
    const cancelled = makeBooking({
      status: 'cancelled',
      can_cancel: false,
      cancelled_at: '2026-12-11T10:00:00Z',
    })
    mockedListMyBookings.mockResolvedValue(pagedResults([cancelled]))
    renderBookings()
    expect(await screen.findByText(/cancelled/i)).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Cancel' }),
    ).not.toBeInTheDocument()
  })
})
