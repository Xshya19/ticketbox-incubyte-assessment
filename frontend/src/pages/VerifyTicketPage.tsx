import { useRef, useState, type FormEvent } from 'react'
import { useMutation } from '@tanstack/react-query'
import { ArrowLeft, CircleCheck, CircleX, ScanLine } from 'lucide-react'
import { Link } from 'react-router-dom'
import { verifyBooking } from '../api/bookings'
import { getApiErrorMessage } from '../api/events'
import { formatEventDate } from '../utils/format'
import { useEventStarted } from '../hooks/useEventStarted'

export default function VerifyTicketPage() {
  const input = useRef<HTMLInputElement>(null)
  const [code, setCode] = useState('')
  const [missingCode, setMissingCode] = useState(false)
  const verification = useMutation({ mutationFn: verifyBooking })
  const booking = verification.data
  const eventStarted = useEventStarted(booking?.event.date_time)
  const confirmed = booking?.status === 'confirmed' && !eventStarted
  const error = missingCode
    ? 'Enter a ticket code.'
    : verification.isError
      ? getApiErrorMessage(verification.error)
      : null

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (verification.isPending) return
    const ticketCode = code.trim()
    if (!ticketCode) {
      setMissingCode(true)
      input.current?.focus()
      return
    }
    verification.mutate(ticketCode)
  }

  const clear = () => {
    setCode('')
    verification.reset()
    input.current?.focus()
  }

  return (
    <main className="tb-page max-w-[52rem] pt-2 sm:pt-3">
      <Link to="/admin" className="mb-3 inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-semibold text-muted hover:text-primary focus-visible:outline-2 focus-visible:outline-focus">
        <ArrowLeft size={16} aria-hidden="true" />
        Back to admin
      </Link>
      <section aria-labelledby="verify-heading" className="tb-surface px-5 py-6 sm:px-8 sm:py-8">
        <h1 id="verify-heading" className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
          Verify a ticket
        </h1>
        <form onSubmit={submit} noValidate className="mt-6">
          <label htmlFor="ticket-code" className="block text-sm font-semibold">
            Ticket code
          </label>
          <p id="ticket-code-hint" className="mt-1 text-sm text-muted">
            Paste the code from a TicketBox pass or scan it with a connected QR reader.
          </p>
          <div className="mt-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
            <input
              ref={input}
              id="ticket-code"
              className="tb-field min-w-0 font-mono text-sm"
              value={code}
              onChange={(event) => {
                setCode(event.target.value)
                setMissingCode(false)
                verification.reset()
              }}
              required
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              readOnly={verification.isPending}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? 'ticket-code-hint ticket-code-error' : 'ticket-code-hint'}
            />
            <button type="submit" disabled={verification.isPending} className="tb-primary">
              <ScanLine size={16} aria-hidden="true" />
              Check ticket
            </button>
          </div>
          {error && (
            <p id="ticket-code-error" role="alert" className="mt-2 text-sm font-semibold text-danger">
              {error}
            </p>
          )}
        </form>

        <div role="status" className="mt-5 empty:mt-0">
          {verification.isPending && <p className="text-sm text-muted">Checking ticket…</p>}
          {booking && (
            <h2
              className={`flex items-center gap-2 rounded-lg px-3 py-2 font-display text-base font-bold ${
                confirmed ? 'bg-emerald-50 text-success' : 'bg-rose-50 text-danger'
              }`}
            >
              {confirmed ? <CircleCheck size={18} aria-hidden="true" /> : <CircleX size={18} aria-hidden="true" />}
              {booking?.status === 'cancelled' ? 'Booking cancelled' : eventStarted ? 'Event started' : 'Booking confirmed'}
            </h2>
          )}
        </div>
        {booking && (
          <div className="mt-4">
            <dl className="grid gap-x-5 gap-y-4 border-b border-line pb-4 text-sm sm:grid-cols-2">
              <div className="min-w-0">
                <dt className="text-muted">Event</dt>
                <dd className="mt-1 font-semibold [overflow-wrap:anywhere]">{booking.event.name}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-muted">When and where</dt>
                <dd className="mt-1 font-semibold [overflow-wrap:anywhere]">
                  {formatEventDate(booking.event.date_time)}
                  <br />
                  {booking.event.venue}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-muted">Lead guest</dt>
                <dd className="mt-1 font-semibold [overflow-wrap:anywhere]">
                  {booking.attendee_name || 'No name on file'}
                </dd>
              </div>
              <div>
                <dt className="text-muted">Tickets</dt>
                <dd className="mt-1 font-semibold tabular-nums">{booking.tickets}</dd>
              </div>
            </dl>
            <button type="button" onClick={clear} className="tb-secondary mt-4">
              Check another ticket
            </button>
          </div>
        )}
      </section>
    </main>
  )
}
