import { apiClient } from './client'

export interface EventItem {
  id: string
  code: string
  name: string
  venue: string
  category: string
  date_time: string
  ticket_price: string
  seats_available: number
  total_seats: number
  is_sold_out: boolean
  has_started: boolean
  is_bookable: boolean
  created_at: string
}

export interface Booking {
  id: string
  event: {
    id: string
    code: string
    name: string
    venue: string
    date_time: string
  }
  tickets: number
  total_price: string
  status: string
  booked_at: string
  cancelled_at: string | null
  can_cancel: boolean
}

export interface Paginated<T> {
  count: number
  next: string | null
  previous: string | null
  results: T[]
}

export interface EventFilters {
  q?: string
  category?: string
  venue?: string
  date_from?: string
  date_to?: string
  min_price?: string
  max_price?: string
}

export function hasActiveFilters(filters: EventFilters): boolean {
  return Object.values(filters).some(
    (v) => v !== undefined && v !== '' && v !== null,
  )
}

export async function listEvents(
  page = 1,
  pageSize = 10,
): Promise<Paginated<EventItem>> {
  const { data } = await apiClient.get<Paginated<EventItem>>('/events', {
    params: { page, page_size: pageSize },
  })
  return data
}

export async function searchEvents(
  filters: EventFilters,
  page = 1,
  pageSize = 10,
): Promise<Paginated<EventItem>> {
  const { data } = await apiClient.get<Paginated<EventItem>>(
    '/events/search',
    { params: { ...filters, page, page_size: pageSize } },
  )
  return data
}

export async function getEvent(id: string): Promise<EventItem> {
  const { data } = await apiClient.get<EventItem>(`/events/${id}`)
  return data
}

export async function bookEvent(
  id: string,
  tickets: number,
): Promise<Booking> {
  const { data } = await apiClient.post<Booking>(`/events/${id}/book`, {
    tickets,
  })
  return data
}

/** Read the human-readable message out of the §5.4 error envelope. */
export function getApiErrorMessage(error: unknown): string {
  if (
    typeof error === 'object' &&
    error !== null &&
    'response' in error &&
    typeof (error as { response?: unknown }).response === 'object' &&
    (error as { response?: { data?: unknown } }).response?.data &&
    typeof (error as { response: { data: unknown } }).response.data ===
      'object'
  ) {
    const data = (error as { response: { data: { error?: { message?: string } } } })
      .response.data
    if (data.error?.message) return data.error.message
  }
  if (error instanceof Error) return error.message
  return 'Something went wrong. Please try again.'
}
