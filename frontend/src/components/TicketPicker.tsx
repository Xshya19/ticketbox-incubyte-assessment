import { useState } from 'react'
import { Minus, Plus } from 'lucide-react'
import type { EventItem } from '../api/events'
import { formatINR } from '../utils/format'

interface TicketPickerProps {
  event: EventItem
  onConfirm: (count: number) => void
}

/** Stepper ticket picker: count clamped to 1…seats_available, live total. */
export default function TicketPicker({ event, onConfirm }: TicketPickerProps) {
  const max = event.seats_available
  const [count, setCount] = useState(1)
  const [inputValue, setInputValue] = useState('1')
  const [message, setMessage] = useState('')

  const clamp = (value: number): number => {
    if (value > max) {
      setMessage(`Only ${max} seats left`)
      return max
    }
    if (value < 1) {
      setMessage('')
      return 1
    }
    setMessage('')
    return value
  }

  const handleInput = (raw: string) => {
    if (raw === '') {
      setInputValue('')
      setCount(1)
      setMessage('')
      return
    }
    const parsed = Number.parseInt(raw, 10)
    if (Number.isNaN(parsed)) {
      setInputValue('')
      setCount(1)
      setMessage('')
      return
    }
    const next = clamp(parsed)
    setCount(next)
    setInputValue(String(next))
  }

  const handleStep = (amount: number) => {
    const next = clamp(count + amount)
    setCount(next)
    setInputValue(String(next))
  }

  const unit = formatINR(event.ticket_price)
  const total = formatINR(event.ticket_price, count)

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <button
          type="button"
          aria-label="Decrease tickets"
          disabled={count <= 1}
          onClick={() => handleStep(-1)}
          className="flex h-11 w-11 items-center justify-center border-2 border-ink bg-card text-xl font-semibold text-ink hover:bg-paper focus:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-50 motion-safe:transition-transform motion-safe:duration-100 motion-safe:active:scale-[0.96]"
        >
          <Minus size={18} strokeWidth={2} aria-hidden="true" focusable="false" />
        </button>
        <label htmlFor="ticket-count" className="sr-only">
          Number of tickets
        </label>
        <input
          id="ticket-count"
          type="number"
          inputMode="numeric"
          aria-describedby={message ? 'ticket-count-message' : undefined}
          min={1}
          max={max}
          value={inputValue}
          onChange={(e) => handleInput(e.target.value)}
          onBlur={() => {
            if (inputValue === '') setInputValue(String(count))
          }}
          className="min-h-11 w-20 border-2 border-ink bg-card px-3 py-2 text-center font-display text-lg font-bold text-ink tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        />
        <button
          type="button"
          aria-label="Increase tickets"
          disabled={count >= max}
          onClick={() => handleStep(1)}
          className="flex h-11 w-11 items-center justify-center border-2 border-ink bg-card text-xl font-semibold text-ink hover:bg-paper focus:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-50 motion-safe:transition-transform motion-safe:duration-100 motion-safe:active:scale-[0.96]"
        >
          <Plus size={18} strokeWidth={2} aria-hidden="true" focusable="false" />
        </button>
      </div>
      {message && (
        <p
          id="ticket-count-message"
          role="alert"
          className="text-sm font-medium text-amber"
        >
          {message}
        </p>
      )}
      {/* Counter-slip total: dotted leader between the quantity line and
          the amount; the amount rises subtly on change (transitions-dev
          36) while the live region keeps announcing the full line. */}
      <p
        className="flex items-baseline gap-2 text-base font-semibold text-ink tabular-nums [overflow-wrap:anywhere]"
        aria-live="polite"
      >
        <span>
          {unit} × {count} =
        </span>
        <span aria-hidden="true" className="flex-1 border-b-2 border-dotted border-control-edge" />
        {' '}
        <span key={total} className="digit-subtle font-display text-2xl font-extrabold tracking-[-0.01em]">
          {total}
        </span>
      </p>
      <button
        type="button"
        onClick={() => onConfirm(count)}
        className="inline-flex min-h-12 w-full items-center justify-center bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-focus motion-safe:transition-transform motion-safe:duration-100 motion-safe:active:scale-[0.96]"
      >
        Book {count} {count === 1 ? 'ticket' : 'tickets'}
      </button>
    </div>
  )
}
