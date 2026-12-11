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
    <article className="flex overflow-hidden rounded-2xl border border-line bg-card shadow-sm">
      <div className="flex w-[68px] shrink-0 flex-col items-center justify-center border-r border-dashed border-line bg-paper px-2 text-center text-primary sm:w-[84px]">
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
            <h2 className="font-display text-lg font-bold tracking-tight">
              {booking.event.name}
            </h2>
            <p className="mt-1 text-sm text-muted">{booking.event.venue}</p>
            <p className="mt-1 text-sm text-muted">
              {formatEventDate(booking.event.date_time)}
            </p>
          </div>
          <span
            className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${
              cancelled
                ? 'bg-paper text-muted'
                : 'bg-teal/10 text-teal'
            }`}
          >
            {cancelled ? 'Cancelled' : 'Confirmed'}
          </span>
        </div>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-3 border-t border-line pt-3">
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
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
              className="min-h-11 rounded-lg border border-danger/40 bg-card px-4 py-2 text-sm font-semibold text-danger hover:bg-danger/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              Cancel
            </button>
          )}
        </div>
      </div>
    </article>
  )
}
