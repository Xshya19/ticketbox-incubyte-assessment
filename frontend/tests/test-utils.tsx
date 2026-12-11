import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, type RenderOptions } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { ToastProvider } from '../src/components/Toast'
import type { Booking, EventItem } from '../src/api/events'

const upcomingEventDate = new Date(new Date().getFullYear() + 1, 11, 20, 12).toISOString()

export function makeBooking(overrides: Partial<Booking> = {}): Booking {
  return {
    id: '22222222-2222-2222-2222-222222222222',
    event: {
      id: '11111111-1111-1111-1111-111111111111',
      code: 'EVT-0001',
      name: 'Rock Night Live',
      venue: 'Town Hall, Bhuj',
      date_time: upcomingEventDate,
    },
    tickets: 2,
    total_price: '3000.00',
    status: 'confirmed',
    booked_at: '2026-12-10T10:00:00Z',
    cancelled_at: null,
    can_cancel: true,
    ...overrides,
  }
}

export function makeEvent(overrides: Partial<EventItem> = {}): EventItem {
  return {
    id: '11111111-1111-1111-1111-111111111111',
    code: 'EVT-0001',
    name: 'Rock Night Live',
    venue: 'Town Hall, Bhuj',
    category: 'concert',
    date_time: upcomingEventDate,
    ticket_price: '1500.00',
    seats_available: 42,
    total_seats: 100,
    is_sold_out: false,
    has_started: false,
    is_bookable: true,
    created_at: '2026-12-01T00:00:00Z',
    ...overrides,
  }
}

export function renderWithProviders(
  ui: ReactElement,
  { route = '/' }: { route?: string } = {},
  options?: Omit<RenderOptions, 'wrapper'>,
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(ui, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[route]}>
          <ToastProvider>{children}</ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>
    ),
    ...options,
  })
}
