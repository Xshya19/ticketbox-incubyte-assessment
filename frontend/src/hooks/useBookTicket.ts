import { useMutation, useQueryClient } from '@tanstack/react-query'
import { bookEvent, type Booking } from '../api/events'

export interface BookTicketVariables {
  eventId: string
  tickets: number
  eventName: string
}

/** Book tickets, then invalidate the event list and detail queries. */
export function useBookTicket() {
  const queryClient = useQueryClient()
  return useMutation<Booking, Error, BookTicketVariables>({
    mutationFn: ({ eventId, tickets }) => bookEvent(eventId, tickets),
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: ['events'] })
      void queryClient.invalidateQueries({
        queryKey: ['event', variables.eventId],
      })
    },
  })
}
