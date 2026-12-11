import { useNavigate } from 'react-router-dom'
import type { EventItem } from '../api/events'
import { eventHasStarted, useEventStarted } from '../hooks/useEventStarted'
import { eventDay, eventMonth, formatEventDate, formatINR } from '../utils/format'

interface EventCardProps {
  event: EventItem
  onBook?: (event: EventItem) => void
}

/**
 * Ticket-stub event card: a 92px date block on the left, a dashed
 * perforation, and the event content on the right. On mobile the stub
 * stacks with the date as a row. A sold-out card shows the ribbon
 * stacked above the category badge so the two never overlap.
 */
export default function EventCard({ event, onBook }: EventCardProps) {
  const navigate = useNavigate()
  const soldOut = event.is_sold_out || event.seats_available <= 0
  const started = useEventStarted(event.date_time, event.has_started)
  const lowSeats = !soldOut && event.seats_available <= 10

  const { label, reason } = started
    ? { label: 'Event started', reason: 'This event has already started.' }
    : soldOut
      ? { label: 'Sold out', reason: 'No seats are left for this event.' }
      : event.is_bookable
        ? { label: 'Book tickets', reason: undefined }
        : { label: 'Booking unavailable', reason: 'Tickets cannot be booked for this event.' }
  const disabled = reason !== undefined

  const handleBook = () => {
    if (disabled || eventHasStarted(event.date_time)) return
    if (onBook) onBook(event)
    else navigate(`/events/${event.id}`)
  }

  return (
    <article
      aria-label={event.name}
      className="relative flex flex-col overflow-hidden rounded-xl border border-line bg-card text-ink shadow-sm sm:flex-row"
    >
      {/* Date stub */}
      <div className="flex shrink-0 flex-row items-baseline gap-2 border-b border-dashed border-line bg-paper px-5 py-4 text-primary sm:w-[92px] sm:flex-col sm:items-center sm:justify-center sm:gap-0 sm:border-b-0 sm:border-r sm:px-0">
        <span className="font-display text-4xl font-extrabold leading-none tracking-tight">
          {eventDay(event.date_time)}
        </span>
        <span className="font-display text-sm font-bold tracking-wide text-muted">
          {eventMonth(event.date_time)}
        </span>
      </div>
      {/* Content */}
      <div className="flex min-w-0 flex-1 flex-col gap-1 px-5 py-4">
        <div className="flex items-start justify-between gap-2">
          <h2 className="font-display text-xl font-bold leading-snug">
            {event.name}
          </h2>
          <span className="flex shrink-0 flex-col items-end gap-1">
            {soldOut && !started && (
              <span className="rounded-full bg-danger px-3 py-1 text-xs font-semibold text-white">
                Sold out
              </span>
            )}
            <span className="rounded-full border border-line bg-card px-2.5 py-1 text-xs font-medium capitalize text-muted">
              {event.category}
            </span>
          </span>
        </div>
        <p className="text-sm text-muted">{event.venue}</p>
        <p className="text-sm text-muted">{formatEventDate(event.date_time)}</p>
        <p className="mt-1 flex flex-wrap items-baseline gap-x-3 text-sm">
          <span className="font-semibold text-primary">
            {formatINR(event.ticket_price)}
          </span>
          {soldOut ? (
            <span className="font-medium text-muted">No seats left</span>
          ) : lowSeats ? (
            <span className="font-medium text-amber">
              Only {event.seats_available} left
            </span>
          ) : (
            <span className="font-medium text-teal">
              {event.seats_available} seats left
            </span>
          )}
        </p>
        <div className="mt-3">
          <button
            type="button"
            onClick={handleBook}
            disabled={disabled}
            aria-disabled={disabled}
            title={reason}
            className="min-h-11 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-50"
          >
            {label}
          </button>
        </div>
      </div>
    </article>
  )
}
