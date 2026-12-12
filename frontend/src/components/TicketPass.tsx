import { useRef, useState } from 'react'
import { CalendarDays, Check, Copy, MapPin, Printer, Ticket, UserRound } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import type { Booking } from '../api/events'
import { formatEventDate } from '../utils/format'
import { formatTicketCode } from '../utils/ticketCode'
import './TicketPass.css'

export default function TicketPass({ booking }: { booking: Booking }) {
  const [copyMessage, setCopyMessage] = useState('')
  const pass = useRef<HTMLElement>(null)
  const code = formatTicketCode(booking.id)

  function printTicket() {
    const ticket = pass.current
    if (!ticket) return
    ticket.setAttribute('data-print-ticket', '')
    window.addEventListener('afterprint', () => ticket.removeAttribute('data-print-ticket'), { once: true })
    window.print()
  }

  async function copyCode() {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable')
      await navigator.clipboard.writeText(code)
      setCopyMessage('Ticket code copied.')
    } catch {
      setCopyMessage('Could not copy. Select the ticket code to copy it.')
    }
  }

  return (
    <section ref={pass} className="ticket-pass" aria-label={`Ticket pass for ${booking.event.name}`}>
      <div className="ticket-pass__details">
        <h2 className="ticket-pass__title font-display text-xl font-bold leading-snug text-ink">{booking.event.name}</h2>
        <p className="ticket-pass__meta mt-3 text-sm font-medium text-muted">
          <MapPin aria-hidden="true" className="ticket-pass__meta-icon" />
          <span>{booking.event.venue}</span>
        </p>
        <p className="ticket-pass__meta mt-2 text-sm text-muted">
          <CalendarDays aria-hidden="true" className="ticket-pass__meta-icon" />
          <span>{formatEventDate(booking.event.date_time)}</span>
        </p>
        <p className="ticket-pass__meta mt-3 text-sm font-semibold text-ink">
          <Ticket aria-hidden="true" className="ticket-pass__meta-icon" />
          <span>{booking.tickets} {booking.tickets === 1 ? 'ticket' : 'tickets'} in this booking</span>
        </p>
        {booking.attendee_name && (
          <p className="ticket-pass__meta mt-2 text-sm text-muted">
            <UserRound aria-hidden="true" className="ticket-pass__meta-icon" />
            <span>Lead guest: {booking.attendee_name}</span>
          </p>
        )}
        <div className="ticket-pass__code-row">
          <code className="ticket-pass__code">{code}</code>
        </div>
        <div className="mt-3 flex flex-wrap gap-2 max-sm:[&>button]:grow print:hidden">
          <button type="button" className="ticket-pass__copy tb-secondary min-h-11 px-3 py-2 text-sm" onClick={copyCode}>
            {copyMessage === 'Ticket code copied.' ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
            <span>{copyMessage === 'Ticket code copied.' ? 'Copied' : 'Copy code'}</span>
          </button>
          <button type="button" className="ticket-pass__copy tb-secondary px-3" onClick={printTicket}>
            <Printer aria-hidden="true" />
            Print ticket
          </button>
        </div>
        <p className="mt-1 text-xs text-muted empty:mt-0 print:hidden" role="status">{copyMessage}</p>
      </div>
      <div className="ticket-pass__qr-zone">
        <QRCodeSVG
          value={code}
          size={188}
          level="M"
          marginSize={4}
          role="img"
          aria-label={`Ticket for ${booking.event.name}`}
          className="ticket-pass__qr"
        />
        <p className="mt-3 text-center text-xs font-medium text-muted">Show this code at the entrance</p>
      </div>
    </section>
  )
}
