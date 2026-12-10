import { useMutation, useQueryClient } from '@tanstack/react-query'
import { addSeats, getApiErrorMessage, type EventItem } from '../api/events'
import { useToast } from './useToast'

export interface AddSeatsVariables {
  eventId: string
  seats: number
  eventName: string
}

/** Add seats to an event, then refresh the event list. */
export function useAddSeats() {
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  return useMutation<EventItem, Error, AddSeatsVariables>({
    mutationFn: ({ eventId, seats }) => addSeats(eventId, seats),
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: ['events'] })
      showToast(`Added ${variables.seats} seats to ${variables.eventName}`)
    },
    onError: (err) => {
      showToast(getApiErrorMessage(err), 'error')
    },
  })
}
