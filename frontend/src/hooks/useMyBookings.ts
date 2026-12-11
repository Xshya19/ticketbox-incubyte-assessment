import { useQuery } from '@tanstack/react-query'
import { listMyBookings } from '../api/bookings'

/** The logged-in user's bookings, newest first. */
export function useMyBookings(userId: string | null, page = 1) {
  return useQuery({
    queryKey: ['bookings', 'me', userId, page],
    queryFn: () => listMyBookings(page),
    staleTime: 30_000,
    enabled: userId !== null,
  })
}
