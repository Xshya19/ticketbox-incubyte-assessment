import { useMutation, useQueryClient } from '@tanstack/react-query'
import { addSeats, getApiErrorMessage, type EventItem, type Paginated } from '../api/events'
import { useToast } from './useToast'

export interface AddSeatsVariables {
  eventId: string
  seats: number
  eventName: string
}

/** Show the confirmed inventory before refreshing the lists. */
export function useAddSeats() {
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  return useMutation<EventItem, Error, AddSeatsVariables>({
    mutationFn: ({ eventId, seats }) => addSeats(eventId, seats),
    onSuccess: (event, variables) => {
      queryClient.setQueryData(['event', event.id], event)
      queryClient.setQueriesData<Paginated<EventItem>>(
        { queryKey: ['events', 'admin'] },
        (page) => page && ({
          ...page,
          results: page.results.map((row) => row.id === event.id ? event : row),
        }),
      )
      void queryClient.invalidateQueries({ queryKey: ['events'] })
      showToast(`Added ${variables.seats} seats to ${variables.eventName}`)
    },
    onError: (err) => {
      showToast(getApiErrorMessage(err), 'error')
    },
  })
}
