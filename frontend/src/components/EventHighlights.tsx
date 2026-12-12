import { useState } from 'react'
import { ArrowLeft, ArrowRight, CalendarDays, MapPin } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { EventItem } from '../api/events'
import { eventHasStarted, useEventStarted } from '../hooks/useEventStarted'
import { formatEventDate, formatPrice } from '../utils/format'
import { eventArtwork } from '../utils/eventArtwork'

// Only highlight events with suitable category artwork. All events remain
// in the chronological programme, including unavailable performances.
export default function EventHighlights({ events }: { events: EventItem[] }) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const categories = new Set<string>()
  const highlights = events.filter((event) => {
    if (categories.has(event.category)) return false
    if (!event.is_bookable || event.is_sold_out || event.seats_available < 1 ||
        event.has_started || eventHasStarted(event.date_time)) return false
    categories.add(event.category)
    return true
  })
  // Re-evaluate the first expiring highlight even with a warm query cache.
  useEventStarted(highlights[0]?.date_time)
  if (events.length < 2 || highlights.length === 0) return null

  const index = Math.max(0, highlights.findIndex((event) => event.id === selectedId))
  const event = highlights[index]
  const [headline, ...subtitle] = event.name.split(': ')
  const advance = (delta: number) => {
    const next = (index + delta + highlights.length) % highlights.length
    setSelectedId(highlights[next].id)
  }

  return (
    <section
      aria-label="Event highlights"
      aria-roledescription={highlights.length > 1 ? 'carousel' : undefined}
      className="tb-spotlight"
    >
      <img
        key={event.category}
        src={eventArtwork(event.category)}
        alt=""
        width="1200"
        height="800"
        fetchPriority="high"
        className="tb-spotlight-art"
      />
      <div aria-live="polite" aria-atomic="true" className="tb-spotlight-body">
        <div className="flex items-center gap-2 text-sm font-semibold text-stage-warning">
          <CalendarDays aria-hidden="true" size={16} className="shrink-0" />
          <time dateTime={event.date_time}>{formatEventDate(event.date_time)}</time>
        </div>
        <h2 className="tb-spotlight-name">
          {headline}{subtitle.length > 0 && <>: <br className="hidden lg:inline" />{subtitle.join(': ')}</>}
        </h2>
        <p className="mt-3 flex min-w-0 items-start gap-2 text-sm font-medium sm:text-base">
          <MapPin aria-hidden="true" size={16} className="mt-0.5 shrink-0" />
          <span className="line-clamp-2 [overflow-wrap:anywhere]">{event.venue}</span>
        </p>
        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <Link
            to={`/events/${event.id}`}
            aria-label={`View event, ${event.name}`}
            className="tb-secondary border-transparent focus-visible:outline-white"
          >
            View event <ArrowRight size={16} aria-hidden="true" />
          </Link>
          <span className="font-semibold tabular-nums">{formatPrice(event.ticket_price)}</span>
        </div>
      </div>
      {highlights.length > 1 && (
        <div className="tb-spotlight-controls">
          <span aria-hidden="true" className="mr-1 text-sm font-semibold tabular-nums">
            {index + 1} / {highlights.length}
          </span>
          <button type="button" aria-label="Previous highlight" onClick={() => advance(-1)}>
            <ArrowLeft size={19} aria-hidden="true" />
          </button>
          <button type="button" aria-label="Next highlight" onClick={() => advance(1)}>
            <ArrowRight size={19} aria-hidden="true" />
          </button>
        </div>
      )}
    </section>
  )
}
