import { useQuery } from '@tanstack/react-query'
import { listMyBookings } from '../api/bookings'

/** The logged-in user's bookings, newest first. */
export function useMyBookings(page = 1) {
  return useQuery({
    queryKey: ['bookings', 'me', page],
    queryFn: () => listMyBookings(page),
    staleTime: 30_000,
  })
}
