import { ArrowRight, Clock3, MapPin } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import type { EventItem } from '../api/events'
import EventCategoryIcon from './EventCategoryIcon'
import { useEventStarted } from '../hooks/useEventStarted'
import {
  eventDay,
  eventMonth,
  formatEventDate,
  formatEventTime,
  formatPrice,
} from '../utils/format'

interface EventCardProps {
  event: EventItem
}

export default function EventCard({ event }: EventCardProps) {
  const { search } = useLocation()
  const soldOut = event.is_sold_out || event.seats_available <= 0
  const started = useEventStarted(event.date_time, event.has_started)
  const lowSeats = !soldOut && event.seats_available <= 10
  const bookable = !started && !soldOut && event.is_bookable
  const fullDate = formatEventDate(event.date_time)

  return (
    <article aria-label={event.name} className="tb-surface tb-ticket">
      <div aria-hidden="true" className="flex flex-col items-center gap-1 border-r border-dashed border-line bg-panel px-2 pt-5">
        <span className="font-display text-3xl font-extrabold leading-none text-stage tabular-nums sm:text-4xl">
          {eventDay(event.date_time)}
        </span>
        <span className="text-xs font-semibold text-muted">
          {eventMonth(event.date_time)}
        </span>
      </div>

      <div className="flex min-w-0 flex-col gap-2 px-3 py-4 sm:px-4 sm:py-5">
        <p className="flex items-center gap-2 text-xs font-semibold text-muted">
          <EventCategoryIcon category={event.category} className="shrink-0" />
          <span className="capitalize">{event.category}</span>
        </p>
        <h4 className="text-pretty font-display text-lg font-bold leading-tight tracking-tight text-ink [overflow-wrap:anywhere] sm:text-[1.3125rem]">
          {event.name}
        </h4>
        <div className="space-y-1 text-sm text-muted">
          <p className="flex min-w-0 items-start gap-2">
            <MapPin className="mt-0.5 shrink-0" size={15} strokeWidth={1.75} aria-hidden="true" focusable="false" />
            <span className="[overflow-wrap:anywhere]">{event.venue}</span>
          </p>
          <p className="flex min-w-0 items-start gap-2">
            <Clock3 className="mt-0.5 shrink-0" size={15} strokeWidth={1.75} aria-hidden="true" />
            <time dateTime={event.date_time}>
              <span className="sr-only">{fullDate}</span>
              <span aria-hidden="true">{formatEventTime(event.date_time)}</span>
            </time>
          </p>
        </div>

        <div className="mt-auto flex flex-wrap items-end justify-between gap-3 border-t border-line pt-3">
          <div className="min-w-0">
            <p className="font-display text-lg font-extrabold leading-tight text-ink tabular-nums [overflow-wrap:anywhere]">
              {formatPrice(event.ticket_price)}
            </p>
            <p className={`mt-0.5 text-xs font-medium tabular-nums ${lowSeats && !started ? 'text-amber' : 'text-muted'}`}>
              {soldOut
                ? 'No seats left'
                : event.seats_available === 1
                  ? 'Only 1 seat left'
                  : lowSeats && !started
                  ? `Only ${event.seats_available} seats left`
                  : `${event.seats_available} seats left`}
            </p>
          </div>
          {bookable ? (
            <Link
              to={`/events/${event.id}`}
              state={{ search }}
              aria-label={`Book tickets for ${event.name}`}
              className="tb-primary whitespace-nowrap px-3 text-[0.8125rem] sm:px-4 sm:text-sm"
            >
              Book tickets
              <ArrowRight size={15} aria-hidden="true" focusable="false" />
            </Link>
          ) : soldOut && !started ? (
            <span className="rounded-full bg-panel px-3 py-1.5 text-sm font-semibold text-danger">
              Sold out
            </span>
          ) : (
            <button type="button" disabled className="tb-secondary">
              {started ? 'Event started' : 'Booking unavailable'}
            </button>
          )}
        </div>
      </div>
    </article>
  )
}
