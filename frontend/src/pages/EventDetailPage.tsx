import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { getEvent, getApiErrorMessage } from '../api/events'
import { useBookTicket } from '../hooks/useBookTicket'
import { eventHasStarted, useEventStarted } from '../hooks/useEventStarted'
import { useToast } from '../hooks/useToast'
import ConfirmModal from '../components/ConfirmModal'
import BookingConfirmation from '../components/BookingConfirmation'
import TicketPicker from '../components/TicketPicker'
import Skeleton from '../components/Skeleton'
import {
  CATEGORY_BLOCK,
  eventDay,
  eventMonth,
  formatEventDate,
  formatINR,
  formatPrice,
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
  const soldOut =
    event !== undefined && (event.is_sold_out || event.seats_available <= 0)
  const started = useEventStarted(event?.date_time, event?.has_started)
  const bookable = event?.is_bookable === true && !soldOut && !started

  useEffect(() => {
    if (!bookable) setPendingCount(null)
  }, [bookable])

  if (isLoading) {
    return (
      <main className="mx-auto max-w-[1200px] bg-paper px-6 py-8 font-sans text-ink">
        <Skeleton variant="panel" label="Loading event" />
      </main>
    )
  }

  if (isError || !event) {
    return (
      <main className="mx-auto max-w-[1200px] bg-paper px-6 py-8 font-sans text-ink">
        <p role="alert" className="font-display text-xl font-bold">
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
          className="mt-4 inline-flex min-h-11 items-center bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          Retry
        </button>
      </main>
    )
  }

  const lowSeats = !soldOut && event.seats_available <= 10
  const total =
    pendingCount === null
      ? null
      : Number(event.ticket_price) === 0
        ? 'Free'
        : formatINR(event.ticket_price, pendingCount)

  const confirmBooking = () => {
    if (pendingCount === null || !bookable || eventHasStarted(event.date_time)) {
      return
    }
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
          // The confirmation panel (role="status") announces the booking;
          // a second identical toast would double-announce it.
          setConfirmation({
            id: booking.id,
            message: `Booked ${count} ${
              count === 1 ? 'ticket' : 'tickets'
            } for ${event.name}`,
          })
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
      <article className="border-2 border-ink bg-card">
        <div className="grid lg:grid-cols-[minmax(0,1fr)_340px]">
          <section
            aria-label="Event details"
            className="p-5 sm:p-7 lg:p-8"
          >
            <div className="flex items-start gap-4 sm:gap-6">
              <div className="flex h-20 w-[72px] shrink-0 flex-col items-center justify-center border-2 border-ink bg-paper text-primary sm:h-24 sm:w-[92px]">
                <span className="font-display text-4xl font-extrabold leading-none tracking-tight sm:text-5xl">
                  {eventDay(event.date_time)}
                </span>
                <span className="mt-1 font-display text-xs font-bold tracking-wide text-muted sm:text-sm">
                  {eventMonth(event.date_time)}
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-col items-start gap-2 sm:flex-row sm:justify-between">
                  <h1 className="min-w-0 font-display text-3xl font-extrabold tracking-tight [overflow-wrap:anywhere] [text-wrap:pretty] sm:flex-1 sm:text-4xl">
                    {event.name}
                  </h1>
                  <span className="flex shrink-0 items-center gap-2 text-[12px] font-semibold text-ink">
                    <span
                      aria-hidden="true"
                      className={`inline-block h-2.5 w-2.5 ${CATEGORY_BLOCK[event.category] ?? 'bg-control-edge'}`}
                    />
                    <span className="capitalize">{event.category}</span>
                  </span>
                </div>
                <p className="mt-3 text-base font-medium text-ink [overflow-wrap:anywhere]">
                  {event.venue}
                </p>
                <p className="mt-1 text-sm text-muted">
                  {formatEventDate(event.date_time)}
                </p>
                <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
                  <span className="font-display text-2xl font-extrabold tracking-[-0.01em] text-ink tabular-nums">
                    {formatPrice(event.ticket_price)}
                  </span>
                  {/* Seat status stays explicit text, never colour alone. */}
                  {started ? (
                    <span className="border border-control-edge bg-paper px-3 py-1 text-xs font-semibold text-muted">
                      Event started
                    </span>
                  ) : soldOut ? (
                    <span className="inline-block -rotate-4 border-2 border-primary px-3 py-1 font-display text-xs font-extrabold text-danger">
                      Sold out
                    </span>
                  ) : lowSeats ? (
                    <span className="bg-amber/10 px-3 py-1 text-xs font-semibold text-amber">
                      Only {event.seats_available} seats left
                    </span>
                  ) : (
                    <span className="text-sm font-medium text-muted tabular-nums">
                      {event.seats_available} seats left
                    </span>
                  )}
                </div>
                <dl className="mt-6 border-t border-line pt-4 text-sm">
                  <div className="flex items-baseline gap-2">
                    <dt className="text-muted">Event code</dt>
                    <span aria-hidden="true" className="flex-1 border-b-2 border-dotted border-control-edge" />
                    <dd translate="no" className="font-mono text-xs font-medium text-ink">
                      {event.code}
                    </dd>
                  </div>
                  <div className="mt-2 flex items-baseline gap-2 tabular-nums">
                    <dt className="text-muted">Total seats</dt>
                    <span aria-hidden="true" className="flex-1 border-b-2 border-dotted border-control-edge" />
                    <dd className="font-semibold text-ink">{event.total_seats}</dd>
                  </div>
                </dl>
              </div>
            </div>
          </section>

          <aside
            aria-label="Booking panel"
            className="relative p-5 sm:p-7 lg:p-8"
          >
            {/* Tear-off booking coupon: the one place perforation is
                functional anatomy (Counterfoil hybrid). */}
            <div className="h-full border-2 border-dashed border-ink bg-paper p-5">
            <h2 className="font-display text-xl font-bold">
              Book tickets
            </h2>
            {bookable ? (
              <>
                <p className="mt-1 text-sm leading-relaxed text-muted">
                  Choose a quantity and review your total before confirming.
                </p>
                <div className="mt-5">
                  <TicketPicker
                    event={event}
                    onConfirm={(count) => {
                      if (!eventHasStarted(event.date_time)) setPendingCount(count)
                    }}
                  />
                </div>
              </>
            ) : (
              <>
                <p role="status" className="mt-2 text-sm text-muted">
                  {started
                    ? 'This event has already started.'
                    : soldOut
                      ? 'This event is sold out.'
                      : 'Tickets cannot be booked for this event.'}
                </p>
                {started && (
                  <button
                    type="button"
                    disabled
                    aria-disabled="true"
                    title="This event has already started."
                    className="mt-4 min-h-11 cursor-not-allowed bg-line px-4 py-2 text-sm font-semibold text-ink"
                  >
                    Book tickets
                  </button>
                )}
              </>
            )}
            </div>
          </aside>
        </div>
      </article>

      <ConfirmModal
        open={pendingCount !== null && bookable}
        title="Confirm booking"
        confirmLabel="Book tickets"
        confirmDisabled={bookTicket.isPending || !bookable}
        onConfirm={confirmBooking}
        onCancel={() => setPendingCount(null)}
      >
        <p className="[overflow-wrap:anywhere]">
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
