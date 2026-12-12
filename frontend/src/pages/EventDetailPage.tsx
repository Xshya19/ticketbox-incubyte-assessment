import { useContext, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, CalendarDays, MapPin } from 'lucide-react'
import { getEvent, getApiErrorMessage, type Booking } from '../api/events'
import { useBookTicket } from '../hooks/useBookTicket'
import { eventHasStarted, useEventStarted } from '../hooks/useEventStarted'
import { useToast } from '../hooks/useToast'
import { AuthContext } from '../auth/context'
import ConfirmModal from '../components/ConfirmModal'
import BookingConfirmation from '../components/BookingConfirmation'
import EventCategoryIcon from '../components/EventCategoryIcon'
import TicketPicker from '../components/TicketPicker'
import Skeleton from '../components/Skeleton'
import { formatEventDate, formatINR, formatPrice } from '../utils/format'
import { eventArtwork } from '../utils/eventArtwork'

const ATTENDEE_CONTROL_CHARACTERS = /[\p{Cc}\p{Cs}\p{Zl}\p{Zp}]/u

export default function EventDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { state } = useLocation()
  const search = typeof state?.search === 'string' && state.search.startsWith('?') ? state.search : ''
  const { showToast } = useToast()
  const auth = useContext(AuthContext)
  const [pendingCount, setPendingCount] = useState<number | null>(null)
  const attendeeField = useRef<HTMLInputElement>(null)
  const [attendeeDraft, setAttendeeDraft] = useState<string | null>(null)
  const attendeeName = attendeeDraft ?? auth?.user?.full_name ?? ''
  const [attendeeError, setAttendeeError] = useState('')
  const [confirmation, setConfirmation] = useState<{
    id: string
    message: string
    booking: Booking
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
    if (!bookable || (pendingCount !== null && event && pendingCount > event.seats_available)) {
      setPendingCount(null)
    }
  }, [bookable, event, pendingCount])

  if (isLoading) {
    return (
      <main className="tb-page">
        <Skeleton variant="panel" label="Loading event" />
      </main>
    )
  }

  if (!event || (isError && !confirmation)) {
    return (
      <main className="tb-page">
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
          className="tb-primary mt-4"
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
    if (pendingCount === null || !bookable || pendingCount > event.seats_available || eventHasStarted(event.date_time)) {
      return
    }
    // Guard against double activation (double-click / double Enter)
    // while the booking request is in flight — a second mutation would
    // create a second booking and decrement seats twice.
    if (bookTicket.isPending) return
    const name = attendeeName.trim()
    if (!name) {
      setAttendeeError('Enter the lead attendee’s full name.')
      attendeeField.current?.focus()
      return
    }
    if (ATTENDEE_CONTROL_CHARACTERS.test(attendeeName)) {
      setAttendeeError('Enter the name on one line.')
      attendeeField.current?.focus()
      return
    }
    setAttendeeError('')
    const count = pendingCount
    bookTicket.mutate(
      { eventId: event.id, tickets: count, eventName: event.name, attendeeName: name },
      {
        onSuccess: (booking) => {
          setPendingCount(null)
          setAttendeeDraft(null)
          setConfirmation({
            id: booking.id,
            message: `Booked ${count} ${
              count === 1 ? 'ticket' : 'tickets'
            } for ${event.name}`,
            booking,
          })
        },
        onError: (err) => {
          showToast(getApiErrorMessage(err), 'error')
        },
      },
    )
  }

  return (
    <main className="tb-page pt-2 sm:pt-3">
      <Link
        to={{ pathname: '/', search }}
        className="mb-3 inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-semibold text-muted hover:text-primary focus-visible:outline-2 focus-visible:outline-focus"
      >
        <ArrowLeft size={17} aria-hidden="true" />
        {search ? 'Back to results' : 'All events'}
      </Link>
      {confirmation && (
        <div className="mx-auto max-w-[52rem]">
          <BookingConfirmation
            key={confirmation.id}
            message={confirmation.message}
            booking={confirmation.booking}
          />
          <div className="flex flex-wrap gap-2">
            <Link to="/bookings" className="tb-primary">Manage booking</Link>
            {bookable && (
              <button
                type="button"
                className="tb-secondary"
                onClick={() => {
                  setConfirmation(null)
                  window.requestAnimationFrame(() => document.getElementById('ticket-count')?.focus())
                }}
              >
                Book more tickets
              </button>
            )}
          </div>
        </div>
      )}
      <article hidden={Boolean(confirmation)} className="tb-surface overflow-hidden shadow-event-panel">
        <div className="grid lg:grid-cols-[minmax(0,1fr)_22.5rem]">
          <section aria-label="Event details" className="min-w-0">
            <div className="tb-event-poster">
              <img src={eventArtwork(event.category)} alt="" width={1200} height={800} fetchPriority="high" />
              <p className="inline-flex w-fit items-center gap-2 rounded-full bg-card px-3 py-1 text-xs font-semibold capitalize text-ink">
                <EventCategoryIcon category={event.category} />
                {event.category}
              </p>
              <h1 className="mt-3 max-w-[22ch] text-balance font-display text-[1.85rem] font-extrabold leading-[1.04] tracking-tight [overflow-wrap:anywhere] sm:text-5xl">
                {event.name}
              </h1>
            </div>
            <div className="px-5 py-4 sm:px-8 sm:py-6">
              <p className="flex items-start gap-2.5 text-sm font-semibold leading-snug sm:text-lg">
                <MapPin size={17} strokeWidth={1.75} className="mt-0.5 shrink-0 text-muted" aria-hidden="true" />
                <span className="min-w-0 [overflow-wrap:anywhere]">{event.venue}</span>
              </p>
              <p className="mt-2 flex items-start gap-2.5 text-sm text-muted sm:text-base">
                <CalendarDays size={17} strokeWidth={1.75} className="mt-0.5 shrink-0" aria-hidden="true" />
                <time dateTime={event.date_time}>{formatEventDate(event.date_time)}</time>
              </p>
              <dl className="mt-4 grid grid-cols-[1fr_0.85fr_1.35fr] gap-3 border-t border-line pt-3 text-sm [overflow-wrap:anywhere] sm:mt-6 sm:pt-5">
                <div>
                  <dt className="text-xs font-medium text-muted">Ticket price</dt>
                  <dd className="mt-1 font-bold tabular-nums">{formatPrice(event.ticket_price)}</dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-muted">Total seats</dt>
                  <dd className="mt-1 font-bold tabular-nums">{event.total_seats}</dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-muted">Event code</dt>
                  <dd translate="no" className="mt-1 font-bold">{event.code}</dd>
                </div>
              </dl>
            </div>
          </section>

          <aside aria-label="Booking panel" className="flex min-w-0 flex-col justify-center bg-stage p-5 text-stage-copy sm:p-7 lg:p-8">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1.5 lg:flex-col">
              <h2 className="font-display text-2xl font-bold text-white">Book tickets</h2>
              {bookable && (
                <span className={`text-sm font-medium tabular-nums ${lowSeats ? 'rounded-md bg-amber-50 px-2 py-1 text-amber' : 'text-stage-copy'}`}>
                  {lowSeats && 'Only '}{event.seats_available} {event.seats_available === 1 ? 'seat' : 'seats'} left
                </span>
              )}
            </div>
            {bookable ? (
              <div className="mt-4 lg:mt-6">
                <TicketPicker
                  event={event}
                  onConfirm={(count) => {
                    if (!eventHasStarted(event.date_time)) {
                      setAttendeeError('')
                      setPendingCount(count)
                    }
                  }}
                />
              </div>
            ) : (
              <div className="mt-4">
                <p role="status" className="text-sm leading-relaxed">
                  {started
                    ? 'This event has already started.'
                    : soldOut
                      ? 'This event is sold out.'
                      : 'Tickets cannot be booked for this event.'}
                </p>
                {started && <span className="sr-only">Event started</span>}
                {soldOut && !started && (
                  <span className="mt-3 inline-flex rounded-lg border border-primary bg-rose-50 px-3 py-1 text-sm font-semibold text-danger">
                    Sold out
                  </span>
                )}
                <button type="button" disabled className="tb-secondary mt-4 w-full">
                  Book tickets
                </button>
              </div>
            )}
          </aside>
        </div>
      </article>

      <ConfirmModal
        open={pendingCount !== null && bookable}
        title="Confirm booking"
        description={pendingCount === 1 ? 'Check the details and name on your ticket.' : 'Your group will share one pass under the lead attendee’s name.'}
        confirmLabel="Book tickets"
        confirmDisabled={bookTicket.isPending || !bookable}
        onConfirm={confirmBooking}
        onCancel={() => setPendingCount(null)}
      >
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 rounded-xl bg-panel px-3 py-3 text-sm sm:px-4">
          <dt>Event</dt>
          <dd className="font-medium text-ink [overflow-wrap:anywhere]">{event.name}</dd>
          <dt>Venue</dt>
          <dd className="font-medium text-ink [overflow-wrap:anywhere]">{event.venue}</dd>
          <dt>Date and time</dt>
          <dd className="font-medium text-ink">{formatEventDate(event.date_time)}</dd>
          <dt>Tickets</dt>
          <dd className="font-medium text-ink tabular-nums">{pendingCount}</dd>
          <dt className="border-t border-line pt-2 font-semibold text-ink">Total</dt>
          <dd className="border-t border-line pt-2 font-semibold text-ink tabular-nums">{total}</dd>
        </dl>
        <div className="mt-4">
          <label htmlFor="attendee-name" className="block font-semibold text-ink">
            Lead attendee full name
          </label>
          <input
            ref={attendeeField}
            id="attendee-name"
            name="attendee_name"
            type="text"
            autoComplete="name"
            maxLength={150}
            spellCheck={false}
            required
            readOnly={bookTicket.isPending}
            value={attendeeName}
            onChange={(event) => {
              setAttendeeDraft(event.target.value)
              setAttendeeError('')
            }}
            aria-invalid={Boolean(attendeeError)}
            aria-describedby={attendeeError ? 'attendee-name-error' : undefined}
            className="tb-field mt-1.5"
          />
          {attendeeError && (
            <p id="attendee-name-error" role="alert" className="mt-1 text-sm font-medium text-danger">
              {attendeeError}
            </p>
          )}
        </div>
      </ConfirmModal>
    </main>
  )
}
