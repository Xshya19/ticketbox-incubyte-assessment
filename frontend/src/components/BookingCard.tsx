import type { Booking } from '../api/events'
import { formatEventDate, formatINR } from '../utils/format'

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
  return (
    <article className="rounded-xl border border-line bg-card p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-lg font-bold tracking-tight">
            {booking.event.name}
          </h2>
          <p className="mt-0.5 text-sm text-muted">{booking.event.venue}</p>
          <p className="mt-0.5 text-sm text-muted">
            {formatEventDate(booking.event.date_time)}
          </p>
        </div>
        <span
          className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
            cancelled
              ? 'border-line text-muted'
              : 'border-teal/40 bg-teal/10 text-teal'
          }`}
        >
          {cancelled ? 'Cancelled' : 'Confirmed'}
        </span>
      </div>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-3 border-t border-line pt-3">
        <div>
          <p className="text-sm text-muted">
            {booking.tickets} {booking.tickets === 1 ? 'ticket' : 'tickets'}
          </p>
          <p className="mt-0.5 text-sm font-semibold text-ink">
            {formatINR(booking.total_price)}
          </p>
        </div>
        {booking.can_cancel && (
          <button
            type="button"
            onClick={() => onCancel(booking)}
            className="rounded-lg border border-danger/40 bg-card px-3 py-1.5 text-sm font-medium text-danger hover:bg-danger/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            Cancel
          </button>
        )}
      </div>
    </article>
  )
}
