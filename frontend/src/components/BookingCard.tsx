import { useId, useState } from 'react'
import type { Booking } from '../api/events'
import { CalendarDays, MapPin, Ticket } from 'lucide-react'
import { eventHasStarted, useEventStarted } from '../hooks/useEventStarted'
import {
  eventDay,
  eventMonth,
  formatEventDate,
  formatINR,
} from '../utils/format'
import TicketPass from './TicketPass'

interface BookingCardProps {
  booking: Booking
  onCancel: (booking: Booking) => void
}

/**
 * One booking row: event, date, tickets, total, status badge.
 * The Cancel button only appears when the booking can still be cancelled.
 */
export default function BookingCard({ booking, onCancel }: BookingCardProps) {
  const passId = useId()
  const [ticketOpen, setTicketOpen] = useState(false)
  const cancelled = booking.status === 'cancelled'
  const confirmed = booking.status === 'confirmed'
  const cancellable = booking.can_cancel && confirmed
  const started = useEventStarted(confirmed ? booking.event.date_time : undefined)
  const expanded = confirmed && ticketOpen
  return (
    <article className="grid min-w-0 grid-cols-[56px_minmax(0,1fr)] overflow-hidden rounded-2xl border border-line bg-white max-[380px]:grid-cols-1 sm:grid-cols-[76px_minmax(0,1fr)]">
      <div aria-hidden="true" className="flex flex-col items-center justify-center bg-panel px-1 text-center text-ink max-[380px]:flex-row max-[380px]:justify-start max-[380px]:gap-2 max-[380px]:px-4 max-[380px]:py-2">
        <span className="font-display text-2xl font-extrabold leading-none tracking-tight text-ink sm:text-3xl">
          {eventDay(booking.event.date_time)}
        </span>
        <span className="mt-1 font-display text-[11px] font-bold text-muted sm:text-xs">
          {eventMonth(booking.event.date_time)}
        </span>
      </div>
      <div className="min-w-0 p-4 sm:p-5">
        <div className="flex min-w-0 flex-col items-start gap-3 sm:flex-row sm:justify-between">
          <div className="min-w-0">
            <h2 className="text-pretty font-display text-lg font-bold leading-snug tracking-tight [overflow-wrap:anywhere] sm:text-xl">
              {booking.event.name}
            </h2>
            {!expanded && <>
              <p className="mt-1 flex items-start gap-1.5 text-sm text-muted [overflow-wrap:anywhere]">
                <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0" strokeWidth={1.8} />
                {booking.event.venue}
              </p>
              <p className="mt-1 flex items-start gap-1.5 text-sm text-muted">
                <CalendarDays aria-hidden="true" className="mt-0.5 size-4 shrink-0" strokeWidth={1.8} />
                {formatEventDate(booking.event.date_time)}
              </p>
            </>}
          </div>
          {cancelled ? (
            <span className="inline-flex shrink-0 items-center rounded-full border border-control-edge/45 bg-panel px-3 py-1 text-xs font-semibold text-muted">
              Cancelled
            </span>
          ) : started ? (
            <span className="rounded-full bg-panel px-3 py-1 text-xs font-semibold text-muted">Event started</span>
          ) : (
            <span className="inline-flex shrink-0 items-center rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-900">
              Confirmed
            </span>
          )}
        </div>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-3 border-t border-line pt-3">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1 tabular-nums">
            {!expanded && <p className="flex items-center gap-1.5 text-sm text-muted">
              <Ticket aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.8} />
              {booking.tickets} {booking.tickets === 1 ? 'ticket' : 'tickets'}
            </p>}
            <p className="max-w-full [overflow-wrap:anywhere] font-display text-base font-bold text-ink">
              {formatINR(booking.total_price)} <span className="font-sans text-xs font-normal text-muted">total</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
          {confirmed && (
            <button
              type="button"
              aria-expanded={ticketOpen}
              aria-controls={passId}
              onClick={() => setTicketOpen((open) => !open)}
              className="tb-primary min-h-11 px-3 py-2 text-sm"
            >
              {ticketOpen ? 'Hide ticket' : 'Show ticket'}
            </button>
          )}
          {cancellable && !started && (
            <button
              type="button"
              onClick={() => {
                if (!eventHasStarted(booking.event.date_time)) onCancel(booking)
              }}
              className="tb-secondary min-h-11 border-transparent px-3 py-2 text-sm text-danger hover:bg-rose-50"
            >
              Cancel
            </button>
          )}
          </div>
        </div>
      </div>
      {confirmed && (
        <div id={passId} hidden={!ticketOpen} className="booking-pass col-span-full px-3 pb-3 sm:px-5 sm:pb-5">
          {ticketOpen && <TicketPass booking={booking} />}
        </div>
      )}
    </article>
  )
}
