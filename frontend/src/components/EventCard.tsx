import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import type { EventItem } from '../api/events'
import { useEventStarted } from '../hooks/useEventStarted'
import {
  CATEGORY_BLOCK,
  eventDay,
  eventMonth,
  formatEventDate,
  formatEventTime,
  formatPrice,
} from '../utils/format'

interface EventCardProps {
  event: EventItem
}

/**
 * One ruled Playbill listing entry (not a card): an oversized date
 * index, the event name set as poster type, and a footer row carrying
 * price, seats and the booking action. Red is spent only on the CTA,
 * the sold-out stamp, and the ≤10-seats warning.
 */
export default function EventCard({ event }: EventCardProps) {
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
  const priceLabel = formatPrice(event.ticket_price)

  // The stamp animates only when seats hit zero while the page is open
  // (cold loads render it at rest — no grid-wide stampede). Tracked per
  // event id so a reused component can never replay a cold stamp.
  const [stampAnimating, setStampAnimating] = useState(false)
  const prevSoldOutRef = useRef<{ id: string; soldOut: boolean }>({
    id: event.id,
    soldOut,
  })
  useEffect(() => {
    const prev = prevSoldOutRef.current
    const becameSoldOut = prev.id === event.id && soldOut && !prev.soldOut
    prevSoldOutRef.current = { id: event.id, soldOut }
    if (!becameSoldOut) return
    setStampAnimating(true)
    const timer = window.setTimeout(() => setStampAnimating(false), 300)
    return () => window.clearTimeout(timer)
  }, [event.id, soldOut])

  const ctaClass =
    'inline-flex min-h-11 items-center px-4 py-2 text-sm font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:bg-line disabled:text-ink'

  return (
    <article
      aria-label={event.name}
      className="group flex gap-4 border-b border-control-edge/40 py-5 first:pt-0 last:border-b-0 sm:gap-6"
    >
      {/* Date index */}
      <div className="w-[68px] shrink-0 sm:w-[84px]">
        <span className="block font-display text-[34px] font-extrabold leading-none tracking-[-0.02em] text-ink tabular-nums">
          {eventDay(event.date_time)}
        </span>
        <span className="mt-1 block text-sm font-semibold text-ink">
          {eventMonth(event.date_time)}
        </span>
        <span className="mt-0.5 block text-xs text-muted tabular-nums">
          {formatEventTime(event.date_time)}
        </span>
      </div>

      {/* Listing */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-[12px] font-semibold text-ink">
            <span
              aria-hidden="true"
              className={`inline-block h-2.5 w-2.5 shrink-0 ${CATEGORY_BLOCK[event.category] ?? 'bg-control-edge'}`}
            />
            <span className="capitalize">{event.category}</span>
          </p>
          <p translate="no" className="font-mono text-[11px] text-muted">
            {event.code}
          </p>
        </div>
        <h4 className="mt-1.5 font-display text-[21px] font-bold leading-snug tracking-[-0.015em] text-ink [overflow-wrap:anywhere] group-focus-within:underline group-focus-within:decoration-primary group-focus-within:decoration-2 group-focus-within:underline-offset-4">
          {event.name}
        </h4>
        <p className="mt-1 text-sm text-muted [overflow-wrap:anywhere]">
          {event.venue}
        </p>
        <p className="mt-0.5 text-sm text-muted tabular-nums">
          {formatEventDate(event.date_time)}
        </p>

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="font-display text-lg font-extrabold tracking-[-0.01em] text-ink tabular-nums">
            {priceLabel}
          </span>
          {soldOut ? (
            <>
              <span className="text-sm text-muted tabular-nums">
                No seats left
              </span>
              {!started && (
                <span
                  className={`inline-block -rotate-4 border-2 border-primary px-2.5 py-1 font-display text-xs font-extrabold text-danger ${
                    stampAnimating ? 'stamp-in' : ''
                  }`}
                >
                  Sold out
                </span>
              )}
            </>
          ) : lowSeats ? (
            <span className="text-sm font-semibold text-amber tabular-nums">
              Only {event.seats_available} seats left
            </span>
          ) : (
            <span className="text-sm text-muted tabular-nums">
              {event.seats_available} seats left
            </span>
          )}
          <span className="flex-1" />
          {disabled && soldOut && !started ? (
            // The stamp already states sold-out once; a second disabled
            // "Sold out" button would just duplicate it (and its title
            // tooltip is unreachable by keyboard/touch anyway).
            null
          ) : disabled ? (
            <button
              type="button"
              disabled
              title={reason}
              className={`${ctaClass} bg-primary text-white`}
            >
              {label}
            </button>
          ) : (
            <Link
              to={`/events/${event.id}`}
              aria-label={`Book tickets for ${event.name}`}
              className={`${ctaClass} bg-primary text-white hover:bg-primary-hover motion-safe:transition-transform motion-safe:duration-100 motion-safe:active:scale-[0.96]`}
            >
              {label}
            </Link>
          )}
        </div>
      </div>
    </article>
  )
}
