import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { expect, it, vi } from 'vitest'
import { bookEvent, type Booking } from '../src/api/events'
import { useBookTicket } from '../src/hooks/useBookTicket'
import { makeBooking } from './test-utils'

vi.mock('../src/api/events', () => ({ bookEvent: vi.fn() }))

it('refreshes a recently viewed booking history after the attendee books', async () => {
  const booking = makeBooking()
  let booked: Booking[] = []
  vi.mocked(bookEvent).mockImplementation(async () => {
    booked = [booking]
    return booking
  })
  const client = new QueryClient()
  const history = {
    queryKey: ['bookings', 'me', 'attendee', 1],
    queryFn: async () => booked,
    staleTime: 30_000,
  }
  expect(await client.fetchQuery(history)).toEqual([])
  const { result } = renderHook(useBookTicket, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  })
  await act(async () => {
    await result.current.mutateAsync({
      eventId: booking.event.id,
      eventName: booking.event.name,
      tickets: 2,
      attendeeName: 'Alex Example',
    })
  })
  expect(await client.fetchQuery(history)).toEqual([booking])
})
