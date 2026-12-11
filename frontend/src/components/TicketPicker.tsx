import { useEffect, useState } from 'react'
import { Minus, Plus } from 'lucide-react'
import type { EventItem } from '../api/events'
import { formatINR } from '../utils/format'

interface TicketPickerProps {
  event: EventItem
  onConfirm: (count: number) => void
}

/**
 * Stepper ticket picker. Typing never rewrites the field mid-keystroke:
 * out-of-range input is flagged, and the value is clamped on blur, on
 * stepper use, or when Book is pressed — so the booked count is always
 * the count the user can see. The total is announced from a static
 * visually-hidden summary; the visible amount animates subtly.
 */
export default function TicketPicker({ event, onConfirm }: TicketPickerProps) {
  const max = event.seats_available
  const [count, setCount] = useState(1)
  const [inputValue, setInputValue] = useState('1')
  const [message, setMessage] = useState('')
  const [entered, setEntered] = useState(false)

  useEffect(() => {
    const timer = window.setTimeout(() => setEntered(true), 0)
    return () => window.clearTimeout(timer)
  }, [])

  const clamp = (value: number): number => {
    if (value > max) {
      setMessage(`Only ${max} seats left`)
      return max
    }
    setMessage('')
    return Math.max(1, value)
  }

  const parsedInput = (): number | null => {
    const parsed = Number.parseInt(inputValue, 10)
    return Number.isNaN(parsed) ? null : parsed
  }

  /** Clamp and commit whatever is in the field; returns the count to book. */
  const commitInput = (): number => {
    const parsed = parsedInput()
    if (parsed === null) {
      setInputValue(String(count))
      return count
    }
    const next = clamp(parsed)
    setCount(next)
    setInputValue(String(next))
    return next
  }

  const handleInput = (raw: string) => {
    setInputValue(raw)
    if (raw === '') {
      setMessage('')
      return
    }
    const parsed = Number.parseInt(raw, 10)
    if (Number.isNaN(parsed)) return
    if (parsed > max) {
      setMessage(`Only ${max} seats left`)
      return
    }
    if (parsed >= 1) {
      setCount(parsed)
      setMessage('')
    }
  }

  const handleStep = (amount: number) => {
    const base = parsedInput() ?? count
    const next = clamp(base + amount)
    setCount(next)
    setInputValue(String(next))
  }

  const stepButtonClass =
    'flex h-11 w-11 shrink-0 items-center justify-center border-2 border-ink bg-card text-xl font-semibold text-ink hover:bg-paper focus:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-50 motion-safe:transition-transform motion-safe:duration-100 motion-safe:active:scale-[0.96]'

  const isFree = Number(event.ticket_price) === 0
  const unit = isFree ? 'Free' : formatINR(event.ticket_price)
  const total = isFree ? 'Free' : formatINR(event.ticket_price, count)
  const summary = `${unit} × ${count} = ${total}`

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          aria-label="Decrease tickets"
          disabled={count <= 1}
          onClick={() => handleStep(-1)}
          className={stepButtonClass}
        >
          <Minus size={18} strokeWidth={2} aria-hidden="true" focusable="false" />
        </button>
        <label htmlFor="ticket-count" className="sr-only">
          Number of tickets
        </label>
        <input
          id="ticket-count"
          name="tickets"
          type="number"
          inputMode="numeric"
          aria-describedby={message ? 'ticket-count-message' : undefined}
          min={1}
          max={max}
          value={inputValue}
          onChange={(e) => handleInput(e.target.value)}
          onBlur={commitInput}
          className="min-h-11 w-20 min-w-14 flex-1 border-2 border-ink bg-card px-3 py-2 text-center font-display text-lg font-bold text-ink tabular-nums placeholder:text-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-focus sm:flex-none"
        />
        <button
          type="button"
          aria-label="Increase tickets"
          disabled={count >= max}
          onClick={() => handleStep(1)}
          className={stepButtonClass}
        >
          <Plus size={18} strokeWidth={2} aria-hidden="true" focusable="false" />
        </button>
      </div>
      {message && (
        <p id="ticket-count-message" className="text-sm font-medium text-amber">
          {message}
        </p>
      )}
      {/* Counter-slip total: dotted leader between the quantity line and
          the amount. Screen readers get the static summary; the visible
          amount is aria-hidden and animates subtly (transitions-dev 36). */}
      <p
        className="flex items-baseline gap-2 text-base font-semibold text-ink tabular-nums [overflow-wrap:anywhere]"
        aria-live="polite"
      >
        <span className="sr-only">{summary}</span>
        <span aria-hidden="true" className="flex flex-1 items-baseline gap-2">
          <span>
            {unit} × {count} =
          </span>
          <span className="flex-1 border-b-2 border-dotted border-control-edge" />
          <span
            key={total}
            className={`font-display text-2xl font-extrabold tracking-[-0.01em] ${
              entered ? 'digit-subtle' : ''
            }`}
          >
            {total}
          </span>
        </span>
      </p>
      <button
        type="button"
        onClick={() => onConfirm(commitInput())}
        className="inline-flex min-h-12 w-full items-center justify-center bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-focus motion-safe:transition-transform motion-safe:duration-100 motion-safe:active:scale-[0.96]"
      >
        Book {count} {count === 1 ? 'ticket' : 'tickets'}
      </button>
    </div>
  )
}
