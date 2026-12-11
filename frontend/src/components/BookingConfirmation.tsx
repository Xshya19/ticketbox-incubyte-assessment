/**
 * Booking confirmation: the one orchestrated motion (§6.3). An SVG
 * circle and check draw in once on mount. `prefers-reduced-motion`
 * shows the finished check with no animation (see index.css).
 */
export default function BookingConfirmation({ message }: { message: string }) {
  return (
    <div
      data-testid="booking-confirmation"
      role="status"
      className="mb-6 flex items-center gap-4 border-2 border-ink bg-card p-5 text-ink"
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
      <p className="min-w-0 flex-1 font-display text-lg font-bold [overflow-wrap:anywhere]">{message}</p>
      <span className="inline-block -rotate-4 border-2 border-success px-3 py-1 font-display text-sm font-extrabold text-success">
        Booked
      </span>
    </div>
  )
}
