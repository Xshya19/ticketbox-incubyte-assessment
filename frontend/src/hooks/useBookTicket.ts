import { useMutation, useQueryClient } from '@tanstack/react-query'
import { bookEvent, type Booking } from '../api/events'

export interface BookTicketVariables {
  eventId: string
  tickets: number
  eventName: string
  attendeeName: string
}

/** Refresh inventory and booking history when a new pass is issued. */
export function useBookTicket() {
  const queryClient = useQueryClient()
  return useMutation<Booking, Error, BookTicketVariables>({
    mutationFn: ({ eventId, tickets, attendeeName }) => bookEvent(eventId, tickets, attendeeName),
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: ['events'] })
      void queryClient.invalidateQueries({
        queryKey: ['event', variables.eventId],
      })
      void queryClient.invalidateQueries({ queryKey: ['bookings', 'me'] })
    },
  })
}
