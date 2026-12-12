import { useEffect, useRef } from 'react'
import type { Booking } from '../api/events'
import TicketPass from './TicketPass'

/**
 * Booking confirmation: the one orchestrated motion (§6.3). An SVG
 * circle and check draw in once on mount. `prefers-reduced-motion`
 * shows the finished check with no animation (see index.css).
 */
export default function BookingConfirmation({ message, booking }: { message: string; booking: Booking }) {
  const headingRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    const heading = headingRef.current
    if (!heading) return
    heading.focus({ preventScroll: true })
    heading.scrollIntoView?.({ block: 'start' })
  }, [])

  return (
    <div className="mb-6">
      <div
        data-testid="booking-confirmation"
        role="status"
        className="booking-confirmation flex items-center gap-4 rounded-2xl border border-emerald-900/15 bg-emerald-50 p-5 text-emerald-950"
      >
        <svg
          className="h-13 w-13 shrink-0"
          viewBox="0 0 52 52"
          aria-hidden="true"
        >
          <circle
            className="booking-check-circle"
            cx="26"
            cy="26"
            r="24"
            fill="none"
          />
          <path
            className="booking-check-mark"
            fill="none"
            d="M14 27l8 8 16-16"
          />
        </svg>
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="min-w-0 flex-1 font-display text-lg font-bold leading-snug [overflow-wrap:anywhere] focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
        >
          {message}
        </h1>
      </div>
      <div className="mt-4"><TicketPass booking={booking} /></div>
    </div>
  )
}
