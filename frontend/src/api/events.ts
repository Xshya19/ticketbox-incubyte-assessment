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
  /** Optional for compatibility with older API responses and fixtures. */
  attendee_name?: string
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
  const timeZone = filters.date_from || filters.date_to
    ? Intl.DateTimeFormat().resolvedOptions().timeZone
    : undefined
  const { data } = await apiClient.get<Paginated<EventItem>>(
    '/events/search',
    { params: { ...filters, time_zone: timeZone, page, page_size: pageSize } },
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
  attendeeName?: string,
): Promise<Booking> {
  const { data } = await apiClient.post<Booking>(`/events/${id}/book`, {
    tickets,
    ...(attendeeName === undefined ? {} : { attendee_name: attendeeName }),
  })
  return data
}

export interface EventInput {
  code: string
  name: string
  venue: string
  category: string
  date_time: string
  ticket_price: string
  seats_available: number
}

export interface EventUpdateInput extends EventInput {
  expected_seats_available?: number
}

/** Create an event (admin). `total_seats` starts equal to `seats_available`. */
export async function createEvent(payload: EventInput): Promise<EventItem> {
  const { data } = await apiClient.post<EventItem>('/events', payload)
  return data
}

/** Full update of an event (admin); `code` may change but must stay unique. */
export async function updateEvent(
  id: string,
  payload: EventUpdateInput,
): Promise<EventItem> {
  const { data } = await apiClient.put<EventItem>(`/events/${id}`, payload)
  return data
}

/** Delete an event (admin); fails with 400 when it has confirmed bookings. */
export async function deleteEvent(id: string): Promise<void> {
  await apiClient.delete(`/events/${id}`)
}

/** Add seats to an event (admin); both seat counts grow. */
export async function addSeats(
  id: string,
  seats: number,
): Promise<EventItem> {
  const { data } = await apiClient.post<EventItem>(
    `/events/${id}/add-seats`,
    { seats },
  )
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
