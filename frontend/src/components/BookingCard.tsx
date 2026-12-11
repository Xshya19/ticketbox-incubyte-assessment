import type { Booking } from '../api/events'
import { eventHasStarted, useEventStarted } from '../hooks/useEventStarted'
import {
  eventDay,
  eventMonth,
  formatEventDate,
  formatINR,
} from '../utils/format'

interface BookingCardProps {
  booking: Booking
  onCancel: (booking: Booking) => void
}

/**
 * One booking row: event, date, tickets, total, status badge.
 * The Cancel button only appears when the booking can still be cancelled.
 */
export default function BookingCard({ booking, onCancel }: BookingCardProps) {
  const cancelled = booking.status === 'cancelled'
  const cancellable = booking.can_cancel && booking.status === 'confirmed'
  const started = useEventStarted(
    cancellable ? booking.event.date_time : undefined,
  )
  return (
    <article className="flex border-2 border-ink bg-card">
      <div className="flex w-[68px] shrink-0 flex-col items-center justify-center border-r-2 border-dashed border-ink bg-paper px-2 text-center text-primary sm:w-[84px]">
        <span className="font-display text-3xl font-extrabold leading-none tracking-tight sm:text-4xl">
          {eventDay(booking.event.date_time)}
        </span>
        <span className="mt-1 font-display text-xs font-bold tracking-wide text-muted sm:text-sm">
          {eventMonth(booking.event.date_time)}
        </span>
      </div>
      <div className="min-w-0 flex-1 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold tracking-tight [overflow-wrap:anywhere]">
              {booking.event.name}
            </h2>
            <p className="mt-1 text-sm text-muted [overflow-wrap:anywhere]">
              {booking.event.venue}
            </p>
            <p className="mt-1 text-sm text-muted">
              {formatEventDate(booking.event.date_time)}
            </p>
          </div>
          {cancelled ? (
            <span className="inline-block shrink-0 -rotate-4 border-2 border-muted px-2.5 py-0.5 font-display text-xs font-extrabold text-muted">
              Cancelled
            </span>
          ) : (
            <span className="shrink-0 px-0 py-1 text-xs font-bold text-teal">
              Confirmed
            </span>
          )}
        </div>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-3 border-t border-line pt-3">
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 tabular-nums">
            <p className="text-sm text-muted">
              {booking.tickets} {booking.tickets === 1 ? 'ticket' : 'tickets'}
            </p>
            <p className="text-base font-semibold text-ink">
              {formatINR(booking.total_price)}
            </p>
          </div>
          {cancellable && !started && (
            <button
              type="button"
              onClick={() => {
                if (!eventHasStarted(booking.event.date_time)) onCancel(booking)
              }}
              className="min-h-11 border border-danger/40 bg-transparent px-4 py-2 text-sm font-semibold text-danger hover:bg-danger/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              Cancel
            </button>
          )}
        </div>
      </div>
    </article>
  )
}
