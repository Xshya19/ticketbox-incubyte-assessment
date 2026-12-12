import { apiClient } from './client'
import type { Booking, Paginated } from './events'

/** The user's own bookings, newest first, including cancelled ones. */
export async function listMyBookings(
  page = 1,
  pageSize = 10,
): Promise<Paginated<Booking>> {
  const { data } = await apiClient.get<Paginated<Booking>>('/bookings/me', {
    params: { page, page_size: pageSize },
  })
  return data
}

/** Cancel one booking; seats are returned to the event. */
export async function cancelBooking(id: string): Promise<Booking> {
  const { data } = await apiClient.post<Booking>(`/bookings/${id}/cancel`)
  return data
}

export async function verifyBooking(code: string): Promise<Booking> {
  const { data } = await apiClient.post<Booking>('/bookings/verify', { code })
  return data
}
