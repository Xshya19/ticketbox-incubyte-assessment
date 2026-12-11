import { describe, expect, it, vi, beforeEach } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import { Route, Routes } from 'react-router-dom'
import userEvent from '@testing-library/user-event'
import { AuthContext } from '../src/auth/context'
import type { AuthUser } from '../src/api/auth'
import MyBookingsPage from '../src/pages/MyBookingsPage'
import { makeBooking, renderWithProviders } from './test-utils'

vi.mock('../src/api/bookings', () => ({
  listMyBookings: vi.fn(),
  cancelBooking: vi.fn(),
}))

import { cancelBooking, listMyBookings } from '../src/api/bookings'

const mockedListMyBookings = vi.mocked(listMyBookings)
const mockedCancelBooking = vi.mocked(cancelBooking)

function pagedResults(
  results: ReturnType<typeof makeBooking>[],
  count = results.length,
) {
  return { count, next: null, previous: null, results }
}

function BookingRoutes({ user }: { user: AuthUser }) {
  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: true,
        isLoading: false,
        login: vi.fn(),
        register: vi.fn(),
        logout: vi.fn(),
      }}
    >
      <Routes>
        <Route path="/bookings" element={<MyBookingsPage />} />
        <Route path="/" element={<div>Dashboard home</div>} />
      </Routes>
    </AuthContext.Provider>
  )
}

const defaultUser: AuthUser = {
  id: 'user-1',
  email: 'user@example.com',
  full_name: 'Test User',
  role: 'user',
}

function renderBookings(user = defaultUser) {
  return renderWithProviders(<BookingRoutes user={user} />, { route: '/bookings' })
}

beforeEach(() => {
  vi.resetAllMocks()
})

describe('MyBookingsPage (deep)', () => {
  it('does not show the previous account bookings after an account change', async () => {
    mockedListMyBookings
      .mockResolvedValueOnce(
        pagedResults([
          makeBooking({
            event: {
              ...makeBooking().event,
              name: 'Account A private event',
            },
          }),
        ], 1),
      )
      .mockResolvedValueOnce(pagedResults([], 0))

    const rendered = renderBookings(defaultUser)
    expect(await screen.findByText('Account A private event')).toBeInTheDocument()

    rendered.rerender(
      <BookingRoutes
        user={{ ...defaultUser, id: 'user-2', email: 'other@example.com' }}
      />,
    )

    expect(await screen.findByText(/you have no bookings yet/i)).toBeInTheDocument()
    expect(screen.queryByText('Account A private event')).not.toBeInTheDocument()
    expect(mockedListMyBookings).toHaveBeenNthCalledWith(2, 1)
  })

  it('shows a skeleton while loading', () => {
    mockedListMyBookings.mockReturnValue(new Promise(() => {}))
    renderBookings()
    expect(
      screen.getByRole('status', { name: /loading bookings/i }),
    ).toBeInTheDocument()
  })

  it('shows the error state with the API message and retry recovers', async () => {
    const user = userEvent.setup()
    mockedListMyBookings
      .mockRejectedValueOnce({
        response: {
          data: {
            error: {
              code: 'SERVER_ERROR',
              message: 'Bookings service is down.',
              details: {},
            },
          },
        },
      })
      .mockResolvedValueOnce(pagedResults([makeBooking()], 1))
    renderBookings()
    expect(
      await screen.findByText(/couldn't load your bookings/i),
    ).toBeInTheDocument()
    expect(screen.getByText('Bookings service is down.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /retry/i }))
    expect(await screen.findByText('Rock Night Live')).toBeInTheDocument()
  })

  it('empty state offers "Browse events" which navigates home', async () => {
    const user = userEvent.setup()
    mockedListMyBookings.mockResolvedValue(pagedResults([], 0))
    renderBookings()
    expect(
      await screen.findByText(/you have no bookings yet/i),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /browse events/i }))
    expect(await screen.findByText('Dashboard home')).toBeInTheDocument()
  })

  it('shows the singular count for exactly one booking', async () => {
    mockedListMyBookings.mockResolvedValue(pagedResults([makeBooking()], 1))
    renderBookings()
    expect(await screen.findByText('1 booking')).toBeInTheDocument()
  })

  it('a failed cancel shows the API message in an error toast and keeps the booking', async () => {
    const user = userEvent.setup()
    mockedListMyBookings.mockResolvedValue(pagedResults([makeBooking()], 1))
    mockedCancelBooking.mockRejectedValue({
      response: {
        data: {
          error: {
            code: 'EVENT_STARTED',
            message: 'This event has already started.',
            details: {},
          },
        },
      },
    })
    renderBookings()
    await screen.findByText('Rock Night Live')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await user.click(screen.getByRole('button', { name: 'Cancel booking' }))
    const toastRegion = screen.getByTestId('toast-region')
    expect(
      await within(toastRegion).findByText('This event has already started.'),
    ).toBeInTheDocument()
    expect(screen.getByText('Rock Night Live')).toBeInTheDocument()
    expect(screen.getByText('Confirmed')).toBeInTheDocument()
  })

  it('"Keep booking" closes the cancel modal without calling the API', async () => {
    const user = userEvent.setup()
    mockedListMyBookings.mockResolvedValue(pagedResults([makeBooking()], 1))
    renderBookings()
    await screen.findByText('Rock Night Live')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(
      await screen.findByRole('dialog', { name: /cancel booking/i }),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /keep booking/i }))
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: /cancel booking/i }),
      ).not.toBeInTheDocument(),
    )
    expect(mockedCancelBooking).not.toHaveBeenCalled()
  })

  it('cancel modal states the exact seat count for a 1-ticket booking', async () => {
    const user = userEvent.setup()
    mockedListMyBookings.mockResolvedValue(
      pagedResults([makeBooking({ tickets: 1, total_price: '1500.00' })], 1),
    )
    renderBookings()
    await screen.findByText('Rock Night Live')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(
      await screen.findByText(/1 seat will be returned to rock night live/i),
    ).toBeInTheDocument()
  })

  it('paginates bookings: next loads page 2, previous returns to page 1', async () => {
    const user = userEvent.setup()
    mockedListMyBookings
      .mockResolvedValueOnce(
        pagedResults([makeBooking()], 12),
      )
      .mockResolvedValueOnce(
        pagedResults(
          [makeBooking({ id: '33333333-3333-3333-3333-333333333333' })],
          12,
        ),
      )
    renderBookings()
    expect(await screen.findByText('12 bookings')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /next page/i }))
    await waitFor(() =>
      expect(mockedListMyBookings).toHaveBeenNthCalledWith(2, 2),
    )
    await user.click(screen.getByRole('button', { name: /previous page/i }))
    // Page 1 is still inside the 30 s staleTime: served from cache,
    // no third request.
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: /previous page/i }),
      ).toBeDisabled(),
    )
    expect(mockedListMyBookings).toHaveBeenCalledTimes(2)
  })
})
