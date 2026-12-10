import { useQuery } from '@tanstack/react-query'
import {
  hasActiveFilters,
  listEvents,
  searchEvents,
  type EventFilters,
} from '../api/events'

/** Upcoming events (or the filtered search) for the dashboard. */
export function useEvents(filters: EventFilters = {}, page = 1) {
  return useQuery({
    queryKey: ['events', filters, page],
    queryFn: () =>
      hasActiveFilters(filters)
        ? searchEvents(filters, page)
        : listEvents(page),
    staleTime: 30_000,
  })
}
