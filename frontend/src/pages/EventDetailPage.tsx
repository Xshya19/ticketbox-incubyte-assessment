import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { getEvent, getApiErrorMessage } from '../api/events'
import { useBookTicket } from '../hooks/useBookTicket'
import { useToast } from '../hooks/useToast'
import ConfirmModal from '../components/ConfirmModal'
import BookingConfirmation from '../components/BookingConfirmation'
import TicketPicker from '../components/TicketPicker'
import Skeleton from '../components/Skeleton'
import {
  eventDay,
  eventMonth,
  formatEventDate,
  formatINR,
} from '../utils/format'

export default function EventDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { showToast } = useToast()
  const [pendingCount, setPendingCount] = useState<number | null>(null)
  const [confirmation, setConfirmation] = useState<{
    id: string
    message: string
  } | null>(null)
  const bookTicket = useBookTicket()

  const {
    data: event,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['event', id],
    queryFn: () => getEvent(id ?? ''),
    staleTime: 30_000,
    enabled: Boolean(id),
  })

  if (isLoading) {
    return (
      <main className="mx-auto max-w-[1200px] bg-paper px-6 py-8 font-sans text-ink">
        <Skeleton count={1} />
      </main>
    )
  }

  if (isError || !event) {
    return (
      <main className="mx-auto max-w-[1200px] bg-paper px-6 py-8 font-sans text-ink">
        <p className="font-display text-xl font-bold">
          Couldn&apos;t load this event.
        </p>
        {error && (
          <p className="mt-1 text-sm text-muted">
            {getApiErrorMessage(error)}
          </p>
        )}
        <button
          type="button"
          onClick={() => void refetch()}
          className="mt-4 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          Retry
        </button>
      </main>
    )
  }

  const soldOut = event.is_sold_out || event.seats_available <= 0
  const started = event.has_started
  const lowSeats = !soldOut && event.seats_available <= 10
  const bookable = event.is_bookable && !soldOut && !started
  const total =
    pendingCount === null
      ? null
      : formatINR(Number(event.ticket_price) * pendingCount)

  const confirmBooking = () => {
    if (pendingCount === null) return
    // Guard against double activation (double-click / double Enter)
    // while the booking request is in flight — a second mutation would
    // create a second booking and decrement seats twice.
    if (bookTicket.isPending) return
    const count = pendingCount
    bookTicket.mutate(
      { eventId: event.id, tickets: count, eventName: event.name },
      {
        onSuccess: (booking) => {
          setPendingCount(null)
          setConfirmation({
            id: booking.id,
            message: `Booked ${count} tickets for ${event.name}`,
          })
          showToast(`Booked ${count} tickets for ${event.name}`)
        },
        onError: (err) => {
          showToast(getApiErrorMessage(err), 'error')
        },
      },
    )
  }

  return (
    <main className="mx-auto max-w-[1200px] bg-paper px-6 py-8 font-sans text-ink">
      {confirmation && (
        <BookingConfirmation
          key={confirmation.id}
          message={confirmation.message}
        />
      )}
      <article className="rounded-xl border border-line bg-card p-6">
        <div className="flex flex-col gap-6 sm:flex-row">
          <div className="flex shrink-0 flex-row items-baseline gap-2 sm:w-[92px] sm:flex-col sm:items-center sm:justify-start sm:gap-0">
            <span className="font-display text-5xl font-extrabold leading-none tracking-tight">
              {eventDay(event.date_time)}
            </span>
            <span className="font-display text-base font-bold tracking-wide text-muted">
              {eventMonth(event.date_time)}
            </span>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <h1 className="font-display text-3xl font-extrabold tracking-tight">
                {event.name}
              </h1>
              <span className="shrink-0 rounded-full border border-line px-2.5 py-0.5 text-xs font-medium text-muted">
                {event.category}
              </span>
            </div>
            <p className="mt-1 text-muted">{event.venue}</p>
            <p className="mt-1 text-muted">
              {formatEventDate(event.date_time)}
            </p>
            <p className="mt-2 text-lg">
              <span className="font-semibold text-primary">
                {formatINR(event.ticket_price)}
              </span>
              {/* Seats state, mirroring EventCard: sold out is muted,
                  ≤ 10 seats is amber, a started event is unbookable. */}
              {started ? (
                <span className="ml-3 text-sm font-medium text-muted">
                  Event started
                </span>
              ) : soldOut ? (
                <span className="ml-3 text-sm font-medium text-muted">
                  No seats left
                </span>
              ) : lowSeats ? (
                <span className="ml-3 text-sm font-medium text-amber">
                  Only {event.seats_available} left
                </span>
              ) : (
                <span className="ml-3 text-sm font-medium text-teal">
                  {event.seats_available} seats left
                </span>
              )}
            </p>
            <p className="mt-1 text-sm text-muted">
              <span>Event code {event.code}</span>
              <span className="ml-2">{event.total_seats} total seats</span>
            </p>
          </div>
        </div>

        <div className="mt-8 border-t border-line pt-6">
          <h2 className="font-display text-xl font-bold">Book tickets</h2>
          {bookable ? (
            <div className="mt-4">
              <TicketPicker event={event} onConfirm={setPendingCount} />
            </div>
          ) : (
            <p className="mt-2 text-sm text-muted">
              {started
                ? 'This event has already started.'
                : 'This event is sold out.'}
            </p>
          )}
        </div>
      </article>

      <ConfirmModal
        open={pendingCount !== null}
        title="Confirm booking"
        confirmLabel="Confirm"
        confirmDisabled={bookTicket.isPending}
        onConfirm={confirmBooking}
        onCancel={() => setPendingCount(null)}
      >
        <p>
          {pendingCount} {pendingCount === 1 ? 'ticket' : 'tickets'} for{' '}
          {event.name} at {event.venue}.
        </p>
        <p className="mt-2 text-base font-semibold text-ink">
          Total: {total}
        </p>
      </ConfirmModal>
    </main>
  )
}
