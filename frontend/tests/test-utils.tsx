import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, type RenderOptions } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { ToastProvider } from '../src/components/Toast'
import type { EventItem } from '../src/api/events'

export function makeEvent(overrides: Partial<EventItem> = {}): EventItem {
  return {
    id: '11111111-1111-1111-1111-111111111111',
    code: 'EVT-0001',
    name: 'Rock Night Live',
    venue: 'Town Hall, Bhuj',
    category: 'concert',
    date_time: '2026-12-20T13:30:00Z',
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
