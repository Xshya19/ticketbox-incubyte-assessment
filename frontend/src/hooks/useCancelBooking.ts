import { useMutation, useQueryClient } from '@tanstack/react-query'
import { cancelBooking } from '../api/bookings'
import { getApiErrorMessage, type Booking } from '../api/events'
import { useToast } from './useToast'

/**
 * Cancel a booking, then invalidate the bookings list and the affected
 * event queries so the returned seats show up everywhere.
 */
export function useCancelBooking() {
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  return useMutation<Booking, Error, Booking>({
    mutationFn: (booking) => cancelBooking(booking.id),
    onSuccess: (_data, booking) => {
      void queryClient.invalidateQueries({ queryKey: ['bookings', 'me'] })
      void queryClient.invalidateQueries({ queryKey: ['events'] })
      void queryClient.invalidateQueries({
        queryKey: ['event', booking.event.id],
      })
      showToast(`Cancelled booking for ${booking.event.name}`)
    },
    onError: (err) => {
      showToast(getApiErrorMessage(err), 'error')
    },
  })
}
