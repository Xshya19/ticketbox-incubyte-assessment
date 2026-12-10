import { useState } from 'react'
import type { EventFilters } from '../api/events'

/** Applied (submitted) search filters for the dashboard. */
export function useSearch() {
  const [appliedFilters, setAppliedFilters] = useState<EventFilters>({})

  const applyFilters = (filters: EventFilters) => setAppliedFilters(filters)
  const clearFilters = () => setAppliedFilters({})

  return { appliedFilters, applyFilters, clearFilters }
}
